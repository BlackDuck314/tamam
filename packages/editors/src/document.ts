/**
 * Document editor — the minimal native editing MODEL (S2-01). The view renders this; the model is
 * what must be correct and is pure/testable. Blocks are the unit; operations are immutable-ish
 * (return new docs). Grounded: every factual block may carry a citation pointer (brain-as-index).
 */

export type Block =
  | { id: string; kind: "p"; text: string; cite?: string }
  | { id: string; kind: "h"; text: string }
  | { id: string; kind: "ul"; items: { text: string; cite?: string }[] };

export interface Document {
  id: string;
  title: string;
  blocks: Block[];
}

let _seq = 0;
export const nextId = (p = "b") => `${p}_${(++_seq).toString(36)}`;

export function createDoc(title: string): Document {
  return { id: nextId("doc"), title, blocks: [{ id: nextId(), kind: "p", text: "" }] };
}

export function insertBlock(doc: Document, afterId: string, block: Block): Document {
  const i = doc.blocks.findIndex((b) => b.id === afterId);
  const blocks = [...doc.blocks];
  blocks.splice(i + 1, 0, block);
  return { ...doc, blocks };
}

export function updateBlock(doc: Document, id: string, patch: Partial<Block>): Document {
  return { ...doc, blocks: doc.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)) };
}

export function removeBlock(doc: Document, id: string): Document {
  return { ...doc, blocks: doc.blocks.filter((b) => b.id !== id) };
}

/** A block is "grounded" if it is a fact (p or ul-item) and carries a citation. */
export function citedFacts(doc: Document): Array<{ text: string; cite: string }> {
  const out: { text: string; cite: string }[] = [];
  for (const b of doc.blocks) {
    if (b.kind === "p" && b.cite) out.push({ text: b.text, cite: b.cite });
    if (b.kind === "ul") for (const it of b.items) if (it.cite) out.push({ text: it.text, cite: it.cite });
  }
  return out;
}
