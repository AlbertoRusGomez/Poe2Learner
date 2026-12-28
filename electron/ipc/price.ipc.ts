import { clipboard, ipcMain, screen } from 'electron';
import https from 'https';
import {
  isLocalizedPoE2ItemText,
  isPoE2ItemText,
  parsePoE2ItemText,
} from '../../src/core/price-check/itemTextParser';
import {
  buildTrade2SearchForParsedItem,
  classifyPriceVerdict,
  normalizePriceToExalted,
} from '../../src/core/price-check/priceEvaluator';
import type { IpcResult, MarketPriceQuote } from '../../src/types/ipc';
import {
  DEFAULT_OVERLAY_SETTINGS,
  FALLBACK_POE2_LEAGUES,
  type OverlaySettings,
  type OverlayStatePayload,
  type PriceCheckResult,
  type PriceListingSample,
  type SessionDropSummary,
  type TradeLeagueOption,
} from '../../src/types/priceOverlay';
import { getDatabase } from '../db/database';
import {
  checkPoEForeground,
  probeHoverCopy,
  startAutoHoverWorker,
  stopAutoHoverWorker,
} from '../overlay/autoHover';
import {
  broadcastOverlayState,
  destroyOverlayWindow,
  detectAndPositionOverlayForItem,
  ensureOverlayWindow,
  hideOverlayWindow,
  positionOverlayNearCursor,
} from '../overlay/overlayWindow';

const SETTINGS_KEY = 'price.overlay.settings';
const CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes (keeps already-priced items instant with 0 API calls)
const MIN_TRADE_INTERVAL_MS = 1800;
const USER_AGENT = 'PoE2WidgetOptimizer/0.1 (local desktop price check)';

let cachedLeagues: TradeLeagueOption[] | null = null;
let lastTradeRequestAt = 0;
let rateLimitUntil = 0;
let esHostBlockedUntil = 0;
let workingSpanishHost: 'es.pathofexile.com' | 'www.pathofexile.com' | null = null;
const inFlightChecks = new Map<string, Promise<PriceCheckResult>>();

interface RateLimitState {
  nextAllowedAt: number;
}
const searchRateState: RateLimitState = { nextAllowedAt: 0 };

/**
 * Parses GGG's `x-rate-limit-ip` / `x-rate-limit-ip-state` headers (format: `max:period:penalty`)
 * so we proactively pace requests right below GGG's real ceiling instead of triggering 429 bans.
 */
function updateRateLimitFromHeaders(
  limitHeader: string | string[] | undefined,
  stateHeader: string | string[] | undefined
): void {
  const limitStr = Array.isArray(limitHeader) ? limitHeader[0] : limitHeader;
  const stateStr = Array.isArray(stateHeader) ? stateHeader[0] : stateHeader;
  if (!limitStr || !stateStr) return;

  const limits = limitStr.split(',').map((s) => s.trim().split(':').map(Number));
  const states = stateStr.split(',').map((s) => s.trim().split(':').map(Number));

  const now = Date.now();
  let waitMs = 0;

  for (let i = 0; i < Math.min(limits.length, states.length); i += 1) {
    const [maxHits, periodSec] = limits[i];
    const [usedHits, , activePenaltySec] = states[i];

    if (activePenaltySec && activePenaltySec > 0) {
      rateLimitUntil = Math.max(rateLimitUntil, now + activePenaltySec * 1000);
      continue;
    }

    if (maxHits > 0 && periodSec > 0 && usedHits >= maxHits - 1) {
      // Leave 1 safety slot open and pace evenly across the window
      const safeWait = Math.max(2500, Math.round((periodSec / maxHits) * 1200));
      waitMs = Math.max(waitMs, safeWait);
    }
  }

  if (waitMs > 0) {
    searchRateState.nextAllowedAt = Math.max(searchRateState.nextAllowedAt, now + waitMs);
  }
}
let clipboardTimer: NodeJS.Timeout | null = null;
let hoverTimer: NodeJS.Timeout | null = null;
let hoverAnchor = { x: -1, y: -1 };
let hoverDwellStart = 0;
let hoverTriggered = false;
let hoverProbing = false;
let hoverOverlayVisible = false;
let hoverGeneration = 0;
let lastClipboardText = '';
let lastResult: PriceCheckResult | null = null;
let isChecking = false;
let currentStatusMessage = '';
const recentHistory: PriceCheckResult[] = [];
let sessionStartedAt = new Date().toISOString();
const sessionDrops = new Map<
  string,
  {
    name: string;
    amount: number;
    currency: string;
    normalizedExalted: number;
    isMarket: boolean;
  }
>();

