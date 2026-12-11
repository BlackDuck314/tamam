import { describe, it, expect } from "vitest";
import { createDoc, insertBlock, updateBlock, removeBlock, citedFacts } from "../src/document.js";

describe("document editor model", () => {
  it("starts with one empty paragraph", () => {
    const d = createDoc("Course");
    expect(d.blocks).toHaveLength(1);
    expect(d.blocks[0]!.kind).toBe("p");
  });

  it("inserts a block after the given id", () => {
    const d = createDoc("Course");
    const first = d.blocks[0]!.id;
    const d2 = insertBlock(d, first, { id: "h1", kind: "h", text: "Intro" });
    expect(d2.blocks.map((b) => b.id)).toEqual([first, "h1"]);
  });

  it("updates and removes blocks immutably", () => {
    const d = createDoc("Course");
    const id = d.blocks[0]!.id;
    const d2 = updateBlock(d, id, { text: "hello" });
    expect(d2.blocks[0]!.text).toBe("hello");
    expect(d.blocks[0]!.text).toBe(""); // original unchanged
    expect(removeBlock(d2, id).blocks).toHaveLength(0);
  });

  it("citedFacts returns only grounded facts", () => {
    const d = createDoc("Course");
    const id = d.blocks[0]!.id;
    const d2 = updateBlock(d, id, { text: "AI is regulated", cite: "policy://security" });
    const facts = citedFacts(d2);
    expect(facts).toHaveLength(1);
    expect(facts[0]!.cite).toBe("policy://security");
  });
});
