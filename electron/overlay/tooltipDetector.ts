import { desktopCapturer, type Display } from 'electron';
import type { ParsedPoE2Item } from '../../src/types/priceOverlay';

export interface DetectedTooltipRect {
  left: number;
  top: number;
  right: number;
  headerBottom: number;
  bottom: number;
  confidence: number;
}

const MAX_CAPTURE_WIDTH = 960;

function readPixel(
  buf: Buffer,
  width: number,
  x: number,
  y: number
): { r: number; g: number; b: number; luma: number } {
  const i = (y * width + x) * 4;
  const b = buf[i];
  const g = buf[i + 1];
  const r = buf[i + 2];
  return { r, g, b, luma: 0.299 * r + 0.587 * g + 0.114 * b };
}

function isTooltipDarkPixel(r: number, g: number, b: number, luma: number): boolean {
  return luma < 48 && Math.max(r, g, b) < 64;
}

function isHeaderBorderPixel(
  r: number,
  g: number,
  b: number,
  luma: number,
  rarity: ParsedPoE2Item['rarity']
): boolean {
  if (rarity === 'unique') {
    return (r > 58 && r > b + 16 && g > 16 && luma > 28) || (luma > 85 && r >= g);
  }
  if (rarity === 'rare') {
    return (r > 68 && g > 54 && r > b + 14 && luma > 46) || (luma > 95 && r >= b);
  }
  if (rarity === 'magic') {
    return (b > 68 && b > r + 14 && luma > 42) || (luma > 88 && b >= r);
  }
  return luma > 60 && Math.abs(r - b) < 42;
}

/**
 * Checks whether row `y` has a continuous colored/metallic border line inside the
 * LEFT and RIGHT outer margins of `[left, right]` (where tooltip mod text never reaches).
 */
function hasOuterBorderLine(
  buf: Buffer,
  w: number,
  left: number,
  right: number,
  y: number,
  rarity: ParsedPoE2Item['rarity']
): number {
  const span = right - left;
  if (span < 120) return 0;

  const segW = Math.max(12, Math.round(span * 0.12));
  const lStart = Math.max(0, left + 4);
  const lEnd = Math.min(w - 1, lStart + segW);
  const rEnd = Math.min(w - 1, right - 4);
  const rStart = Math.max(0, rEnd - segW);

  let lHits = 0;
  let lTotal = 0;
  for (let x = lStart; x <= lEnd; x += 2) {
    const p = readPixel(buf, w, x, y);
    lTotal += 1;
    if (isHeaderBorderPixel(p.r, p.g, p.b, p.luma, rarity)) lHits += 1;
  }

  let rHits = 0;
  let rTotal = 0;
  for (let x = rStart; x <= rEnd; x += 2) {
    const p = readPixel(buf, w, x, y);
    rTotal += 1;
    if (isHeaderBorderPixel(p.r, p.g, p.b, p.luma, rarity)) rHits += 1;
  }

  const lRatio = lTotal > 0 ? lHits / lTotal : 0;
  const rRatio = rTotal > 0 ? rHits / rTotal : 0;
  // Require BOTH left and right outer margins to carry the border line
  return Math.min(lRatio, rRatio);
}

/**
 * Captures the target display once via Electron's `desktopCapturer` (read-only screen read,
 * zero game memory access) and locates the exact bounding rectangle of the open PoE2 item tooltip.
 */