function recordSessionDrop(result: PriceCheckResult): void {
  if (!result.minPrice || result.error) return;
  const key = `${result.league}::${result.item.fingerprint}`;
  const isMarket = result.verdict === 'market' || result.verdict === 'high_value';
  sessionDrops.set(key, {
    name: result.item.name,
    amount: result.minPrice.amount,
    currency: result.minPrice.currency,
    normalizedExalted: result.minPrice.normalizedExalted,
    isMarket,
  });
}

function getSessionSummary(): SessionDropSummary {
  let marketCount = 0;
  let totalExalted = 0;
  let topDrop: SessionDropSummary['topDrop'];

  for (const drop of sessionDrops.values()) {
    if (drop.isMarket) {
      marketCount += 1;
      totalExalted += drop.normalizedExalted;
    }
    if (!topDrop || drop.normalizedExalted > topDrop.normalizedExalted) {
      topDrop = {
        name: drop.name,
        amount: drop.amount,
        currency: drop.currency,
        normalizedExalted: drop.normalizedExalted,
      };
    }
  }

  return {
    itemCount: sessionDrops.size,
    marketCount,
    totalExalted: Math.round(totalExalted * 10) / 10,
    topDrop,
    startedAt: sessionStartedAt,
  };
}

function resetSessionDrops(): void {
  sessionDrops.clear();
  sessionStartedAt = new Date().toISOString();
}

function readSettings(): OverlaySettings {
  try {
    const db = getDatabase();
    const row = db
      .prepare('SELECT value FROM app_settings WHERE key = ?')
      .get(SETTINGS_KEY) as { value: string } | undefined;
    if (row?.value) {
      const parsed = JSON.parse(row.value) as Partial<OverlaySettings>;
      const isLegacyWithoutMode = !parsed.positionMode;
      return {
        ...DEFAULT_OVERLAY_SETTINGS,
        ...parsed,
        positionMode: 'screen_top_right',
        anchorOffsetY:
          isLegacyWithoutMode && (parsed.anchorOffsetY === 36 || parsed.anchorOffsetY === 20)
            ? 0
            : (parsed.anchorOffsetY ?? 0),
        enabled: Boolean(parsed.enabled),
      };
    }
  } catch {
    // ignore read failure
  }
  return { ...DEFAULT_OVERLAY_SETTINGS };
}

function saveSettings(next: OverlaySettings): void {
  const db = getDatabase();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(SETTINGS_KEY, JSON.stringify(next));
}

function buildOverlayPayload(settings?: OverlaySettings): OverlayStatePayload {
  return {
    settings: settings ?? readSettings(),
    lastResult,
    statusMessage: currentStatusMessage || undefined,
    isChecking,
    sessionSummary: getSessionSummary(),
  };
}

function pushToHistory(result: PriceCheckResult): void {
  recordSessionDrop(result);
  const idx = recentHistory.findIndex((r) => r.fingerprint === result.fingerprint && r.league === result.league);
  if (idx !== -1) recentHistory.splice(idx, 1);
  recentHistory.unshift(result);
  if (recentHistory.length > 30) recentHistory.pop();
}

function httpsJsonRequest<T>(
  method: 'GET' | 'POST',
  urlStr: string,
  payload?: unknown,
  timeoutMs = 12000
): Promise<{ status: number; data: T | null; raw: string; retryAfterSec?: number }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const body = payload !== undefined ? JSON.stringify(payload) : undefined;

    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(body
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body),
              }
            : {}),
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (url.pathname.includes('/api/trade2/search')) {
          updateRateLimitFromHeaders(
            res.headers['x-rate-limit-ip'],
            res.headers['x-rate-limit-ip-state']
          );
        }
        const retryHeader = res.headers['retry-after'];
        const retryAfterSec =
          typeof retryHeader === 'string' && Number.isFinite(Number(retryHeader))
            ? Number(retryHeader)
            : undefined;
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf-8');
          let data: T | null = null;
          try {
            data = JSON.parse(raw) as T;
          } catch {
            data = null;
          }
          resolve({ status: res.statusCode ?? 0, data, raw, retryAfterSec });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tiempo de espera agotado al consultar PoE2 Trade2.'));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function fetchLiveLeagues(): Promise<TradeLeagueOption[]> {
  if (cachedLeagues && cachedLeagues.length > 0) {
    return cachedLeagues;
  }

  try {
    const res = await httpsJsonRequest<{
      result?: Array<{ id: string; text: string; realm?: string }>;
    }>('GET', 'https://www.pathofexile.com/api/trade2/data/leagues');

    if (res.status >= 200 && res.status < 300 && res.data?.result?.length) {
      const poe2Leagues = res.data.result
        .filter((l) => !l.realm || l.realm === 'poe2')
        .map((l) => ({
          id: l.id,
          text: l.text,
          isChallenge: !/^(standard|hardcore)$/i.test(l.id),
        }));

      if (poe2Leagues.length > 0) {
        // Sort active challenge leagues first so the current league is the default
        poe2Leagues.sort((a, b) => Number(b.isChallenge) - Number(a.isChallenge));
        cachedLeagues = poe2Leagues;
        return poe2Leagues;
      }
    }
  } catch {
    // Fall through to fallback list
  }

  return [...FALLBACK_POE2_LEAGUES];
}

