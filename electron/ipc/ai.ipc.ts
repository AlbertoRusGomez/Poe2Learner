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
  type AiChatStepRequest,
  type AiChatStepResponse,
  type AiProvider,
  type AiSettingsPublic,
  type AiSettingsUpdate,
  type AiToolCallPayload,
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
    'ai:transcribeAudio',
    async (
      _event,
      params: { audioBase64: string; mimeType: string; language?: string }
    ): Promise<IpcResult<{ text: string; provider: 'groq' }>> => {
      try {
        const apiKey = decryptSecret(getSetting(SETTINGS_KEYS.groqApiKey));
        if (!apiKey) {
          return {
            ok: false,
            error:
              'Configura una API key de Groq (gratis) en Ajustes IA para usar el dictado por voz en la app de escritorio.',
          };
        }

        const audioBuffer = Buffer.from(params.audioBase64 || '', 'base64');
        if (audioBuffer.length === 0) {
          return { ok: false, error: 'No se capturó audio desde el micrófono.' };
        }
        if (audioBuffer.length > 20 * 1024 * 1024) {
          return { ok: false, error: 'El audio es demasiado largo (máximo 20 MB).' };
        }

        const mimeType = params.mimeType || 'audio/webm';
        const ext = mimeType.includes('ogg')
          ? 'ogg'
          : mimeType.includes('mp4') || mimeType.includes('m4a')
            ? 'm4a'
            : mimeType.includes('wav')
              ? 'wav'
              : 'webm';
        const language = params.language?.trim() || 'es';

        const boundary = `----Poe2LearnerVoice${Date.now().toString(16)}`;
        const chunks: Buffer[] = [];
        const addField = (name: string, value: string) => {
          chunks.push(
            Buffer.from(
              `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
              'utf-8'
            )
          );
        };
        addField('model', 'whisper-large-v3-turbo');
        addField('language', language);
        addField('response_format', 'json');
        chunks.push(
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="voice.${ext}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
            'utf-8'
          )
        );
        chunks.push(audioBuffer);
        chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8'));
        const body = Buffer.concat(chunks);

        const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
          const req = https.request(
            {
              hostname: 'api.groq.com',
              port: 443,
              path: '/openai/v1/audio/transcriptions',
              method: 'POST',
              headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': `multipart/form-data; boundary=${boundary}`,
                'Content-Length': body.length,
              },
              timeout: 45000,
            },
            (response) => {
              const respChunks: Buffer[] = [];
              response.on('data', (c: Buffer) => respChunks.push(c));
              response.on('end', () => {
                resolve({
                  status: response.statusCode ?? 0,
                  body: Buffer.concat(respChunks).toString('utf-8'),
                });
              });
            }
          );
          req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado al transcribir audio.')));
          req.on('error', reject);
          req.write(body);
          req.end();
        });

        if (res.status < 200 || res.status >= 300) {
          return { ok: false, error: formatHttpError('Groq Whisper', res.status, res.body) };
        }

        const parsed = JSON.parse(res.body) as { text?: string };
        const text = parsed.text?.trim() ?? '';
        if (!text) {
          return { ok: false, error: 'No se detectó voz clara en la grabación.' };
        }

        return { ok: true, data: { text, provider: 'groq' } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Error al transcribir audio.',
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

  ipcMain.handle(
    'ai:chatStep',
    async (
      _event,
      request: AiChatStepRequest
    ): Promise<IpcResult<AiChatStepResponse>> => {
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

        const data =
          provider === 'gemini'
            ? await callGeminiChatStep(secretKey, model, request)
            : await callGroqChatStep(secretKey, model, request);

        return { ok: true, data: { ...data, provider, model } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'AI tool step failed',
        };
      }
    }
  );
}

async function callGroqChatStep(
  apiKey: string,
  model: string,
  request: AiChatStepRequest
): Promise<Omit<AiChatStepResponse, 'provider' | 'model'>> {
  const isReasoningModel = /^openai\/gpt-oss/i.test(model);
  const formattedMessages: Array<Record<string, unknown>> = [
    { role: 'system', content: request.systemPrompt },
  ];

  for (const m of request.messages) {
    if (m.role === 'tool') {
      formattedMessages.push({
        role: 'tool',
        tool_call_id: m.toolCallId ?? 'call_0',
        name: m.toolName ?? 'tool',
        content: JSON.stringify(m.toolResult ?? {}),
      });
    } else if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      formattedMessages.push({
        role: 'assistant',
        content: m.content ?? null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args ?? {}) },
        })),
      });
    } else {
      formattedMessages.push({ role: m.role, content: m.content ?? '' });
    }
  }

  const payload: Record<string, unknown> = {
    model,
    temperature: request.temperature ?? 0.25,
    max_completion_tokens: isReasoningModel ? 2400 : 2048,
    messages: formattedMessages,
  };
  if (isReasoningModel) {
    payload.reasoning_effort = 'low';
  }
  if (request.tools && request.tools.length > 0) {
    payload.tools = request.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
    payload.tool_choice = 'auto';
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

  if (
    res.status === 400 &&
    request.tools?.length &&
    /tool|function_call|tool_use_failed/i.test(res.body)
  ) {
    return { toolsUnsupported: true };
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Groq', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
  };
  const msg = parsed.choices?.[0]?.message;
  const rawCalls = msg?.tool_calls ?? [];
  if (rawCalls.length > 0) {
    const toolCalls: AiToolCallPayload[] = rawCalls.map((tc, idx) => {
      let args: Record<string, unknown> = {};
      try {
        args = tc.function?.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
      } catch {
        args = {};
      }
      return {
        id: tc.id || `call_${Date.now()}_${idx}`,
        name: tc.function?.name ?? '',
        args,
      };
    }).filter((tc) => Boolean(tc.name));
    if (toolCalls.length > 0) {
      return {
        reply: msg?.content ? msg.content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() : undefined,
        toolCalls,
      };
    }
  }

  const content = msg?.content?.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!content) {
    throw new Error('Groq devolvió una respuesta vacía.');
  }
  return { reply: content };
}

async function callGeminiChatStep(
  apiKey: string,
  model: string,
  request: AiChatStepRequest
): Promise<Omit<AiChatStepResponse, 'provider' | 'model'>> {
  const contents: Array<{ role: string; parts: unknown[] }> = [];
  for (const m of request.messages) {
    if (m.role === 'tool') {
      const part = {
        functionResponse: {
          name: m.toolName ?? 'tool',
          response: { result: m.toolResult ?? {} },
        },
      };
      const prev = contents[contents.length - 1];
      if (prev && prev.role === 'user' && Array.isArray(prev.parts) && prev.parts.some((p) => typeof p === 'object' && p !== null && 'functionResponse' in p)) {
        prev.parts.push(part);
      } else {
        contents.push({ role: 'user', parts: [part] });
      }
    } else if (m.role === 'assistant' && m.rawParts && m.rawParts.length > 0) {
      contents.push({ role: 'model', parts: m.rawParts });
    } else if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      const parts: unknown[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.toolCalls) {
        parts.push({ functionCall: { name: tc.name, args: tc.args ?? {} } });
      }
      contents.push({ role: 'model', parts });
    } else {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content ?? '' }],
      });
    }
  }

  const payload: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: request.systemPrompt }] },
    contents,
    generationConfig: {
      temperature: request.temperature ?? 0.25,
      ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (request.tools && request.tools.length > 0) {
    payload.tools = [
      {
        functionDeclarations: request.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      },
    ];
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await httpsPostJson(url, {}, payload);

  if (
    res.status === 400 &&
    request.tools?.length &&
    /function|tool|declaration|schema/i.test(res.body)
  ) {
    return { toolsUnsupported: true };
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(formatHttpError('Google AI Studio', res.status, res.body));
  }

  const parsed = JSON.parse(res.body) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          functionCall?: { name?: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
  };
  const parts = parsed.candidates?.[0]?.content?.parts ?? [];
  const fnCalls = parts.filter((p) => p.functionCall?.name);
  if (fnCalls.length > 0) {
    const toolCalls: AiToolCallPayload[] = fnCalls.map((p, idx) => ({
      id: `gem_${Date.now()}_${idx}`,
      name: p.functionCall?.name ?? '',
      args: p.functionCall?.args ?? {},
    }));
    const textPart = parts.map((p) => p.text ?? '').join('').trim();
    return {
      reply: textPart || undefined,
      toolCalls,
      rawParts: parts,
    };
  }

  const content = parts.map((p) => p.text ?? '').join('').trim();
  if (!content) {
    throw new Error('Google AI Studio devolvió una respuesta vacía.');
  }
  return { reply: content };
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
