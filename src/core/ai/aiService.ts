import type {
  AiAnalysisReport,
  AiAnalyzeRequest,
  AiChatRequest,
  AiChatStepMessage,
  AiChatStepRequest,
  AiChatStepResponse,
  AiProvider,
  AiSettingsPublic,
  AiSettingsUpdate,
  AiToolCallPayload,
} from '@/types';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  normalizeGroqModel,
} from '@/types/ai';
import {
  POE2_AI_TOOL_DECLARATIONS,
  executePoE2Tool,
  type AiToolExecutionContext,
} from './aiTools';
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

async function callAiChatStep(request: AiChatStepRequest): Promise<AiChatStepResponse> {
  const api = window.poe2Api;
  if (api?.ai?.chatStep) {
    const res = await api.ai.chatStep(request);
    if (!res.ok || !res.data) {
      throw new Error(res.error ?? 'Error al ejecutar paso con herramientas de IA.');
    }
    return res.data;
  }

  // Browser dev fallback (direct fetch to Groq/Gemini with native tool-calling)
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
        ? 'No hay API key de Google AI Studio configurada.'
        : 'No hay API key de Groq configurada.'
    );
  }

  if (provider === 'gemini') {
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
        if (prev && prev.role === 'user' && prev.parts.some((p) => typeof p === 'object' && p !== null && 'functionResponse' in p)) {
          prev.parts.push(part);
        } else {
          contents.push({ role: 'user', parts: [part] });
        }
      } else if (m.role === 'assistant' && m.rawParts && m.rawParts.length > 0) {
        contents.push({ role: 'model', parts: m.rawParts });
      } else if (m.role === 'assistant' && m.toolCalls?.length) {
        const parts: unknown[] = [];
        if (m.content) parts.push({ text: m.content });
        for (const tc of m.toolCalls) parts.push({ functionCall: { name: tc.name, args: tc.args ?? {} } });
        contents.push({ role: 'model', parts });
      } else {
        contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content ?? '' }] });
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
    if (request.tools?.length) {
      payload.tools = [{ functionDeclarations: request.tools }];
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      if (response.status === 400 && request.tools?.length && /function|tool|declaration|schema/i.test(detail)) {
        return { toolsUnsupported: true, provider, model };
      }
      throw new Error(formatProviderError('Google AI Studio', response.status, detail));
    }
    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; functionCall?: { name?: string; args?: Record<string, unknown> } }> } }>;
    };
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const fnCalls = parts.filter((p) => p.functionCall?.name);
    if (fnCalls.length > 0) {
      return {
        reply: parts.map((p) => p.text ?? '').join('').trim() || undefined,
        toolCalls: fnCalls.map((p, idx) => ({
          id: `gem_${Date.now()}_${idx}`,
          name: p.functionCall?.name ?? '',
          args: p.functionCall?.args ?? {},
        })),
        rawParts: parts,
        provider,
        model,
      };
    }
    return { reply: parts.map((p) => p.text ?? '').join('').trim(), provider, model };
  }

  // Groq browser fallback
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
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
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
  const body: Record<string, unknown> = {
    model,
    temperature: request.temperature ?? 0.25,
    max_completion_tokens: isReasoningModel ? 2400 : 2048,
    messages: formattedMessages,
  };
  if (isReasoningModel) body.reasoning_effort = 'low';
  if (request.tools?.length) {
    body.tools = request.tools.map((t) => ({ type: 'function', function: t }));
    body.tool_choice = 'auto';
  }
  let response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    if (response.status === 400 && isReasoningModel && detail.includes('reasoning_effort')) {
      delete body.reasoning_effort;
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
      });
    } else if (response.status === 400 && request.tools?.length && /tool|function_call|tool_use_failed/i.test(detail)) {
      return { toolsUnsupported: true, provider, model };
    } else {
      throw new Error(formatProviderError('Groq', response.status, detail));
    }
  }
  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> } }>;
  };
  const msg = json.choices?.[0]?.message;
  const rawCalls = msg?.tool_calls ?? [];
  if (rawCalls.length > 0) {
    const toolCalls: AiToolCallPayload[] = rawCalls.map((tc, idx) => {
      let args: Record<string, unknown> = {};
      try {
        args = tc.function?.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
      } catch {
        args = {};
      }
      return { id: tc.id || `call_${Date.now()}_${idx}`, name: tc.function?.name ?? '', args };
    }).filter((tc) => Boolean(tc.name));
    if (toolCalls.length > 0) {
      return {
        reply: msg?.content ? msg.content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() : undefined,
        toolCalls,
        provider,
        model,
      };
    }
  }
  return { reply: msg?.content?.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() ?? '', provider, model };
}

/**
 * Runs a bounded multi-turn AI chat with local PoE2/PoB2 tool-calling
 * (lookup_gem, search_gems, check_support_compatibility, simulate_spirit_swap,
 * search_tree_nodes, get_build_constraints). Falls back seamlessly to plain chat
 * if the selected provider/model does not support tool-calling.
 */