function readCachedPrice(cacheKey: string): PriceCheckResult | null {
  try {
    const db = getDatabase();
    const row = db
      .prepare('SELECT result_json, updated_at FROM price_cache WHERE cache_key = ?')
      .get(cacheKey) as { result_json: string; updated_at: string } | undefined;
    if (!row) return null;
    const age = Date.now() - new Date(`${row.updated_at}Z`).getTime();
    if (age > CACHE_TTL_MS) return null;
    return {
      ...(JSON.parse(row.result_json) as PriceCheckResult),
      source: 'cache',
    };
  } catch {
    return null;
  }
}

function writeCachedPrice(cacheKey: string, league: string, result: PriceCheckResult): void {
  try {
    const db = getDatabase();
    db.prepare(
      `INSERT INTO price_cache (cache_key, league, item_name, result_json, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(cache_key) DO UPDATE SET
         result_json = excluded.result_json,
         updated_at = datetime('now')`
    ).run(cacheKey, league, result.item.name, JSON.stringify(result));
  } catch {
    // ignore cache errors
  }
}

async function performPriceCheck(
  rawText: string,
  options?: {
    league?: string;
    status?: OverlaySettings['status'];
    forceRefresh?: boolean;
    repositionOverlay?: boolean;
    hoverGen?: number;
  }
): Promise<PriceCheckResult> {
  const parsed = parsePoE2ItemText(rawText);
  if (!parsed) {
    throw new Error('El texto no corresponde a un objeto copiado de Path of Exile 2 (Ctrl+C).');
  }

  const settings = readSettings();
  const league = options?.league?.trim() || settings.league;
  const status = options?.status ?? settings.status;
  const cacheKey =
    parsed.rarity === 'unique'
      ? `${league}::${status}::unique::${parsed.name.toLowerCase()}`
      : `${league}::${status}::${parsed.fingerprint}`;

  const isHoverStillActive = () =>
    options?.hoverGen === undefined ||
    (options.hoverGen === hoverGeneration && hoverOverlayVisible && settings.enabled);

  if (options?.repositionOverlay && settings.enabled && isHoverStillActive()) {
    positionOverlayNearCursor(settings.anchorOffsetY, {
      item: parsed,
      mode: settings.positionMode,
      offsetX: settings.offsetX,
    });
  }

  if (!options?.forceRefresh) {
    const cached = readCachedPrice(cacheKey);
    if (cached) {
      lastResult = cached;
      currentStatusMessage = '';
      pushToHistory(cached);
      if (isHoverStillActive()) {
        broadcastOverlayState(buildOverlayPayload(settings));
      } else {
        hideOverlayWindow();
      }
      return cached;
    }
  }

  // Deduplicate simultaneous hovers on the exact same item
  const existingInFlight = inFlightChecks.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  // Respect active HTTP 429 penalty imposed by GGG
  if (Date.now() < rateLimitUntil) {
    const waitSec = Math.max(1, Math.ceil((rateLimitUntil - Date.now()) / 1000));
    const msg = `Límite Trade2 (429): espera ${waitSec}s.`;
    const limited: PriceCheckResult = {
      fingerprint: parsed.fingerprint,
      item: parsed,
      league,
      status,
      verdict: 'unknown',
      verdictReason: msg,
      totalListings: 0,
      samples: [],
      tradeUrl: buildTrade2SearchForParsedItem(parsed, league, status, parsed.locale === 'es').url,
      source: 'live_trade2',
      checkedAt: new Date().toISOString(),
      appliedFilterLabels: [],
      error: msg,
    };
    lastResult = limited;
    currentStatusMessage = msg;
    if (isHoverStillActive()) broadcastOverlayState(buildOverlayPayload(settings));
    return limited;
  }

  // Proactively wait right under GGG's live rate-limit window instead of slamming into 429
  const paceTargetAt = Math.max(
    lastTradeRequestAt + MIN_TRADE_INTERVAL_MS,
    searchRateState.nextAllowedAt
  );
  const waitMsNeeded = paceTargetAt - Date.now();
  if (waitMsNeeded > 0) {
    isChecking = true;
    currentStatusMessage = `Consultando "${parsed.name}"...`;
    if (isHoverStillActive()) broadcastOverlayState(buildOverlayPayload(settings));
    await new Promise((r) => setTimeout(r, Math.min(waitMsNeeded, 8000)));
    if (!isHoverStillActive()) {
      isChecking = false;
      hideOverlayWindow();
      return {
        fingerprint: parsed.fingerprint,
        item: parsed,
        league,
        status,
        verdict: 'unknown',
        verdictReason: 'Cancelado al mover el ratón.',
        totalListings: 0,
        samples: [],
        tradeUrl: '',
        source: 'live_trade2',
        checkedAt: new Date().toISOString(),
        appliedFilterLabels: [],
      };
    }
  }

  lastTradeRequestAt = Date.now();
  isChecking = true;
  currentStatusMessage = `Consultando "${parsed.name}" en ${league}...`;
  broadcastOverlayState(buildOverlayPayload(settings));

  const tryEsFirst =
    parsed.locale === 'es' &&
    Date.now() >= esHostBlockedUntil &&
    workingSpanishHost !== 'www.pathofexile.com';
  const candidates =
    parsed.locale === 'es'
      ? workingSpanishHost === 'es.pathofexile.com'
        ? [buildTrade2SearchForParsedItem(parsed, league, status, true)]
        : workingSpanishHost === 'www.pathofexile.com'
          ? [buildTrade2SearchForParsedItem(parsed, league, status, false)]
          : tryEsFirst
            ? [
                buildTrade2SearchForParsedItem(parsed, league, status, true),
                buildTrade2SearchForParsedItem(parsed, league, status, false),
              ]
            : [buildTrade2SearchForParsedItem(parsed, league, status, false)]
      : [buildTrade2SearchForParsedItem(parsed, league, status, false)];

  let search = candidates[0];

  const runPromise = (async (): Promise<PriceCheckResult> => {
    try {
      let searchRes: {
        status: number;
        data: {
          id?: string;
          result?: string[];
          total?: number;
          error?: { message?: string };
        } | null;
        raw: string;
        retryAfterSec?: number;
      } = { status: 0, data: null, raw: '' };

      for (const candidate of candidates) {
        search = candidate;
        const attempt = await httpsJsonRequest<{
          id?: string;
          result?: string[];
          total?: number;
          error?: { message?: string };
        }>(
          'POST',
          `https://${candidate.apiHost}/api/trade2/search/poe2/${encodeURIComponent(league)}`,
          candidate.payload
        );
        searchRes = attempt;
        if (attempt.status === 429) {
          const waitMs = Math.max(8000, Math.min(60000, (attempt.retryAfterSec ?? 12) * 1000));
          rateLimitUntil = Date.now() + waitMs;
          console.warn(`[PriceOverlay] Trade2 HTTP 429 on ${candidate.apiHost}; pausing ${waitMs / 1000}s`);
          break;
        }
        if (attempt.status >= 200 && attempt.status < 300 && attempt.data?.id) {
          if (parsed.locale === 'es') {
            workingSpanishHost = candidate.apiHost as 'es.pathofexile.com' | 'www.pathofexile.com';
          }
          break;
        }
        if (
          candidate.apiHost === 'es.pathofexile.com' &&
          (attempt.status === 403 || attempt.status === 404)
        ) {
          esHostBlockedUntil = Date.now() + 10 * 60 * 1000;
          console.warn(`[PriceOverlay] es.pathofexile.com returned HTTP ${attempt.status}; using www for 10m`);
        }
      }

      if (searchRes.status === 429) {
        throw new Error('Límite Trade2 (429): espera unos segundos.');
      }

      if (searchRes.status < 200 || searchRes.status >= 300 || !searchRes.data?.id) {
        const msg = searchRes.data?.error?.message ?? `HTTP ${searchRes.status}`;
        console.warn(`[PriceOverlay] Trade2 search failed (${search.apiHost}): ${msg}`);
        throw new Error(`No se pudo consultar Trade2 (${msg}).`);
      }

      const totalListings = searchRes.data.total ?? 0;
      const ids = (searchRes.data.result ?? []).slice(0, 10);
      const samples: PriceListingSample[] = [];

      if (ids.length > 0) {
        const fetchUrl = `https://${search.apiHost}/api/trade2/fetch/${ids.join(
          ','
        )}?query=${encodeURIComponent(searchRes.data.id)}`;
        const fetchRes = await httpsJsonRequest<{
          result?: Array<{
            listing?: {
              indexed?: string;
              account?: { name?: string };
              price?: { amount?: number; currency?: string };
            };
          }>;
        }>('GET', fetchUrl);

        if (fetchRes.status >= 200 && fetchRes.status < 300 && fetchRes.data?.result) {
          for (const entry of fetchRes.data.result) {
            const price = entry.listing?.price;
            if (!price || typeof price.amount !== 'number' || !price.currency) continue;
            samples.push({
              amount: price.amount,
              currency: price.currency,
              normalizedExalted: normalizePriceToExalted(price.amount, price.currency),
              accountName: entry.listing?.account?.name,
              indexed: entry.listing?.indexed,
            });
          }
        }
      }

      samples.sort((a, b) => a.normalizedExalted - b.normalizedExalted);
      const minPrice = samples[0];
      const medianPrice =
        samples.length > 0 ? samples[Math.floor(samples.length / 2)] : undefined;
      const maxPrice = samples.length > 1 ? samples[samples.length - 1] : undefined;

      const { verdict, reason } = classifyPriceVerdict({
        item: parsed,
        totalListings,
        minExalted: minPrice?.normalizedExalted,
        medianExalted: medianPrice?.normalizedExalted,
        minMarketValueExalted: settings.minMarketValueExalted,
      });

      const result: PriceCheckResult = {
        fingerprint: parsed.fingerprint,
        item: parsed,
        league,
        status,
        verdict,
        verdictReason: reason,
        totalListings,
        minPrice,
        medianPrice,
        maxPrice,
        samples,
        tradeUrl: search.url,
        source: 'live_trade2',
        checkedAt: new Date().toISOString(),
        appliedFilterLabels: search.filterLabels,
      };

      writeCachedPrice(cacheKey, league, result);
      lastResult = result;
      currentStatusMessage = '';
      pushToHistory(result);
      return result;
    } catch (err) {
      const fallbackError = err instanceof Error ? err.message : 'Error al consultar Trade2';
      const failedResult: PriceCheckResult = {
        fingerprint: parsed.fingerprint,
        item: parsed,
        league,
        status,
        verdict: 'unknown',
        verdictReason: fallbackError,
        totalListings: 0,
        samples: [],
        tradeUrl: search.url,
        source: 'live_trade2',
        checkedAt: new Date().toISOString(),
        appliedFilterLabels: search.filterLabels,
        error: fallbackError,
      };
      lastResult = failedResult;
      currentStatusMessage = fallbackError;
      return failedResult;
    } finally {
      inFlightChecks.delete(cacheKey);
      isChecking = false;
      if (!isHoverStillActive()) {
        hideOverlayWindow();
      }
      broadcastOverlayState(buildOverlayPayload(settings));
    }
  })();

  inFlightChecks.set(cacheKey, runPromise);
  return runPromise;
}

