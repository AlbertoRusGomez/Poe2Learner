import type {
  AiAnalysisReport,
  AiAnalyzeRequest,
  AiChatRequest,
  AiProvider,
  AiSettingsPublic,
  AiSettingsUpdate,
} from '@/types';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  normalizeGroqModel,
} from '@/types/ai';
import { parseAiReportText } from './buildDossier';

const STORAGE_KEY_SETTINGS = 'poe2.ai.settings.v1';
const STORAGE_KEY_REPORT_PREFIX = 'poe2.ai.report.v1.';

interface BrowserAiStoredSettings {
  defaultProvider: AiProvider;
  groqModel: string;
  geminiModel: string;
  groqApiKey?: string;
  geminiApiKey?: string;
}

function maskKey(key: string | undefined): string | undefined {
  if (!key || key.trim().length < 6) return undefined;
  const trimmed = key.trim();
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function readBrowserSettings(): BrowserAiStoredSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrowserAiStoredSettings>;
      return {
        defaultProvider: parsed.defaultProvider === 'gemini' ? 'gemini' : 'groq',
        groqModel: normalizeGroqModel(parsed.groqModel),
        geminiModel: parsed.geminiModel?.trim() || DEFAULT_GEMINI_MODEL,
        groqApiKey: parsed.groqApiKey?.trim() || undefined,
        geminiApiKey: parsed.geminiApiKey?.trim() || undefined,
      };
    }
  } catch {
    // ignore storage read error
  }
  return {
    defaultProvider: 'groq',
    groqModel: DEFAULT_GROQ_MODEL,
    geminiModel: DEFAULT_GEMINI_MODEL,
  };
}

function toPublicBrowserSettings(s: BrowserAiStoredSettings): AiSettingsPublic {
  return {
    defaultProvider: s.defaultProvider,
    groqModel: s.groqModel,
    geminiModel: s.geminiModel,
    hasGroqKey: Boolean(s.groqApiKey),
    hasGeminiKey: Boolean(s.geminiApiKey),
    groqKeyHint: maskKey(s.groqApiKey),
    geminiKeyHint: maskKey(s.geminiApiKey),
    storageMode: 'localStorage',
  };
}

export async function loadAiSettings(): Promise<AiSettingsPublic> {
  const api = window.poe2Api;
  if (api?.ai?.getSettings) {
    const res = await api.ai.getSettings();
    if (res.ok && res.data) return res.data;
  }
  return toPublicBrowserSettings(readBrowserSettings());
}

export async function saveAiSettings(update: AiSettingsUpdate): Promise<AiSettingsPublic> {
  const api = window.poe2Api;
  if (api?.ai?.saveSettings) {
    const res = await api.ai.saveSettings(update);
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? 'No se pudieron guardar los ajustes de IA.');
    }
    return res.data;
  }

  const current = readBrowserSettings();
  const next: BrowserAiStoredSettings = {
    defaultProvider: update.defaultProvider ?? current.defaultProvider,
    groqModel: update.groqModel ? normalizeGroqModel(update.groqModel) : current.groqModel,
    geminiModel: update.geminiModel?.trim() || current.geminiModel,
    groqApiKey:
      update.groqApiKey !== undefined && update.groqApiKey.trim().length > 0
        ? update.groqApiKey.trim()
        : current.groqApiKey,
    geminiApiKey:
      update.geminiApiKey !== undefined && update.geminiApiKey.trim().length > 0
        ? update.geminiApiKey.trim()
        : current.geminiApiKey,
  };
  window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
  return toPublicBrowserSettings(next);
}

export async function clearAiKey(provider: AiProvider): Promise<AiSettingsPublic> {
  const api = window.poe2Api;
  if (api?.ai?.clearKey) {
    const res = await api.ai.clearKey(provider);
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? 'No se pudo borrar la API key.');
    }
    return res.data;
  }

  const current = readBrowserSettings();
  if (provider === 'groq') delete current.groqApiKey;
  if (provider === 'gemini') delete current.geminiApiKey;
  window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(current));
  return toPublicBrowserSettings(current);
}

export async function saveAiReport(report: AiAnalysisReport): Promise<AiAnalysisReport> {
  const api = window.poe2Api;
  if (api?.ai?.saveReport) {
    const res = await api.ai.saveReport(report);
    if (res.ok && res.data) return res.data;
  }

  try {
    window.localStorage.setItem(
      `${STORAGE_KEY_REPORT_PREFIX}${report.buildId}.${report.weaponSet}`,
      JSON.stringify(report)
    );
  } catch {
    // ignore storage write error
  }
  return report;
}

