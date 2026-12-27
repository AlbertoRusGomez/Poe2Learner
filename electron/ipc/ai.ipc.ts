import { ipcMain, safeStorage } from 'electron';
import https from 'https';
import { parseAiReportText } from '../../src/core/ai/buildDossier';
import {
  DEFAULT_GEMINI_MODEL,
  normalizeGroqModel,
  type ActiveWeaponSet,
  type AiAnalysisReport,
  type AiAnalyzeRequest,
  type AiChatRequest,
  type AiProvider,
  type AiSettingsPublic,
  type AiSettingsUpdate,
  type IpcResult,
} from '../../src/types';
import { getDatabase } from '../db/database';

const SETTINGS_KEYS = {
  defaultProvider: 'ai.defaultProvider',
  groqModel: 'ai.groqModel',
  geminiModel: 'ai.geminiModel',
  groqApiKey: 'ai.groqApiKey',
  geminiApiKey: 'ai.geminiApiKey',
} as const;

function getSetting(key: string): string | null {
  const db = getDatabase();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function setSetting(key: string, value: string): void {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

function deleteSetting(key: string): void {
  const db = getDatabase();
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
}

function encryptSecret(secret: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(secret);
    return `enc:${encrypted.toString('base64')}`;
  }
  return `plain:${secret}`;
}

function decryptSecret(stored: string | null): string | null {
  if (!stored) return null;
  if (stored.startsWith('enc:')) {
    if (!safeStorage.isEncryptionAvailable()) return null;
    try {
      const buf = Buffer.from(stored.slice(4), 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return null;
    }
  }
  if (stored.startsWith('plain:')) {
    return stored.slice(6);
  }
  return stored;
}

function maskKey(secret: string | null): string | undefined {
  if (!secret || secret.trim().length < 6) return undefined;
  const trimmed = secret.trim();
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function readPublicSettings(): AiSettingsPublic {
  const rawProvider = getSetting(SETTINGS_KEYS.defaultProvider);
  const defaultProvider: AiProvider = rawProvider === 'gemini' ? 'gemini' : 'groq';
  const groqModel = normalizeGroqModel(getSetting(SETTINGS_KEYS.groqModel));
  const geminiModel = getSetting(SETTINGS_KEYS.geminiModel) || DEFAULT_GEMINI_MODEL;
  const groqKey = decryptSecret(getSetting(SETTINGS_KEYS.groqApiKey));
  const geminiKey = decryptSecret(getSetting(SETTINGS_KEYS.geminiApiKey));

  return {
    defaultProvider,
    groqModel,
    geminiModel,
    hasGroqKey: Boolean(groqKey),
    hasGeminiKey: Boolean(geminiKey),
    groqKeyHint: maskKey(groqKey),
    geminiKeyHint: maskKey(geminiKey),
    storageMode: safeStorage.isEncryptionAvailable() ? 'safeStorage' : 'sqlite_plain',
  };
}

function httpsPostJson(
  urlStr: string,
  headers: Record<string, string>,
  payload: unknown,
  timeoutMs = 45000
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const data = JSON.stringify(payload);

    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tiempo de espera agotado al contactar con la API de IA.'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(data);
    req.end();
  });
}

function formatHttpError(providerLabel: string, status: number, body: string): string {
  if (status === 401 || status === 403) {
    return `API key de ${providerLabel} inválida o sin permisos (HTTP ${status}). Revísala en Ajustes IA.`;
  }
  if (status === 413) {
    return `El contexto enviado supera el límite de tokens por minuto de ${providerLabel} (HTTP 413). Prueba con Google AI Studio (Gemini) o un modelo con mayor límite TPM.`;
  }
  if (status === 429) {
    return `Límite de cuota alcanzado en ${providerLabel} (HTTP 429). Espera unos segundos o cambia de proveedor.`;
  }
  if (status === 404) {
    return `Modelo no encontrado en ${providerLabel} (HTTP 404). Cambia el modelo en Ajustes IA.`;
  }
  const snippet = body.replace(/\s+/g, ' ').slice(0, 180);
  return `Error en ${providerLabel} (HTTP ${status})${snippet ? `: ${snippet}` : ''}`;
}

async function callGroq(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature = 0.2
): Promise<string> {
  const isReasoningModel = /^openai\/gpt-oss/i.test(model);

  const sendRequest = (useJsonMode: boolean, includeReasoningEffort: boolean) => {
    const payload: Record<string, unknown> = {
      model,
      temperature,
      max_completion_tokens: isReasoningModel ? 3400 : 3000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };
    if (isReasoningModel && includeReasoningEffort) {
      payload.reasoning_effort = /120b/i.test(model) ? 'medium' : 'low';
    }
    if (useJsonMode) {
      payload.response_format = { type: 'json_object' };
    }
    return httpsPostJson(
      'https://api.groq.com/openai/v1/chat/completions',
      { Authorization: `Bearer ${apiKey}` },
      payload
    );
  };

  let res = await sendRequest(!isReasoningModel, true);

  if (res.status === 400 && res.body.includes('json_validate_failed')) {
    res = await sendRequest(false, true);
  } else if (res.status === 400 && isReasoningModel && res.body.includes('reasoning_effort')) {
    res = await sendRequest(false, false);
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Groq', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = parsed.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq devolvió una respuesta vacía.');
  }
  return content;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await httpsPostJson(url, {}, {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Google AI Studio', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new Error('Google AI Studio devolvió una respuesta vacía.');
  }
  return content;
}

export function registerAiIpcHandlers(): void {
  ipcMain.handle('ai:getSettings', (): IpcResult<AiSettingsPublic> => {
    try {
      return { ok: true, data: readPublicSettings() };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load AI settings',
      };
    }
  });

  ipcMain.handle(
    'ai:saveSettings',
    (_event, update: AiSettingsUpdate): IpcResult<AiSettingsPublic> => {
      try {
        if (update.defaultProvider === 'groq' || update.defaultProvider === 'gemini') {
          setSetting(SETTINGS_KEYS.defaultProvider, update.defaultProvider);
        }
        if (update.groqModel?.trim()) {
          setSetting(SETTINGS_KEYS.groqModel, normalizeGroqModel(update.groqModel));
        }
        if (update.geminiModel?.trim()) {
          setSetting(SETTINGS_KEYS.geminiModel, update.geminiModel.trim());
        }
        if (update.groqApiKey?.trim()) {
          setSetting(SETTINGS_KEYS.groqApiKey, encryptSecret(update.groqApiKey.trim()));
        }
        if (update.geminiApiKey?.trim()) {
          setSetting(SETTINGS_KEYS.geminiApiKey, encryptSecret(update.geminiApiKey.trim()));
        }
        return { ok: true, data: readPublicSettings() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to save AI settings',
        };
      }
    }
  );

  ipcMain.handle(
    'ai:clearKey',
    (_event, provider: AiProvider): IpcResult<AiSettingsPublic> => {
      try {
        if (provider === 'groq') deleteSetting(SETTINGS_KEYS.groqApiKey);
        if (provider === 'gemini') deleteSetting(SETTINGS_KEYS.geminiApiKey);
        return { ok: true, data: readPublicSettings() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to clear API key',
        };
      }
    }
  );

  ipcMain.handle(
    'ai:getLatestReport',
    (
      _event,
      buildId: string,
      weaponSet: ActiveWeaponSet = 1
    ): IpcResult<AiAnalysisReport | null> => {
      try {
        const db = getDatabase();
        const row = db
          .prepare(
            `SELECT report_json FROM ai_reports
             WHERE build_id = ? AND weapon_set = ?
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(buildId, weaponSet) as { report_json: string } | undefined;

        if (!row) return { ok: true, data: null };
        return { ok: true, data: JSON.parse(row.report_json) as AiAnalysisReport };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to load cached AI report',
        };
      }
    }
  );

  ipcMain.handle(
    'ai:saveReport',
    (_event, report: AiAnalysisReport): IpcResult<AiAnalysisReport> => {
      try {
        const db = getDatabase();
        db.prepare(
          `INSERT INTO ai_reports (id, build_id, weapon_set, provider, model, report_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET
             provider = excluded.provider,
             model = excluded.model,
             report_json = excluded.report_json,
             created_at = datetime('now')`
        ).run(
          report.id,
          report.buildId,
          report.weaponSet,
          report.provider,
          report.model,
          JSON.stringify(report)
        );
        return { ok: true, data: report };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to save AI report',
        };
      }
    }
  );

  ipcMain.handle(
    'ai:analyze',
    async (_event, request: AiAnalyzeRequest): Promise<IpcResult<AiAnalysisReport>> => {
      try {
        const settings = readPublicSettings();
        const provider: AiProvider = request.provider ?? settings.defaultProvider;
        const rawModel =
          request.model?.trim() ||
          (provider === 'gemini' ? settings.geminiModel : settings.groqModel);
        const model = provider === 'groq' ? normalizeGroqModel(rawModel) : rawModel;
        const secretKey = decryptSecret(
          getSetting(
            provider === 'gemini' ? SETTINGS_KEYS.geminiApiKey : SETTINGS_KEYS.groqApiKey
          )
        );

        if (!secretKey) {
          return {
            ok: false,
            error:
              provider === 'gemini'
                ? 'No hay API key de Google AI Studio guardada. Añádela en Ajustes IA.'
                : 'No hay API key de Groq guardada. Añádela en Ajustes IA o selecciona Google AI Studio.',
          };
        }

        const callOnce = (prompt: string, temperature: number) =>
          provider === 'gemini'
            ? callGemini(secretKey, model, request.systemPrompt, prompt)
            : callGroq(secretKey, model, request.systemPrompt, prompt, temperature);

        const parseMeta = {
          buildId: request.buildId,
          weaponSet: request.weaponSet,
          provider,
          model,
          preferences: request.preferences,
          customGoal: request.customGoal,
          groundedContextSummary: request.groundedContextSummary,
        };

        let report: AiAnalysisReport;
        const firstRawText = await callOnce(request.userPrompt, 0.2);
        try {
          report = parseAiReportText(firstRawText, parseMeta);
        } catch {
          const retryPrompt = `${request.userPrompt}\n\nIMPORTANTE: Tu respuesta anterior no fue un JSON válido. Devuelve ÚNICAMENTE el objeto JSON completo y cerrado (sin markdown ni explicaciones fuera del JSON), y mantén las descripciones breves.`;
          const retryRawText = await callOnce(retryPrompt, 0.1);
          report = parseAiReportText(retryRawText, parseMeta);
        }

        const db = getDatabase();
        db.prepare(
          `INSERT INTO ai_reports (id, build_id, weapon_set, provider, model, report_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
        ).run(
          report.id,
          report.buildId,
          report.weaponSet,
          report.provider,
          report.model,
          JSON.stringify(report)
        );

        return { ok: true, data: report };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'AI analysis failed',
        };
      }
    }
  );

  ipcMain.handle(
    'ai:chat',
    async (
      _event,
      request: AiChatRequest
    ): Promise<IpcResult<{ reply: string; provider: AiProvider; model: string }>> => {
      try {
        const settings = readPublicSettings();
        const provider: AiProvider = request.provider ?? settings.defaultProvider;
        const rawModel =
          request.model?.trim() ||
          (provider === 'gemini' ? settings.geminiModel : settings.groqModel);
        const model = provider === 'groq' ? normalizeGroqModel(rawModel) : rawModel;
        const secretKey = decryptSecret(
          getSetting(
            provider === 'gemini' ? SETTINGS_KEYS.geminiApiKey : SETTINGS_KEYS.groqApiKey
          )
        );

        if (!secretKey) {
          return {
            ok: false,
            error:
              provider === 'gemini'
                ? 'No hay API key de Google AI Studio guardada. Añádela en Ajustes IA.'
                : 'No hay API key de Groq guardada. Añádela en Ajustes IA o selecciona Google AI Studio.',
          };
        }

        const reply =
          provider === 'gemini'
            ? await callGeminiChat(secretKey, model, request.systemPrompt, request.messages)
            : await callGroqChat(secretKey, model, request.systemPrompt, request.messages);

        return { ok: true, data: { reply, provider, model } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'AI chat failed',
        };
      }
    }
  );
}

async function callGroqChat(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<string> {
  const isReasoningModel = /^openai\/gpt-oss/i.test(model);
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.35,
    max_completion_tokens: 2048,
    messages: [{ role: 'system', content: systemPrompt }, ...messages],
  };
  if (isReasoningModel) {
    payload.reasoning_effort = 'low';
  }

  let res = await httpsPostJson(
    'https://api.groq.com/openai/v1/chat/completions',
    { Authorization: `Bearer ${apiKey}` },
    payload
  );

  if (res.status === 400 && isReasoningModel && res.body.includes('reasoning_effort')) {
    delete payload.reasoning_effort;
    res = await httpsPostJson(
      'https://api.groq.com/openai/v1/chat/completions',
      { Authorization: `Bearer ${apiKey}` },
      payload
    );
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Groq', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = parsed.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq devolvió una respuesta vacía.');
  }
  return content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function callGeminiChat(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await httpsPostJson(url, {}, {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature: 0.35,
    },
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Google AI Studio', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new Error('Google AI Studio devolvió una respuesta vacía.');
  }
  return content.trim();
}