function startClipboardWatcher(): void {
  stopClipboardWatcher();
  lastClipboardText = clipboard.readText();
  clipboardTimer = setInterval(() => {
    const settings = readSettings();
    if (!settings.enabled || !settings.clipboardWatch || isChecking) return;
    const text = clipboard.readText();
    if (!text || text === lastClipboardText) return;
    lastClipboardText = text;
    if (isPoE2ItemText(text)) {
      console.log('[PriceOverlay] PoE2 item detected in clipboard');
      void performPriceCheck(text, { repositionOverlay: !settings.autoHover });
    } else if (isLocalizedPoE2ItemText(text)) {
      console.warn('[PriceOverlay] Non-English PoE2 item detected in clipboard');
      lastResult = null;
      currentStatusMessage =
        'Objeto en otro idioma detectado. Pon PoE2 en inglés o español para consultar Trade2.';
      if (!settings.autoHover) {
        positionOverlayNearCursor(settings.anchorOffsetY);
      }
      broadcastOverlayState(buildOverlayPayload(settings));
    }
  }, 350);
}

function stopClipboardWatcher(): void {
  if (clipboardTimer) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
  }
}

function stopAutoHoverWatcher(): void {
  if (hoverTimer) {
    clearInterval(hoverTimer);
    hoverTimer = null;
  }
  hoverAnchor = { x: -1, y: -1 };
  hoverDwellStart = 0;
  hoverTriggered = false;
  hoverProbing = false;
  hoverOverlayVisible = false;
  hoverGeneration += 1;
  stopAutoHoverWorker();
}