export async function getLatestAiReport(
  buildId: string,
  weaponSet: number
): Promise<AiAnalysisReport | null> {
  const api = window.poe2Api;
  if (api?.ai?.getLatestReport) {
    const res = await api.ai.getLatestReport(buildId, weaponSet as 1 | 2 | 3);
    if (res.ok) return res.data ?? null;
  }

  try {
    const raw = window.localStorage.getItem(
      `${STORAGE_KEY_REPORT_PREFIX}${buildId}.${weaponSet}`
    );
    if (!raw) return null;
    return JSON.parse(raw) as AiAnalysisReport;
  } catch {
    return null;
  }
}

async function runBrowserGroq(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature = 0.2
): Promise<string> {
  const isReasoningModel = /^openai\/gpt-oss/i.test(model);

  const sendRequest = async (useJsonMode: boolean) => {
    const body: Record<string, unknown> = {
      model,
      temperature,
      max_completion_tokens: isReasoningModel ? 3400 : 3000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    if (isReasoningModel) {
      body.reasoning_effort = /120b/i.test(model) ? 'medium' : 'low';
    }
    if (useJsonMode) {
      body.response_format = { type: 'json_object' };
    }

    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  };

  // Try JSON mode first on non-reasoning models; for gpt-oss reasoning models try without
  // strict server-side json_object validation first if retry is needed, since our parser handles
  // clean JSON extraction reliably.
  let response = await sendRequest(!isReasoningModel);

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 400 && detail.includes('json_validate_failed')) {
      response = await sendRequest(false);
      if (!response.ok) {
        const retryDetail = await response.text().catch(() => '');
        throw new Error(formatProviderError('Groq', response.status, retryDetail));
      }
    } else if (response.status === 400 && isReasoningModel && detail.includes('reasoning_effort')) {
      // Fallback if model variant rejects reasoning_effort
      const fallbackRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_completion_tokens: 4096,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!fallbackRes.ok) {
        const retryDetail = await fallbackRes.text().catch(() => '');
        throw new Error(formatProviderError('Groq', fallbackRes.status, retryDetail));
      }
      response = fallbackRes;
    } else {
      throw new Error(formatProviderError('Groq', response.status, detail));
    }
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq devolvió una respuesta vacía.');
  }
  return content;
}

async function runBrowserGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(formatProviderError('Google AI Studio', response.status, detail));
  }

  const json = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new Error('Google AI Studio devolvió una respuesta vacía.');
  }
  return content;
}

function formatProviderError(providerLabel: string, status: number, detail: string): string {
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
    return `Modelo no encontrado en ${providerLabel} (HTTP 404). Cambia el nombre del modelo en Ajustes IA.`;
  }
  const snippet = detail.replace(/\s+/g, ' ').slice(0, 180);
  return `Error en ${providerLabel} (HTTP ${status})${snippet ? `: ${snippet}` : ''}`;
}

export async function runAiAnalysis(request: AiAnalyzeRequest): Promise<AiAnalysisReport> {
  const api = window.poe2Api;
  if (api?.ai?.analyze) {
    const res = await api.ai.analyze(request);
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? 'Error al ejecutar el análisis con IA.');
    }
    return res.data;
  }

  const settings = readBrowserSettings();
  const provider: AiProvider = request.provider ?? settings.defaultProvider;
  const rawModel =
    request.model?.trim() ||
    (provider === 'gemini' ? settings.geminiModel : settings.groqModel);
  const model = provider === 'groq' ? normalizeGroqModel(rawModel) : rawModel;
  const apiKey = provider === 'gemini' ? settings.geminiApiKey : settings.groqApiKey;

  if (!apiKey) {
    throw new Error(
      provider === 'gemini'
        ? 'No hay API key de Google AI Studio configurada. Añádela en Ajustes IA.'
        : 'No hay API key de Groq configurada. Añádela en Ajustes IA o cambia a Google AI Studio.'
    );
  }

  const callOnce = (prompt: string, temperature: number) =>
    provider === 'gemini'
      ? runBrowserGemini(apiKey, model, request.systemPrompt, prompt)
      : runBrowserGroq(apiKey, model, request.systemPrompt, prompt, temperature);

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
    // Automatic single retry with stricter reminder and lower temperature when JSON is malformed
    const retryPrompt = `${request.userPrompt}\n\nIMPORTANTE: Tu respuesta anterior no fue un JSON válido. Devuelve ÚNICAMENTE el objeto JSON completo y cerrado (sin markdown ni explicaciones fuera del JSON), y mantén las descripciones breves.`;
    const retryRawText = await callOnce(retryPrompt, 0.1);
    report = parseAiReportText(retryRawText, parseMeta);
  }

  try {
    window.localStorage.setItem(
      `${STORAGE_KEY_REPORT_PREFIX}${request.buildId}.${request.weaponSet}`,
      JSON.stringify(report)
    );
  } catch {
    // ignore storage quota errors
  }

  return report;
}

