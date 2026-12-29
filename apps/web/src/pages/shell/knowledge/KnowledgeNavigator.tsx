import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@rakazo/ui-web";
import { Plus, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Knowledge Navigator — the Tamam right drawer.
 *
 * Browses the brain's object library (the typed knowledge graph behind every Tam) and lets the
 * user build a "bundle" of context items to carry into the current chat. Backed by the brain MCP
 * server (brain_objects / brain_remember), reached directly over the public HTTPS endpoint.
 */

const BRAIN_URL = "https://brain.tamamagents.ai/mcp";

type BrainObject = {
  id: string;
  kind: string;
  title: string;
  body?: string;
  tier: number;
  trusted: boolean;
  updatedAt?: string;
};

async function brainCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(BRAIN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "tools/call",
      params: { name, arguments: args },
      id: 1,
    }),
  });
  if (!res.ok) throw new Error(`brain ${name} failed: HTTP ${res.status}`);
  const payload = await res.json();
  const text = (payload as { result?: { content?: { text?: string }[] } })?.result?.content?.[0]?.text;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function KnowledgeNavigator({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<BrainObject[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, BrainObject>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = (await brainCall("brain_objects", { query: q || undefined, limit: 50 })) as BrainObject[];
      setItems(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "brain unreachable");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSearch = useCallback(() => {
    void load(query.trim() || undefined);
  }, [load, query]);

  const toggle = useCallback((obj: BrainObject) => {
    setSelected((cur) => {
      const next = { ...cur };
      if (next[obj.id]) delete next[obj.id];
      else next[obj.id] = obj;
      return next;
    });
  }, []);

  const addNote = useCallback(async () => {
    const text = note.trim();
    if (!text) return;
    setNote("");
    try {
      const created = (await brainCall("brain_remember", {
        kind: "note",
        title: text.slice(0, 60),
        body: text,
      })) as { id?: string; tier?: number };
      if (created?.id) {
        // Show it immediately as a selected (just-proposed) item.
        setSelected((cur) => ({
          ...cur,
          [created.id!]: { id: created.id!, kind: "note", title: text.slice(0, 60), body: text, tier: 0, trusted: false },
        }));
      }
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "add note failed");
    }
  }, [note, load]);

  const selectedList = useMemo(() => Object.values(selected), [selected]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold">
          <Trans>Knowledge</Trans>
        </h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t`Close`}>
          <X className="size-4" />
        </Button>
      </div>

      {/* The bundle — selected context items carried into the chat. */}
      <div className="border-b px-4 py-2">
        <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
          <Trans>Bundle</Trans> ({selectedList.length})
        </div>
        {selectedList.length === 0 ? (
          <div className="text-xs text-muted-foreground">
            <Trans>Select objects to bring them into context.</Trans>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {selectedList.map((obj) => (
              <button
                key={obj.id}
                type="button"
                onClick={() => toggle(obj)}
                className="flex items-center gap-1 rounded-full border border-foreground/30 bg-muted px-2 py-0.5 text-xs"
                title={obj.body}
              >
                <span className="font-medium">{obj.title}</span>
                <X className="size-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Search */}
      <div className="flex gap-2 px-4 py-2">
        <div className="flex flex-1 items-center gap-2 rounded-lg border px-2.5">
          <Search className="size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSearch()}
            placeholder={t`Search context items…`}
            className="w-full bg-transparent py-1.5 text-sm outline-none"
          />
        </div>
        <Button size="sm" onClick={onSearch}>
          <Trans>Search</Trans>
        </Button>
      </div>

      {/* The object library */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
        {error ? <div className="text-sm text-destructive">{error}</div> : null}
        {loading ? (
          <div className="text-sm text-muted-foreground">
            <Trans>Loading…</Trans>
          </div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            <Trans>No objects yet — add a note below.</Trans>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {items.map((obj) => (
              <button
                key={obj.id}
                type="button"
                onClick={() => toggle(obj)}
                className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-sm ${
                  selected[obj.id] ? "border-foreground bg-muted" : "border-transparent hover:bg-muted/60"
                }`}
              >
                <span className="mt-0.5 text-xs uppercase tracking-wide text-muted-foreground">
                  {obj.kind}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{obj.title}</span>
                {obj.trusted ? (
                  <span className="mt-0.5 size-2 shrink-0 rounded-full bg-[--t-sealed]" title={t`trusted`} />
                ) : (
                  <span className="mt-0.5 size-2 shrink-0 rounded-full bg-border" title={t`proposed`} />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Admit an input: a note (files/links/audio are later sprints). */}
      <div className="border-t px-4 py-2">
        <div className="flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addNote()}
            placeholder={t`Add a note (paste text)…`}
            className="flex-1 rounded-lg border px-2.5 py-1.5 text-sm outline-none"
          />
          <Button size="sm" onClick={addNote} disabled={!note.trim()}>
            <Plus className="size-4" />
          </Button>
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          <Trans>Files, links, images and audio come next.</Trans>
        </div>
      </div>
    </div>
  );
}