function startAutoHoverWatcher(): void {
  stopAutoHoverWatcher();
  if (process.platform !== 'win32') return;

  startAutoHoverWorker();
  const initialCursor = screen.getCursorScreenPoint();
  hoverAnchor = { x: initialCursor.x, y: initialCursor.y };
  hoverDwellStart = Date.now();
  hoverTriggered = true; // don't fire immediately on toggle before user moves onto an item

  hoverTimer = setInterval(() => {
    const settings = readSettings();
    if (!settings.enabled || !settings.autoHover) return;

    const pt = screen.getCursorScreenPoint();
    const dist = Math.hypot(pt.x - hoverAnchor.x, pt.y - hoverAnchor.y);

    if (dist > 14) {
      hoverAnchor = { x: pt.x, y: pt.y };
      hoverDwellStart = Date.now();
      hoverTriggered = false;
      hoverGeneration += 1;
      if (hoverOverlayVisible) {
        hoverOverlayVisible = false;
        hideOverlayWindow();
      }
      return;
    }

    if (hoverTriggered || hoverProbing || isChecking) return;
    if (Date.now() - hoverDwellStart < (settings.hoverDelayMs ?? 320)) return;

    hoverTriggered = true;
    hoverProbing = true;
    const myGen = hoverGeneration;

    // 1. Check PoE2 is foreground FIRST so we NEVER touch the clipboard in other apps
    void checkPoEForeground().then((fgStatus) => {
      if (fgStatus !== 'READY_TO_COPY' || myGen !== hoverGeneration) {
        hoverProbing = false;
        return;
      }

      // 2. Inspect clipboard formats so screenshots (images) and copied files are NEVER wiped
      const formats = clipboard.availableFormats();
      const savedImage = clipboard.readImage();
      const hasImage = !savedImage.isEmpty();
      const hasText = formats.some((f) => f.toLowerCase().includes('text'));
      const hasNonTextNonImage =
        !hasImage &&
        !hasText &&
        formats.length > 0;

      // Never wipe copied Explorer files or unknown binary clipboard payloads
      if (hasNonTextNonImage) {
        hoverProbing = false;
        return;
      }

      const savedText = hasText ? clipboard.readText() : '';
      const savedHtml = formats.some((f) => f.toLowerCase().includes('html'))
        ? clipboard.readHTML()
        : '';

      const restoreClipboard = () => {
        try {
          if (hasImage) {
            clipboard.write({
              image: savedImage,
              ...(savedText ? { text: savedText } : {}),
            });
          } else if (savedText || savedHtml) {
            clipboard.write({
              ...(savedText ? { text: savedText } : {}),
              ...(savedHtml ? { html: savedHtml } : {}),
            });
          } else {
            clipboard.clear();
          }
          lastClipboardText = savedText;
        } catch {
          // ignore restore error
        }
      };

      clipboard.writeText('');
      lastClipboardText = '';

      void probeHoverCopy().then((status) => {
        if (status !== 'SENT') {
          restoreClipboard();
          hoverProbing = false;
          return;
        }

        setTimeout(() => {
          const copied = clipboard.readText();
          restoreClipboard();
          hoverProbing = false;

          if (myGen !== hoverGeneration) return;
          const latestSettings = readSettings();
          if (!latestSettings.enabled || !latestSettings.autoHover) return;

          if (isPoE2ItemText(copied)) {
            const parsed = parsePoE2ItemText(copied);
            hoverOverlayVisible = true;
            if (parsed) {
              // Capture screen and snap pill inside the exact top-right corner of the live tooltip
              void detectAndPositionOverlayForItem({
                item: parsed,
                mode: latestSettings.positionMode,
                offsetX: latestSettings.offsetX,
                offsetY: latestSettings.anchorOffsetY,
                shouldStillShow: () => myGen === hoverGeneration && hoverOverlayVisible,
              }).then(() => {
                if (myGen !== hoverGeneration || !hoverOverlayVisible) return;
                void performPriceCheck(copied, {
                  repositionOverlay: false,
                  hoverGen: myGen,
                });
              });
            }
          } else if (isLocalizedPoE2ItemText(copied)) {
            hoverOverlayVisible = true;
            lastResult = null;
            currentStatusMessage =
              'Idioma no soportado aún. Pon PoE2 en inglés o español para tasar.';
            positionOverlayNearCursor(latestSettings.anchorOffsetY, {
              mode: 'below_cursor',
              offsetX: latestSettings.offsetX,
            });
            broadcastOverlayState(buildOverlayPayload(latestSettings));
          }
        }, 95);
      });
    });
  }, 90);
}

