import { Bookmark, Check, Copy, Hammer, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { WishlistItem } from '@/store/useMarketStore';

type SheetTab = 'regex' | 'wishlist' | 'notes';

interface SavedRegexPayload {
  waystoneRegex?: string;
  gearRegex?: string;
  updatedAt?: string;
}

const REGEX_STORAGE_KEY = 'poe2.savedRegex.v1';
const WISHLIST_STORAGE_KEY = 'poe2.market.wishlist.v1';
const NOTES_STORAGE_KEY = 'poe2.cheatsheet.notes.v1';

export function CheatsheetOverlayWindow() {
  const [tab, setTab] = useState<SheetTab>('regex');
  const [regexData, setRegexData] = useState<SavedRegexPayload>({});
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [notes, setNotes] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const reloadLocal = () => {
    try {
      const r = window.localStorage.getItem(REGEX_STORAGE_KEY);
      if (r) setRegexData(JSON.parse(r) as SavedRegexPayload);
    } catch {
      // ignore
    }
    try {
      const w = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (w) {
        const parsed = JSON.parse(w) as WishlistItem[];
        if (Array.isArray(parsed)) setWishlist(parsed);
      }
    } catch {
      // ignore
    }
    try {
      const n = window.localStorage.getItem(NOTES_STORAGE_KEY);
      if (n !== null) setNotes(n);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    reloadLocal();
    const onStorage = () => reloadLocal();
    window.addEventListener('storage', onStorage);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.poe2Api?.cheatsheet?.hide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const copyText = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden rounded-xl border border-poe-gold/50 bg-[#0c0d10]/95 text-zinc-100 shadow-2xl backdrop-blur-md">
      {/* Draggable header */}
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="flex shrink-0 items-center justify-between border-b border-poe-border bg-poe-panel/90 px-3 py-2"
      >
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-poe-goldBright" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-poe-goldBright">
            Cheat-Sheet (F6)
          </span>
        </div>
        <button
          type="button"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          onClick={() => void window.poe2Api?.cheatsheet?.hide()}
          className="rounded p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Ocultar (F6 / Esc)"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex shrink-0 gap-1 border-b border-poe-border/70 bg-poe-bg/80 p-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => { reloadLocal(); setTab('regex'); }}
          className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 font-medium transition ${
            tab === 'regex' ? 'bg-poe-gold/20 text-poe-goldBright' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Search className="h-3 w-3" />
          Regex
        </button>
        <button
          type="button"
          onClick={() => { reloadLocal(); setTab('wishlist'); }}
          className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 font-medium transition ${
            tab === 'wishlist' ? 'bg-poe-gold/20 text-poe-goldBright' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Bookmark className="h-3 w-3" />
          Wishlist ({wishlist.length})
        </button>
        <button
          type="button"
          onClick={() => { reloadLocal(); setTab('notes'); }}
          className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 font-medium transition ${
            tab === 'notes' ? 'bg-poe-gold/20 text-poe-goldBright' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Hammer className="h-3 w-3" />
          Notas
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
        {tab === 'regex' && (
          <>
            <div className="rounded-lg border border-poe-border bg-poe-panel/80 p-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Waystones (Mapas)
                </span>
                <button
                  type="button"
                  disabled={!regexData.waystoneRegex}
                  onClick={() => void copyText('ws', regexData.waystoneRegex ?? '')}
                  className="inline-flex items-center gap-1 rounded border border-poe-gold/45 bg-poe-gold/15 px-2 py-0.5 text-[10px] font-semibold text-poe-goldBright disabled:opacity-40"
                >
                  {copiedId === 'ws' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedId === 'ws' ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <code className="block break-all rounded bg-poe-bg px-2 py-1.5 font-mono text-[10px] text-zinc-200">
                {regexData.waystoneRegex || 'Genera un regex en Herramientas → Generador de Regex.'}
              </code>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-panel/80 p-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                  Equipo / Vendors
                </span>
                <button
                  type="button"
                  disabled={!regexData.gearRegex}
                  onClick={() => void copyText('gear', regexData.gearRegex ?? '')}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 disabled:opacity-40"
                >
                  {copiedId === 'gear' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedId === 'gear' ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <code className="block break-all rounded bg-poe-bg px-2 py-1.5 font-mono text-[10px] text-zinc-200">
                {regexData.gearRegex || 'Genera un regex de equipo en Herramientas.'}
              </code>
            </div>
          </>
        )}

        {tab === 'wishlist' && (
          wishlist.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-zinc-500">
              No tienes objetos en tu Wishlist todavía.
            </p>
          ) : (
            wishlist.map((item) => (
              <div key={item.id} className="rounded-lg border border-poe-border bg-poe-panel/80 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-poe-goldBright">{item.itemName}</span>
                  <span className="font-mono text-[10px] text-zinc-400">iLvl {item.ilvl}</span>
                </div>
                <div className="text-[10px] text-zinc-400">{item.baseType} · {item.slot}</div>
                {item.targetModTexts.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-[10px] text-zinc-300">
                    {item.targetModTexts.slice(0, 4).map((m, i) => (
                      <li key={i}>• {m}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )
        )}

        {tab === 'notes' && (
          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Apuntes rápidos (nodos, crafteo, farm)
            </label>
            <textarea
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                try {
                  window.localStorage.setItem(NOTES_STORAGE_KEY, e.target.value);
                } catch {
                  // ignore
                }
              }}
              rows={12}
              placeholder="Ej: Buscar Amethyst Ring iLvl 81+, evitar Elemental Weakness, subir Cast on Critical..."
              className="w-full rounded-lg border border-poe-border bg-poe-panel/80 p-2.5 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-poe-gold focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
}