export async function sendAiChatMessage(
  request: AiChatRequest
): Promise<{ reply: string; provider: AiProvider; model: string }> {
  const api = window.poe2Api;
  if (api?.ai?.chat) {
    const res = await api.ai.chat(request);
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? 'Error al enviar mensaje al chat de IA.');
    }
    return res.data;
  }

  const settings = readBrowserSettings();
  const provider: AiProvider = request.provider ?? settings.defaultProvider;
  const rawModel =
    request.model?.trim() ||
    (provider === 'gemini' ? settings.geminiModel : settings.groqModel);
  const model = provider === 'groq' ? normalizeGroqModel(rawModel) : rawModel;
  const apiKey = provider === 'gemini' ? settings.geminiApiKey : settings.groqApiKey;

  if (!apiKey) {
    throw new Error(
      provider === 'gemini'
        ? 'No hay API key de Google AI Studio configurada. Añádela en Ajustes IA.'
        : 'No hay API key de Groq configurada. Añádela en Ajustes IA o cambia a Google AI Studio.'
    );
  }

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.systemPrompt }] },
        contents: request.messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        generationConfig: { temperature: 0.35 },
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(formatProviderError('Google AI Studio', response.status, detail));
    }
    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!reply) throw new Error('Google AI Studio devolvió una respuesta vacía.');
    return { reply, provider, model };
  }

  const isReasoningModel = /^openai\/gpt-oss/i.test(model);
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.35,
    max_completion_tokens: 2048,
    messages: [{ role: 'system', content: request.systemPrompt }, ...request.messages],
  };
  if (isReasoningModel) {
    payload.reasoning_effort = 'low';
  }

  let response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 400 && isReasoningModel && detail.includes('reasoning_effort')) {
      delete payload.reasoning_effort;
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const retryDetail = await response.text().catch(() => '');
        throw new Error(formatProviderError('Groq', response.status, retryDetail));
      }
    } else {
      throw new Error(formatProviderError('Groq', response.status, detail));
    }
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = json.choices?.[0]?.message?.content
    ?.replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  if (!reply) throw new Error('Groq devolvió una respuesta vacía.');
  return { reply, provider, model };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioForChat(
  audioBlob: Blob,
  language = 'es'
): Promise<{ text: string; provider: 'groq' }> {
  const mimeType = audioBlob.type || 'audio/webm';
  const api = window.poe2Api;

  if (api?.ai?.transcribeAudio) {
    const audioBase64 = await blobToBase64(audioBlob);
    const res = await api.ai.transcribeAudio({ audioBase64, mimeType, language });
    if (!res.ok || !res.data?.text) {
      throw new Error(res.error ?? 'No se pudo transcribir el audio.');
    }
    return res.data;
  }

  // Browser fallback using Groq Whisper if a key is stored in localStorage
  const stored = readBrowserSettings();
  if (!stored.groqApiKey) {
    throw new Error(
      'Configura una API key de Groq (gratis) en Ajustes IA para transcribir audio.'
    );
  }

  const ext = mimeType.includes('ogg')
    ? 'ogg'
    : mimeType.includes('mp4') || mimeType.includes('m4a')
      ? 'm4a'
      : 'webm';
  const form = new FormData();
  form.append('file', audioBlob, `voice.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', language);
  form.append('response_format', 'json');

  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stored.groqApiKey}`,
    },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(formatProviderError('Groq Whisper', response.status, detail));
  }

  const json = (await response.json()) as { text?: string };
  const text = json.text?.trim() ?? '';
  if (!text) throw new Error('No se detectó voz clara en la grabación.');
  return { text, provider: 'groq' };
}