export function applyOverlayActiveState(enabled: boolean): OverlayStatePayload {
  const next = { ...readSettings(), enabled };
  saveSettings(next);

  if (enabled) {
    // Keep window hidden in Auto-Hover mode until user actually rests cursor on an item
    ensureOverlayWindow(!next.autoHover);
    startClipboardWatcher();
    if (next.autoHover) {
      startAutoHoverWatcher();
    } else {
      stopAutoHoverWatcher();
    }
    if (!lastResult) {
      currentStatusMessage = next.autoHover
        ? 'Auto-Hover activo: deja el ratón sobre un objeto en PoE2.'
        : 'Overlay activo: copia cualquier objeto (Ctrl+C) en PoE2.';
    }
  } else {
    stopClipboardWatcher();
    stopAutoHoverWatcher();
    hideOverlayWindow();
    currentStatusMessage = '';
  }

  const payload = buildOverlayPayload(next);
  broadcastOverlayState(payload);
  return payload;
}

export function cleanupPriceOverlay(): void {
  stopClipboardWatcher();
  stopAutoHoverWatcher();
  destroyOverlayWindow();
}

export function registerPriceIpcHandlers(): void {
  ipcMain.handle('price:getLeagues', async (): Promise<IpcResult<TradeLeagueOption[]>> => {
    const leagues = await fetchLiveLeagues();
    return { ok: true, data: leagues };
  });

  ipcMain.handle('price:getSettings', (): IpcResult<OverlaySettings> => {
    return { ok: true, data: readSettings() };
  });

  ipcMain.handle(
    'price:saveSettings',
    (_event, update: Partial<OverlaySettings>): IpcResult<OverlaySettings> => {
      const current = readSettings();
      const next: OverlaySettings = { ...current, ...update };
      saveSettings(next);
      if (next.enabled) {
        if (next.clipboardWatch) startClipboardWatcher();
        else stopClipboardWatcher();
        if (next.autoHover) {
          startAutoHoverWatcher();
          hideOverlayWindow();
        } else {
          stopAutoHoverWatcher();
          ensureOverlayWindow(true);
        }
      }
      broadcastOverlayState(buildOverlayPayload(next));
      return { ok: true, data: next };
    }
  );

  ipcMain.handle(
    'price:setOverlayEnabled',
    (_event, enabled: boolean): IpcResult<OverlayStatePayload> => {
      return { ok: true, data: applyOverlayActiveState(Boolean(enabled)) };
    }
  );

  ipcMain.handle('price:getOverlayState', (): IpcResult<OverlayStatePayload> => {
    return { ok: true, data: buildOverlayPayload() };
  });

  ipcMain.handle(
    'price:checkItemText',
    async (
      _event,
      rawText: string,
      options?: { league?: string; status?: OverlaySettings['status']; forceRefresh?: boolean }
    ): Promise<IpcResult<PriceCheckResult>> => {
      try {
        const result = await performPriceCheck(rawText, options);
        return { ok: true, data: result };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to price check item',
        };
      }
    }
  );

  ipcMain.handle(
    'price:checkClipboard',
    async (): Promise<IpcResult<PriceCheckResult | null>> => {
      const text = clipboard.readText();
      if (!isPoE2ItemText(text)) return { ok: true, data: null };
      try {
        const result = await performPriceCheck(text, { repositionOverlay: true });
        return { ok: true, data: result };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Clipboard price check failed',
        };
      }
    }
  );

  ipcMain.handle('price:getHistory', (): IpcResult<PriceCheckResult[]> => {
    return { ok: true, data: [...recentHistory] };
  });

  ipcMain.handle('price:resetSession', (): IpcResult<OverlayStatePayload> => {
    resetSessionDrops();
    const payload = buildOverlayPayload();
    broadcastOverlayState(payload);
    return { ok: true, data: payload };
  });

  ipcMain.handle(
    'price:checkMarketQuery',
    async (
      _event,
      params: {
        league: string;
        status: OverlaySettings['status'];
        query: Record<string, unknown>;
        cacheKey: string;
      }
    ): Promise<IpcResult<MarketPriceQuote>> => {
      const league = params.league?.trim() || readSettings().league;
      const status = params.status || 'securable';
      const tradePayload = {
        query: { ...params.query, status: { option: status } },
        sort: { price: 'asc' },
      };
      const tradeUrl = `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(
        league
      )}?q=${encodeURIComponent(JSON.stringify(tradePayload))}`;
      const fullCacheKey = `market::${league}::${status}::${params.cacheKey}`;

      // Check SQLite cache first (reusing 60m TTL)
      try {
        const db = getDatabase();
        const row = db
          .prepare('SELECT result_json, updated_at FROM price_cache WHERE cache_key = ?')
          .get(fullCacheKey) as { result_json: string; updated_at: string } | undefined;
        if (row) {
          const age = Date.now() - new Date(`${row.updated_at}Z`).getTime();
          if (age < 45 * 60 * 1000) {
            const cached = JSON.parse(row.result_json) as MarketPriceQuote;
            return { ok: true, data: { ...cached, source: 'cache' } };
          }
        }
      } catch {
        // continue live
      }

      if (Date.now() < rateLimitUntil) {
        const waitSec = Math.max(1, Math.ceil((rateLimitUntil - Date.now()) / 1000));
        return { ok: false, error: `Límite Trade2 (429): espera ${waitSec}s.` };
      }

      // Pace politely
      const now = Date.now();
      const earliest = Math.max(lastTradeRequestAt + MIN_TRADE_INTERVAL_MS, searchRateState.nextAllowedAt);
      if (now < earliest) {
        await new Promise((r) => setTimeout(r, earliest - now));
      }
      lastTradeRequestAt = Date.now();

      try {
        const searchRes = await httpsJsonRequest<{ id?: string; result?: string[]; total?: number }>(
          'POST',
          `https://www.pathofexile.com/api/trade2/search/poe2/${encodeURIComponent(league)}`,
          tradePayload
        );

        if (searchRes.status === 429) {
          const waitSec = searchRes.retryAfterSec ?? 15;
          rateLimitUntil = Date.now() + waitSec * 1000;
          return { ok: false, error: `Límite Trade2 (429): espera ${waitSec}s.` };
        }
        if (searchRes.status < 200 || searchRes.status >= 300 || !searchRes.data?.id) {
          return { ok: false, error: `Error Trade2 (HTTP ${searchRes.status}).` };
        }

        const ids = (searchRes.data.result ?? []).slice(0, 10);
        const totalListings = searchRes.data.total ?? ids.length;
        if (ids.length === 0) {
          return {
            ok: true,
            data: {
              totalListings: 0,
              minExalted: 0,
              medianExalted: 0,
              minDisplay: 'Sin ofertas',
              medianDisplay: '—',
              tradeUrl,
              source: 'live_trade2',
              checkedAt: new Date().toISOString(),
            },
          };
        }

        await new Promise((r) => setTimeout(r, 650));
        const fetchRes = await httpsJsonRequest<{
          result?: Array<{
            listing?: { price?: { amount?: number; currency?: string } };
            item?: { stackSize?: number };
          }>;
        }>(
          'GET',
          `https://www.pathofexile.com/api/trade2/fetch/${ids.join(',')}?query=${encodeURIComponent(
            searchRes.data.id
          )}&realm=poe2`
        );

        const priced = (fetchRes.data?.result ?? [])
          .map((e) => ({
            price: e.listing?.price,
            stackSize:
              typeof e.item?.stackSize === 'number' && e.item.stackSize > 0
                ? e.item.stackSize
                : 1,
          }))
          .filter(
            (e): e is { price: { amount: number; currency: string }; stackSize: number } =>
              Boolean(
                e.price &&
                  typeof e.price.amount === 'number' &&
                  typeof e.price.currency === 'string'
              )
          )
          .map((e) => {
            const totalEx = normalizePriceToExalted(e.price.amount, e.price.currency);
            const unitEx = totalEx / e.stackSize;
            const unitAmt = Math.round((e.price.amount / e.stackSize) * 100) / 100;
            return {
              amount: unitAmt,
              currency: e.price.currency,
              ex: unitEx,
            };
          })
          .sort((a, b) => a.ex - b.ex);

        if (priced.length === 0) {
          return {
            ok: true,
            data: {
              totalListings,
              minExalted: 0,
              medianExalted: 0,
              minDisplay: 'Sin precio',
              medianDisplay: '—',
              tradeUrl,
              source: 'live_trade2',
              checkedAt: new Date().toISOString(),
            },
          };
        }

        const min = priced[0];
        const mid = priced[Math.floor(priced.length / 2)];
        const quote: MarketPriceQuote = {
          totalListings,
          minExalted: Math.round(min.ex * 10) / 10,
          medianExalted: Math.round(mid.ex * 10) / 10,
          minDisplay: `${min.amount} ${min.currency}`,
          medianDisplay: `${mid.amount} ${mid.currency}`,
          tradeUrl,
          source: 'live_trade2',
          checkedAt: new Date().toISOString(),
        };

        try {
          const db = getDatabase();
          db.prepare(
            `INSERT INTO price_cache (cache_key, league, result_json, updated_at)
             VALUES (?, ?, ?, datetime('now'))
             ON CONFLICT(cache_key) DO UPDATE SET result_json = excluded.result_json, updated_at = datetime('now')`
          ).run(fullCacheKey, league, JSON.stringify(quote));
        } catch {
          // ignore cache write error
        }

        return { ok: true, data: quote };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Error consultando mercado en Trade2.',
        };
      }
    }
  );

  // Restore overlay window + clipboard watcher if enabled was persisted from last session
  if (readSettings().enabled) {
    console.log('[PriceOverlay] Restoring active overlay state on startup');
    applyOverlayActiveState(true);
  }
}
