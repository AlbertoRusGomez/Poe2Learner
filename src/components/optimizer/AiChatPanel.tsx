import { ArrowRight, Check, Loader2, MessageSquare, PlusCircle, Send, Trash2 } from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { sendAiChatMessage } from '@/core/ai/aiService';
import { buildAiChatSystemPrompt } from '@/core/ai/buildDossier';
import type {
  ActiveWeaponSet,
  AiAnalysisReport,
  AiChatMessage,
  AiOptimizationPreference,
  AiProvider,
  CharacterBuild,
} from '@/types';

interface AiChatPanelProps {
  build: CharacterBuild;
  activeWeaponSet: ActiveWeaponSet;
  report: AiAnalysisReport | null;
  preferences: AiOptimizationPreference[];
  provider: AiProvider;
  model: string;
  hasActiveKey: boolean;
  onOpenSettings: () => void;
  onApplyToReport?: (userQuestion: string, assistantReply: string) => Promise<string>;
  onSwitchToReport?: () => void;
}

const QUICK_PROMPTS = [
  '¿Cómo subo más el daño en área (AoE) para limpiar mapas?',
  '¿Qué cambio priorizo para más DPS contra jefes (single target)?',
  '¿Cómo mejoro la supervivencia y Chaos Resistance sin perder daño?',
  'Dame un plan de mejoras de bajo presupuesto (low budget).',
];

function renderInlineFormatted(text: string): ReactNode[] {
  const cleaned = text.replace(/<br\s*\/?>/gi, ' · ');
  const tokens = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-50">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-zinc-800 px-1 py-px font-mono text-[11px] text-poe-goldBright"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{tok}</span>;
  });
}

