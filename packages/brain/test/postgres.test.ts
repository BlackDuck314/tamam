import { describe, it, expect, vi } from "vitest";
import { PostgresBrainStore } from "../src/postgres.js";
import type { Node } from "../src/kernel.js";

function fakePool(rows: any[] = []) {
  return {
    query: vi.fn().mockResolvedValue({ rows }),
  } as any;
}

describe("PostgresBrainStore", () => {
  it("insertNode INSERTs a node and appends a spine row", async () => {
    const pool = fakePool([{ id: "n1", tenant_id: "t1", kind: "fact", title: "x", body: "", tier: 0, quarantine: false, probeable: false, pointers: [], created_by: "tam" }]);
    const s = new PostgresBrainStore({ pool, tenant: "t1" });
    const n = await s.insertNode({ tenantId: "t1", kind: "fact", title: "x", body: "", tier: 0, quarantine: false, probeable: false, pointers: [], createdBy: "tam" });
    expect(n.id).toBe("n1");
    // first query = insert node; second = append spine
    expect(pool.query).toHaveBeenCalledTimes(2);
    const spineCall = (pool.query.mock.calls[1] as any)[1];
    expect(spineCall).toEqual([expect.any(String), expect.any(String), "n1", "insert", "tam", expect.any(String)]);
  });

  it("getNode returns null when no row", async () => {
    const s = new PostgresBrainStore({ pool: fakePool([]), tenant: "t1" });
    expect(await s.getNode("missing")).toBeNull();
  });

  it("setTier updates and appends a promote spine row", async () => {
    const pool = fakePool();
    const s = new PostgresBrainStore({ pool, tenant: "t1" });
    await s.setTier("n1", 1, "dante");
    expect(pool.query).toHaveBeenCalledTimes(2);
    const spine = (pool.query.mock.calls[1] as any)[1];
    expect(spine[3]).toBe("promote");
    expect(spine[4]).toBe("dante");
  });
});
