import {
  ArrowRight,
  Check,
  Loader2,
  MessageSquare,
  Mic,
  PlusCircle,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { sendAiChatWithTools, transcribeAudioForChat } from '@/core/ai/aiService';
import { sanitizeInvalidPoE2GemMentions } from '@/core/ai/aiValidator';
import { buildAiChatSystemPrompt } from '@/core/ai/buildDossier';
import type { PassiveTreeData } from '@/core/passive-tree/treeData';
import type { PassiveTreeAnalysis } from '@/types/analysis';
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
  treeData?: PassiveTreeData | null;
  passiveAnalysis?: PassiveTreeAnalysis | null;
}

const CHAT_STORAGE_PREFIX = 'poe2-ai-chat:';
const MAX_PERSISTED_MESSAGES = 60;

interface StoredChatState {
  messages: AiChatMessage[];
  appliedSummary: Record<string, string>;
}

function getChatStorageKey(
  buildId: string,
  weaponSet: ActiveWeaponSet,
  reportId?: string | null
): string | null {
  if (!reportId) return null;
  return `${CHAT_STORAGE_PREFIX}${buildId}:set-${weaponSet}:report-${reportId}`;
}

function loadChatState(storageKey: string | null): StoredChatState {
  if (!storageKey) return { messages: [], appliedSummary: {} };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { messages: [], appliedSummary: {} };
    const parsed = JSON.parse(raw) as Partial<StoredChatState>;
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages.filter(
          (m): m is AiChatMessage =>
            Boolean(m) &&
            typeof m.id === 'string' &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string'
        )
      : [];
    const appliedSummary =
      parsed.appliedSummary && typeof parsed.appliedSummary === 'object'
        ? (parsed.appliedSummary as Record<string, string>)
        : {};
    return { messages, appliedSummary };
  } catch {
    return { messages: [], appliedSummary: {} };
  }
}