function FormattedAssistantMessage({ content }: { content: string }) {
  const lines = content.replace(/<br\s*\/?>/gi, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i].trim();
    if (!rawLine) {
      i += 1;
      continue;
    }

    // Markdown pipe table block
    if (rawLine.startsWith('|') && rawLine.includes('|')) {
      const tableRows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const row = lines[i].trim();
        if (!/^\|[\s:|-]+\|$/.test(row)) {
          tableRows.push(row);
        }
        i += 1;
      }
      if (tableRows.length > 0) {
        const splitCells = (row: string) =>
          row
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim());
        const headers = splitCells(tableRows[0]);
        const bodyRows = tableRows.slice(1).map(splitCells);
        blocks.push(
          <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded border border-poe-border">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-poe-bg text-zinc-300">
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="border-b border-poe-border px-2.5 py-1.5 font-semibold">
                      {renderInlineFormatted(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-poe-border/60">
                {bodyRows.map((cells, rIdx) => (
                  <tr key={rIdx}>
                    {cells.map((c, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 text-zinc-300">
                        {renderInlineFormatted(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Bullet list
    if (/^[-*•]\s+/.test(rawLine)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-4 text-zinc-200">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatted(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+[.)]\s+/.test(rawLine)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-4 text-zinc-200">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatted(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Heading
    if (/^#{1,4}\s+/.test(rawLine)) {
      blocks.push(
        <h5 key={`h-${i}`} className="mt-2 font-semibold text-poe-goldBright">
          {renderInlineFormatted(rawLine.replace(/^#{1,4}\s+/, ''))}
        </h5>
      );
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-zinc-200">
        {renderInlineFormatted(rawLine)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-1.5">{blocks}</div>;
}

export function AiChatPanel({
  build,
  activeWeaponSet,
  report,
  preferences,
  provider,
  model,
  hasActiveKey,
  onOpenSettings,
  onApplyToReport,
  onSwitchToReport,
}: AiChatPanelProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedSummary, setAppliedSummary] = useState<Record<string, string>>({});

  const handleApplyMessage = async (msgIndex: number, msg: AiChatMessage) => {
    if (!onApplyToReport || applyingId) return;
    setError(null);
    setApplyingId(msg.id);

    // Pair with the closest preceding user message for context
    let userQuestion = 'Optimización solicitada en chat IA';
    for (let j = msgIndex - 1; j >= 0; j -= 1) {
      if (messages[j].role === 'user') {
        userQuestion = messages[j].content;
        break;
      }
    }

    try {
      const summary = await onApplyToReport(userQuestion, msg.content);
      setAppliedSummary((prev) => ({ ...prev, [msg.id]: summary }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo aplicar el cambio al informe.'
      );
    } finally {
      setApplyingId(null);
    }
  };

  const handleSend = async (customText?: string) => {
    const content = (customText ?? input).trim();
    if (!content || sending) return;

    if (!hasActiveKey) {
      onOpenSettings();
      return;
    }

    setError(null);
    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const systemPrompt = buildAiChatSystemPrompt(
        build,
        activeWeaponSet,
        report,
        preferences
      );
      const res = await sendAiChatMessage({
        provider,
        model,
        systemPrompt,
        messages: nextHistory.slice(-10).map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });

      const assistantMsg: AiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al enviar el mensaje a la IA.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="flex h-[calc(100vh-13rem)] min-h-[460px] flex-col rounded-xl border border-poe-border bg-poe-panel p-4 sm:p-5">
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sky-300">
          <MessageSquare className="h-4 w-4" />
          <h4 className="text-sm font-semibold uppercase tracking-wider">
            Chat IA sobre tu build
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {provider === 'gemini' ? 'Google AI Studio' : 'Groq'} · {model}
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setAppliedSummary({});
                setError(null);
              }}
              className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-[10px] text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
            >
              <Trash2 className="h-3 w-3" />
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Quick prompt suggestions */}
      <div className="mb-3 flex shrink-0 flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending}
            onClick={() => void handleSend(prompt)}
            className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/20 disabled:opacity-40"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages — stretches to fill the full available app height */}
      <div className="mb-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto rounded-lg border border-poe-border bg-poe-bg p-3">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="max-w-md py-6 text-center text-xs text-zinc-500">
              Pregunta lo que quieras sobre tu build (priorizar AoE, bosses, supervivencia, presupuesto o crafteo) o usa uno de los atajos de arriba. Luego puedes pulsar <strong className="text-sky-300">Aplicar al informe</strong> en cualquier respuesta.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isApplied = Boolean(appliedSummary[msg.id]);
            const isApplying = applyingId === msg.id;

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'whitespace-pre-wrap border border-poe-gold/40 bg-poe-gold/15 text-zinc-100'
                      : 'border border-poe-border bg-poe-panel text-zinc-200'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <>
                      <FormattedAssistantMessage content={msg.content} />
                      {onApplyToReport && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-poe-border/60 pt-2">
                          {isApplied ? (
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-300">
                              <span className="inline-flex items-center gap-1 font-medium">
                                <Check className="h-3.5 w-3.5" />
                                Aplicado al informe ({appliedSummary[msg.id]})
                              </span>
                              {onSwitchToReport && (
                                <button
                                  type="button"
                                  onClick={onSwitchToReport}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                                >
                                  Ver informe
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isApplying || Boolean(applyingId)}
                              onClick={() => void handleApplyMessage(idx, msg)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/45 bg-poe-gold/15 px-2.5 py-1 text-[11px] font-semibold text-poe-goldBright transition hover:border-poe-gold hover:bg-poe-gold/25 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              {isApplying ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <PlusCircle className="h-3.5 w-3.5" />
                              )}
                              {isApplying ? 'Aplicando al informe...' : 'Aplicar al informe'}
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-sky-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Pensando...
          </div>
        )}
      </div>

      {error && (
        <div className="mb-3 shrink-0 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex shrink-0 items-end gap-2">
        <textarea
          id="optimizer-ai-chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder="Ej: Quiero priorizar daño en área para mapas Tier 15 y no morir por daño de Caos..."
          className="flex-1 rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
        />
        <button
          type="button"
          disabled={sending || !input.trim()}
          onClick={() => void handleSend()}
          className="inline-flex h-[54px] shrink-0 items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Send className="h-3.5 w-3.5" />
          Enviar
        </button>
      </div>
    </div>
  );
}