export async function sendAiChatWithTools(
  request: AiChatRequest,
  toolContext: AiToolExecutionContext,
  options?: { maxRounds?: number; onToolCall?: (toolName: string) => void }
): Promise<{ reply: string; provider: AiProvider; model: string; toolsUsed: string[] }> {
  const maxRounds = options?.maxRounds ?? 4;
  const toolHint = `${request.systemPrompt}\n\nTienes herramientas locales con datos OFICIALES de Path of Building 2 y el árbol GGG (lookup_gem, search_gems, check_support_compatibility, simulate_spirit_swap, lookup_unique, search_uniques, lookup_rune, search_runes, suggest_attribute_rebalance, search_tree_nodes, get_build_constraints). ÚSALAS antes de afirmar costes de Spirit, requisitos STR/DEX/INT, mods de únicos/runas, compatibilidad gema/soporte o existencia de una gema/nodo.`;

  const history: AiChatStepMessage[] = request.messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const toolsUsed = new Set<string>();

  for (let round = 0; round < maxRounds; round += 1) {
    const step = await callAiChatStep({
      provider: request.provider,
      model: request.model,
      systemPrompt: toolHint,
      messages: history,
      tools: POE2_AI_TOOL_DECLARATIONS,
      temperature: 0.25,
    });

    if (step.toolsUnsupported) {
      const plain = await sendAiChatMessage(request);
      return { ...plain, toolsUsed: [] };
    }

    if (step.toolCalls && step.toolCalls.length > 0 && round < maxRounds - 1) {
      history.push({
        role: 'assistant',
        content: step.reply,
        toolCalls: step.toolCalls,
        rawParts: step.rawParts,
      });

      for (const tc of step.toolCalls) {
        toolsUsed.add(tc.name);
        options?.onToolCall?.(tc.name);
        const result = executePoE2Tool(tc, toolContext);
        history.push({
          role: 'tool',
          toolCallId: tc.id,
          toolName: tc.name,
          toolResult: result,
        });
      }
      continue;
    }

    const finalReply = step.reply?.trim();
    if (!finalReply) {
      const plain = await sendAiChatMessage(request);
      return { ...plain, toolsUsed: Array.from(toolsUsed) };
    }
    return {
      reply: finalReply,
      provider: step.provider,
      model: step.model,
      toolsUsed: Array.from(toolsUsed),
    };
  }

  const fallback = await sendAiChatMessage(request);
  return { ...fallback, toolsUsed: Array.from(toolsUsed) };
}

/**
 * Generates an AI Optimizer report using local PoE2/PoB2 tool-calling first
 * (so even lighter models verify Spirit costs, attribute reqs, fromItem flags,
 * and support compatibility before returning JSON). Falls back cleanly to
 * `runAiAnalysis` if tools are unsupported or JSON parsing fails.
 */
export async function runAiAnalysisWithTools(
  request: AiAnalyzeRequest,
  toolContext: AiToolExecutionContext,
  options?: { maxRounds?: number; onToolCall?: (toolName: string) => void }
): Promise<AiAnalysisReport> {
  const maxRounds = options?.maxRounds ?? 4;
  const toolSystem = `${request.systemPrompt}\n\nAntes de devolver el JSON final, puedes usar las herramientas locales de PoB2/GGG (lookup_gem, search_gems, check_support_compatibility, simulate_spirit_swap, lookup_unique, search_uniques, lookup_rune, search_runes, suggest_attribute_rebalance, search_tree_nodes, get_build_constraints) para comprobar costes exactos de Spirit, requisitos STR/DEX/INT, mods de únicos/runas, fromItem y compatibilidad por tags. Cuando tengas los datos verificados, devuelve ÚNICAMENTE el JSON final válido.`;

  const history: AiChatStepMessage[] = [{ role: 'user', content: request.userPrompt }];
  let lastReply = '';
  let usedAnyTool = false;

  try {
    for (let round = 0; round < maxRounds; round += 1) {
      const step = await callAiChatStep({
        provider: request.provider,
        model: request.model,
        systemPrompt: toolSystem,
        messages: history,
        tools: POE2_AI_TOOL_DECLARATIONS,
        temperature: 0.2,
      });

      if (step.toolsUnsupported) {
        return runAiAnalysis(request);
      }

      if (step.toolCalls && step.toolCalls.length > 0 && round < maxRounds - 1) {
        usedAnyTool = true;
        history.push({
          role: 'assistant',
          content: step.reply,
          toolCalls: step.toolCalls,
          rawParts: step.rawParts,
        });
        for (const tc of step.toolCalls) {
          options?.onToolCall?.(tc.name);
          const result = executePoE2Tool(tc, toolContext);
          history.push({
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            toolResult: result,
          });
        }
        continue;
      }

      if (step.reply?.trim()) {
        lastReply = step.reply.trim();
        break;
      }
    }

    if (!lastReply) {
      return runAiAnalysis(request);
    }

    const settings = await loadAiSettings();
    const provider: AiProvider = request.provider ?? settings.defaultProvider;
    const model =
      request.model?.trim() ||
      (provider === 'gemini' ? settings.geminiModel : settings.groqModel);
    const report = parseAiReportText(lastReply, {
      buildId: request.buildId,
      weaponSet: request.weaponSet,
      provider,
      model,
      preferences: request.preferences,
      customGoal: request.customGoal,
      groundedContextSummary: request.groundedContextSummary,
    });
    return await saveAiReport(report);
  } catch (err) {
    // Only fall back automatically if tool-calling returned malformed JSON or failed after tool calls
    if (usedAnyTool) {
      return runAiAnalysis(request);
    }
    throw err;
  }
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