export async function detectPoE2TooltipRect(params: {
  display: Display;
  cursorX: number;
  cursorY: number;
  item: ParsedPoE2Item;
}): Promise<DetectedTooltipRect | null> {
  const { display, cursorX, cursorY, item } = params;

  const aspect = display.bounds.height / Math.max(1, display.bounds.width);
  const reqW = Math.min(MAX_CAPTURE_WIDTH, display.bounds.width);
  const reqH = Math.max(100, Math.round(reqW * aspect));

  let sources: Electron.DesktopCapturerSource[];
  try {
    sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: reqW, height: reqH },
    });
  } catch {
    return null;
  }

  if (sources.length === 0) return null;

  const source =
    sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  const img = source.thumbnail;
  if (img.isEmpty()) return null;

  const size = img.getSize();
  const w = size.width;
  const h = size.height;
  const buf = img.toBitmap();
  if (buf.length < w * h * 4) return null;

  const scaleX = display.bounds.width / w;
  const scaleY = display.bounds.height / h;

  const cx = Math.max(0, Math.min(w - 1, Math.round((cursorX - display.bounds.x) / scaleX)));
  const cy = Math.max(0, Math.min(h - 1, Math.round((cursorY - display.bounds.y) / scaleY)));

  const minTooltipW = Math.round(Math.min(w * 0.24, 230));
  const maxTooltipW = Math.round(w * 0.72);
  const stepX = 3;
  const minSegLen = Math.round(minTooltipW * 0.7);
  const maxScanY = Math.min(h - 40, Math.max(cy + 15, Math.round(h * 0.78)));

  let best: {
    left: number;
    right: number;
    top: number;
    headerBottom: number;
    bottom: number;
    score: number;
  } | null = null;

  for (let y = 0; y < maxScanY; y += 2) {
    let runStart = -1;
    let lastHit = -1;
    let hits = 0;

    const consider = (left: number, right: number, hitCount: number) => {
      const segW = right - left;
      if (segW < minSegLen || segW > maxTooltipW) return null;
      if (hitCount < segW / (stepX * 2.1)) return null;
      return evaluateTooltipCandidate({
        buf,
        w,
        h,
        left,
        right,
        y,
        cx,
        cy,
        rarity: item.rarity,
      });
    };

    for (let x = 0; x < w; x += stepX) {
      const p = readPixel(buf, w, x, y);
      if (isHeaderBorderPixel(p.r, p.g, p.b, p.luma, item.rarity)) {
        if (runStart === -1) runStart = x;
        lastHit = x;
        hits += 1;
      } else if (runStart !== -1 && x - lastHit > 18) {
        const cand = consider(runStart, lastHit, hits);
        if (cand && (!best || cand.score > best.score)) {
          best = cand;
        }
        runStart = -1;
        lastHit = -1;
        hits = 0;
      }
    }

    if (runStart !== -1) {
      const cand = consider(runStart, lastHit, hits);
      if (cand && (!best || cand.score > best.score)) {
        best = cand;
      }
    }
  }

  if (!best || best.score < 0.48) {
    return null;
  }

  return {
    left: Math.round(display.bounds.x + best.left * scaleX),
    top: Math.round(display.bounds.y + best.top * scaleY),
    right: Math.round(display.bounds.x + best.right * scaleX),
    headerBottom: Math.round(display.bounds.y + best.headerBottom * scaleY),
    bottom: Math.round(display.bounds.y + best.bottom * scaleY),
    confidence: Math.round(best.score * 100) / 100,
  };
}