function saveChatState(storageKey: string | null, state: StoredChatState): void {
  if (!storageKey) return;
  try {
    if (state.messages.length === 0) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        messages: state.messages.slice(-MAX_PERSISTED_MESSAGES),
        appliedSummary: state.appliedSummary,
      })
    );
  } catch {
    // ignore storage quota errors
  }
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
  treeData,
  passiveAnalysis,
}: AiChatPanelProps) {
  const storageKey = getChatStorageKey(build.id, activeWeaponSet, report?.id);
  const ephemeralKey = `ephemeral:${build.id}:set-${activeWeaponSet}`;
  const activeKey = storageKey ?? ephemeralKey;

  const [chatState, setChatState] = useState<
    StoredChatState & { key: string; buildSet: string; hadReport: boolean }
  >(() => ({
    key: activeKey,
    buildSet: `${build.id}:set-${activeWeaponSet}`,
    hadReport: Boolean(storageKey),
    ...loadChatState(storageKey),
  }));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const currentBuildSet = `${build.id}:set-${activeWeaponSet}`;
  const isMigratingFromNoReport =
    chatState.buildSet === currentBuildSet &&
    !chatState.hadReport &&
    Boolean(storageKey) &&
    chatState.messages.length > 0;

  const resolvedState: StoredChatState =
    chatState.key === activeKey || isMigratingFromNoReport
      ? { messages: chatState.messages, appliedSummary: chatState.appliedSummary }
      : loadChatState(storageKey);

  const messages = resolvedState.messages;
  const appliedSummary = resolvedState.appliedSummary;

  const setMessages = (
    updater: AiChatMessage[] | ((prev: AiChatMessage[]) => AiChatMessage[])
  ) => {
    setChatState((prev) => {
      const canReuse =
        prev.key === activeKey ||
        (prev.buildSet === currentBuildSet &&
          !prev.hadReport &&
          Boolean(storageKey) &&
          prev.messages.length > 0);
      const base = canReuse
        ? { messages: prev.messages, appliedSummary: prev.appliedSummary }
        : loadChatState(storageKey);
      const nextMessages = typeof updater === 'function' ? updater(base.messages) : updater;
      return {
        key: activeKey,
        buildSet: currentBuildSet,
        hadReport: Boolean(storageKey),
        messages: nextMessages,
        appliedSummary: base.appliedSummary,
      };
    });
  };

  const setAppliedSummary = (
    updater:
      | Record<string, string>
      | ((prev: Record<string, string>) => Record<string, string>)
  ) => {
    setChatState((prev) => {
      const canReuse =
        prev.key === activeKey ||
        (prev.buildSet === currentBuildSet &&
          !prev.hadReport &&
          Boolean(storageKey) &&
          prev.messages.length > 0);
      const base = canReuse
        ? { messages: prev.messages, appliedSummary: prev.appliedSummary }
        : loadChatState(storageKey);
      const nextSummary =
        typeof updater === 'function' ? updater(base.appliedSummary) : updater;
      return {
        key: activeKey,
        buildSet: currentBuildSet,
        hadReport: Boolean(storageKey),
        messages: base.messages,
        appliedSummary: nextSummary,
      };
    });
  };

  // Re-hydrate when switching build, weapon set, or active report.
  // If a chat started without a report and "Aplicar al informe" just created one,
  // carry those in-memory messages over to the new report's history seamlessly.
  useEffect(() => {
    setChatState((prev) => {
      if (prev.key === activeKey) return prev;
      const migrating =
        prev.buildSet === currentBuildSet &&
        !prev.hadReport &&
        Boolean(storageKey) &&
        prev.messages.length > 0;
      if (migrating) {
        return {
          key: activeKey,
          buildSet: currentBuildSet,
          hadReport: true,
          messages: prev.messages,
          appliedSummary: prev.appliedSummary,
        };
      }
      return {
        key: activeKey,
        buildSet: currentBuildSet,
        hadReport: Boolean(storageKey),
        ...loadChatState(storageKey),
      };
    });
    setError(null);
  }, [activeKey, currentBuildSet, storageKey]);

  // Persist conversation ONLY when tied to an active report
  useEffect(() => {
    if (!storageKey || chatState.key !== activeKey) return;
    saveChatState(storageKey, {
      messages: chatState.messages,
      appliedSummary: chatState.appliedSummary,
    });
  }, [activeKey, chatState, storageKey]);

  // Voice dictation state (MediaRecorder + Groq Whisper in Electron; Web Speech API fallback in browser)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const liveTranscribeTimerRef = useRef<number | null>(null);
  const liveInFlightRef = useRef(false);
  const liveReqIdRef = useRef(0);
  const isStoppingVoiceRef = useRef(false);
  const [livePreviewText, setLivePreviewText] = useState('');
  const speechRecRef = useRef<{
    stop: () => void;
    abort: () => void;
    onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
    onerror: ((ev: { error: string }) => void) | null;
    onend: (() => void) | null;
  } | null>(null);
  const speechBaseInputRef = useRef('');

  const stopMediaResources = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (liveTranscribeTimerRef.current !== null) {
      window.clearInterval(liveTranscribeTimerRef.current);
      liveTranscribeTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    liveInFlightRef.current = false;
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.abort();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMediaResources();
    };
  }, []);

  const cancelVoiceInput = () => {
    isStoppingVoiceRef.current = true;
    liveReqIdRef.current += 1;
    speechBaseInputRef.current = '';

    if (speechRecRef.current) {
      const rec = speechRecRef.current;
      speechRecRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }

    const recorder = mediaRecorderRef.current;
    audioChunksRef.current = [];
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    stopMediaResources();
    setLivePreviewText('');
    setIsRecording(false);
    setIsTranscribing(false);
  };

  const stopVoiceInput = () => {
    isStoppingVoiceRef.current = true;
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      setIsRecording(false);
      setLivePreviewText('');
      return;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopMediaResources();
      setIsRecording(false);
      setLivePreviewText('');
    }
  };

  const startVoiceInput = async () => {
    if (isRecording) {
      stopVoiceInput();
      return;
    }
    if (isTranscribing || sending) return;
    setError(null);

    const isElectron = Boolean(window.poe2Api?.ai?.transcribeAudio);
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };

    // In regular browsers (Chrome/Edge), Web Speech API gives instant live dictation with 0 API calls
    const SpeechRecCtor = !isElectron
      ? win.SpeechRecognition ?? win.webkitSpeechRecognition
      : undefined;

    if (SpeechRecCtor) {
      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'es-ES';
        rec.interimResults = true;
        rec.continuous = true;
        speechBaseInputRef.current = input.trimEnd();
        speechRecRef.current = rec;
        isStoppingVoiceRef.current = false;
        setLivePreviewText('');
        setIsRecording(true);

        rec.onresult = (event) => {
          if (isStoppingVoiceRef.current) return;
          let spoken = '';
          for (let i = 0; i < event.results.length; i += 1) {
            spoken += `${event.results[i][0]?.transcript ?? ''} `;
          }
          const cleanSpoken = spoken.trim();
          const base = speechBaseInputRef.current;
          setLivePreviewText(cleanSpoken);
          setInput(base ? `${base} ${cleanSpoken}` : cleanSpoken);
        };
        rec.onerror = (ev) => {
          if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
            setError(
              ev.error === 'not-allowed'
                ? 'Permiso de micrófono denegado en el navegador.'
                : `Error de dictado por voz: ${ev.error}`
            );
          }
        };
        rec.onend = () => {
          speechRecRef.current = null;
          setIsRecording(false);
          setLivePreviewText('');
        };
        rec.start();
        return;
      } catch {
        speechRecRef.current = null;
        setIsRecording(false);
        // Fall through to MediaRecorder + Groq Whisper
      }
    }

    // In Electron (and browsers without SpeechRecognition), record audio and transcribe via Groq Whisper
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Tu sistema no expone acceso al micrófono para grabar audio.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      speechBaseInputRef.current = input.trimEnd();
      isStoppingVoiceRef.current = false;
      liveInFlightRef.current = false;
      setLivePreviewText('');
      setRecordSeconds(0);
      setIsRecording(true);

      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= 60 && mediaRecorderRef.current?.state !== 'inactive') {
            mediaRecorderRef.current?.stop();
          }
          return next;
        });
      }, 1000);

      // Periodically send the accumulated WebM stream (from chunk 0 so the header stays valid)
      // to Groq Whisper so the user sees live text appear before stopping or sending.
      liveTranscribeTimerRef.current = window.setInterval(() => {
        if (
          isStoppingVoiceRef.current ||
          liveInFlightRef.current ||
          audioChunksRef.current.length === 0
        ) {
          return;
        }
        const mimeType = recorder.mimeType || 'audio/webm';
        const snapshotBlob = new Blob(audioChunksRef.current, { type: mimeType });
        if (snapshotBlob.size < 1600) return;

        const reqId = liveReqIdRef.current + 1;
        liveReqIdRef.current = reqId;
        liveInFlightRef.current = true;

        void transcribeAudioForChat(snapshotBlob, 'es')
          .then((res) => {
            if (isStoppingVoiceRef.current || reqId !== liveReqIdRef.current) return;
            const cleaned = res.text.trim();
            if (!cleaned) return;
            setLivePreviewText(cleaned);
            const base = speechBaseInputRef.current;
            setInput(base ? `${base} ${cleaned}` : cleaned);
          })
          .catch(() => {
            // Silently ignore transient partial-chunk errors while still recording
          })
          .finally(() => {
            if (reqId === liveReqIdRef.current) {
              liveInFlightRef.current = false;
            }
          });
      }, 2500);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        isStoppingVoiceRef.current = true;
        const finalReqId = liveReqIdRef.current + 1;
        liveReqIdRef.current = finalReqId;

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        stopMediaResources();
        setIsRecording(false);
        setLivePreviewText('');

        if (blob.size < 400) {
          return;
        }

        setIsTranscribing(true);
        void transcribeAudioForChat(blob, 'es')
          .then((res) => {
            if (finalReqId !== liveReqIdRef.current) return;
            const cleaned = res.text.trim();
            if (!cleaned) return;
            const base = speechBaseInputRef.current;
            setInput(base ? `${base} ${cleaned}` : cleaned);
          })
          .catch((err) => {
            if (finalReqId !== liveReqIdRef.current) return;
            setError(
              err instanceof Error ? err.message : 'No se pudo transcribir el audio.'
            );
          })
          .finally(() => {
            if (finalReqId === liveReqIdRef.current) {
              setIsTranscribing(false);
            }
          });
      };

      recorder.start(1000);
    } catch (err) {
      stopMediaResources();
      setIsRecording(false);
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Permiso de micrófono denegado. Actívalo en Windows / tu navegador.'
          : 'No se pudo acceder al micrófono.'
      );
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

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

    // Stop listening & discard any pending partial/final transcription so the sent message
    // does not get re-inserted into the input box after clearing.
    if (isRecording || isTranscribing || mediaRecorderRef.current || speechRecRef.current) {
      cancelVoiceInput();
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
    setLivePreviewText('');
    setSending(true);

    try {
      const systemPrompt = buildAiChatSystemPrompt(
        build,
        activeWeaponSet,
        report,
        preferences,
        treeData,
        passiveAnalysis
      );
      const res = await sendAiChatWithTools(
        {
          provider,
          model,
          systemPrompt,
          messages: nextHistory.slice(-10).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        },
        { build, weaponSet: activeWeaponSet, treeData },
        { onToolCall: (toolName) => setActiveToolName(toolName) }
      );

      const cleaned = sanitizeInvalidPoE2GemMentions(res.reply);
      const correctionNote =
        cleaned.replacements.length > 0
          ? `\n\n**Nota del validador local:** corregido ${cleaned.replacements
              .map((r) => `«${r.from}» → «${r.to}»`)
              .join(', ')} (esa gema no existe en PoE2; alternativas reales: ${cleaned.replacements
              .map((r) => r.hint)
              .join(' / ')}).`
          : '';

      const assistantMsg: AiChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `${cleaned.text}${correctionNote}`,
        createdAt: new Date().toISOString(),
        ...(res.toolsUsed.length > 0 ? { toolsUsed: res.toolsUsed } : {}),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al enviar el mensaje a la IA.'
      );
    } finally {
      setSending(false);
      setActiveToolName(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const canClearChat =
    messages.length > 0 || Boolean(input.trim()) || Boolean(error) || isRecording;

  const handleClearChat = () => {
    cancelVoiceInput();
    setMessages([]);
    setAppliedSummary({});
    setInput('');
    setLivePreviewText('');
    setError(null);
    saveChatState(storageKey, { messages: [], appliedSummary: {} });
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
          <button
            type="button"
            disabled={!canClearChat || sending}
            onClick={handleClearChat}
            title="Limpiar la conversación, el borrador y el historial guardado de esta build y set"
            className="inline-flex items-center gap-1.5 rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-200 transition hover:border-red-400/70 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpiar chat
          </button>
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
                      {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-px font-mono text-emerald-300">
                            PoB2/GGG verificado: {msg.toolsUsed.join(' · ')}
                          </span>
                        </div>
                      )}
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

        {isRecording && (
          <div className="flex justify-end">
            <div className="max-w-[92%] rounded-lg border border-dashed border-red-400/50 bg-red-950/20 px-3.5 py-2 text-xs leading-relaxed text-zinc-200">
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-red-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                Escuchando en vivo ({formatDuration(recordSeconds)})
              </div>
              <div className="whitespace-pre-wrap text-zinc-200">
                {livePreviewText || 'Habla ahora… el texto aparecerá aquí antes de enviar.'}
              </div>
            </div>
          </div>
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-sky-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {activeToolName
              ? `Consultando datos reales PoB2 (${activeToolName})...`
              : 'Pensando...'}
          </div>
        )}
      </div>

      {error && (
        <div className="mb-3 shrink-0 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex shrink-0 items-end gap-2">
        <div className="relative flex-1">
          <textarea
            id="optimizer-ai-chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={2}
            placeholder={
              isRecording
                ? 'Escuchando en vivo... el texto aparece arriba y aquí para que lo revises antes de enviar.'
                : isTranscribing
                  ? 'Refinando transcripción final...'
                  : 'Ej: Quiero priorizar daño en área para mapas Tier 15 y no morir por daño de Caos...'
            }
            className={`w-full rounded-lg border bg-poe-bg px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none ${
              isRecording
                ? 'border-red-500/70 ring-1 ring-red-500/40'
                : 'border-poe-border focus:border-sky-400'
            }`}
          />
          {isRecording && (
            <span className="pointer-events-none absolute right-2.5 top-2 inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-950/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
              {formatDuration(recordSeconds)}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={sending || isTranscribing}
          onClick={() => void startVoiceInput()}
          title={
            isRecording
              ? 'Detener grabación y transcribir'
              : 'Dictar mensaje con micrófono'
          }
          aria-label={isRecording ? 'Detener dictado por voz' : 'Iniciar dictado por voz'}
          className={`inline-flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-45 ${
            isRecording
              ? 'border-red-400 bg-red-500/25 text-red-200 hover:bg-red-500/35'
              : 'border-poe-border bg-poe-bg text-zinc-300 hover:border-sky-400 hover:text-sky-200'
          }`}
        >
          {isTranscribing ? (
            <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
          ) : isRecording ? (
            <Square className="h-4 w-4 fill-current" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          disabled={sending || isTranscribing || !input.trim()}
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