function evaluateTooltipCandidate(params: {
  buf: Buffer;
  w: number;
  h: number;
  left: number;
  right: number;
  y: number;
  cx: number;
  cy: number;
  rarity: ParsedPoE2Item['rarity'];
}): {
  left: number;
  right: number;
  top: number;
  headerBottom: number;
  bottom: number;
  score: number;
} | null {
  const { buf, w, h, left, right, y, cx, cy, rarity } = params;
  const span = right - left;
  if (span < 120) return null;

  // Reject lines that aren't near the hovered inventory cursor or equipped side-panel zone
  const isNearCursorX = cx >= left - 40 && cx <= right + 40;
  const isEquippedSidePanel = right >= w * 0.42 && right <= w * 0.72 && cx >= right - 30;
  if (!isNearCursorX && !isEquippedSidePanel) return null;

  // Must actually have border pixels in BOTH outer margins (filters out centered mod text lines!)
  const outerScore = hasOuterBorderLine(buf, w, left, right, y, rarity);
  if (outerScore < 0.55) return null;

  // Determine whether `y` is the TOP border or the BOTTOM divider of the ornate header bar
  let top = y;
  let headerBottom = -1;
  const minHeaderH = Math.max(16, Math.round(h * 0.032));
  const maxHeaderH = Math.min(Math.round(h * 0.115), 72);

  // First look UPWARD in case `y` locked onto the bottom divider of the title bar
  let foundTopAbove = -1;
  for (let dy = minHeaderH; dy <= maxHeaderH && y - dy >= 0; dy += 1) {
    if (hasOuterBorderLine(buf, w, left, right, y - dy, rarity) >= 0.55) {
      foundTopAbove = y - dy;
      break;
    }
  }

  if (foundTopAbove !== -1) {
    top = foundTopAbove;
    headerBottom = y;
  } else {
    // Look DOWNWARD for the matching bottom divider using OUTER margins only (never text!)
    for (let dy = minHeaderH; dy <= maxHeaderH && y + dy < h; dy += 1) {
      if (hasOuterBorderLine(buf, w, left, right, y + dy, rarity) >= 0.55) {
        headerBottom = y + dy;
        break;
      }
    }
  }

  // If no crisp second outer border was found, reject — avoids latching onto random lines
  if (headerBottom === -1) return null;

  // Verify the header interior (outer margins between top & headerBottom) is dark
  const hdrMidY = Math.min(h - 1, Math.round((top + headerBottom) / 2));
  const leftMarginXs = [
    Math.min(w - 1, left + Math.round(span * 0.05)),
    Math.min(w - 1, left + Math.round(span * 0.11)),
  ];
  const rightMarginXs = [
    Math.max(0, right - Math.round(span * 0.11)),
    Math.max(0, right - Math.round(span * 0.05)),
  ];
  const marginXs = [...leftMarginXs, ...rightMarginXs];

  let hdrDark = 0;
  for (const sx of marginXs) {
    const p = readPixel(buf, w, sx, hdrMidY);
    if (isTooltipDarkPixel(p.r, p.g, p.b, p.luma)) hdrDark += 1;
  }
  if (hdrDark < 3) return null;

  // Walk downward inside the body side margins to measure real tooltip height
  let bottom = headerBottom;
  let bodyDarkRows = 0;
  let nonDarkStreak = 0;
  for (let by = headerBottom + 4; by < h - 4; by += 3) {
    let darkHits = 0;
    for (const bx of marginXs) {
      const p = readPixel(buf, w, bx, by);
      if (isTooltipDarkPixel(p.r, p.g, p.b, p.luma)) darkHits += 1;
    }
    if (darkHits >= 3) {
      bodyDarkRows += 1;
      bottom = by;
      nonDarkStreak = 0;
    } else {
      nonDarkStreak += 1;
      if (nonDarkStreak >= 4) break;
    }
  }

  const bodyHeight = bottom - headerBottom;
  if (bodyHeight < 24 || bodyDarkRows < 6) return null;

  // Reject boxes extending far below the hovered slot in inventory mode
  const isAboveCursor = bottom <= cy + 45;
  if (!isAboveCursor && !isEquippedSidePanel) return null;

  // Refine exact left/right edges outward along the header border row & upper dark body
  let refinedRight = right;
  let refinedLeft = left;
  const checkY = Math.min(h - 1, headerBottom + 10);

  // Expand right up to 45px while border or dark body continues
  let missStreak = 0;
  for (let x = right; x < Math.min(w - 1, right + 45); x += 1) {
    const pb = readPixel(buf, w, x, headerBottom);
    const pd = readPixel(buf, w, x, checkY);
    if (
      isHeaderBorderPixel(pb.r, pb.g, pb.b, pb.luma, rarity) ||
      isTooltipDarkPixel(pd.r, pd.g, pd.b, pd.luma)
    ) {
      refinedRight = x;
      missStreak = 0;
    } else {
      missStreak += 1;
      if (missStreak >= 4) break;
    }
  }

  // Expand left up to 45px while border or dark body continues
  missStreak = 0;
  for (let x = left; x > Math.max(0, left - 45); x -= 1) {
    const pb = readPixel(buf, w, x, headerBottom);
    const pd = readPixel(buf, w, x, checkY);
    if (
      isHeaderBorderPixel(pb.r, pb.g, pb.b, pb.luma, rarity) ||
      isTooltipDarkPixel(pd.r, pd.g, pd.b, pd.luma)
    ) {
      refinedLeft = x;
      missStreak = 0;
    } else {
      missStreak += 1;
      if (missStreak >= 4) break;
    }
  }

  // Clamp right edge strictly left of the Inventory panel in equipped-gear mode
  if (isEquippedSidePanel) {
    const maxEquippedRight = Math.round(w * 0.71);
    if (refinedRight > maxEquippedRight) refinedRight = right;
  }

  const headerBonus = outerScore * 0.4;
  const sizeScore = Math.min(1, (refinedRight - refinedLeft) / (w * 0.44)) * 0.25;
  const heightScore = Math.min(1, bodyHeight / (h * 0.24)) * 0.2;
  const darkScore = (hdrDark / marginXs.length) * 0.15;

  return {
    left: refinedLeft,
    right: refinedRight,
    top,
    headerBottom,
    bottom,
    score: headerBonus + sizeScore + heightScore + darkScore,
  };
}
