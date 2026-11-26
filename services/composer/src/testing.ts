/** TEST-ONLY doubles for the composer ports (fixture v1, fictitious people at example.test). Never imported by a prod entrypoint (dependency-cruiser `no-fakes-in-prod`). */
import type { Candidate, Draft, Drafter, DraftRequest, RecipientDirectory } from "./ports.js";

export interface FixturePeople { people: { id: string; name: string; email: string; title: string }[] }

/** FAKE brain picker over the fixture directory: prefix/substring match on name, title or id. */
export class FakeRecipientDirectory implements RecipientDirectory {
  private readonly all: Candidate[];
  constructor(f: FixturePeople) {
    this.all = f.people.map((p) => ({ id: p.id, name: p.name, title: p.title, email: p.email, internal: true }));
  }
  async search(q: string, limit = 8): Promise<Candidate[]> {
    const n = q.trim().toLowerCase();
    if (!n) return [];
    return this.all.filter((c) => c.name.toLowerCase().split(" ").some((w) => w.startsWith(n)) || c.name.toLowerCase().startsWith(n) || c.title.toLowerCase().includes(n)).slice(0, limit);
  }
  async get(id: string): Promise<Candidate | null> {
    return this.all.find((c) => c.id === id) ?? null;
  }
}

/** STUB drafter: deterministic text, no model call. The real drafter is the Composer worker (model gateway). */
export class StubDrafter implements Drafter {
  async draft(r: DraftRequest): Promise<Draft> {
    const first = r.to[0]?.name.split(" ")[0] ?? "there";
    const me = r.ownerName.split(" ")[0] ?? r.ownerName;
    return {
      by: "tam-stub",
      subject: `${r.topic}: approach for your review`,
      body: `Hi ${first},\n\nAttached is a short outline for the ${r.topic.charAt(0).toLowerCase()}${r.topic.slice(1)}. I've booked 30 minutes so we can agree the approach. `
        + `Main question: is a ~45-minute self-paced course right?\n\nThanks,\n${me}`,
    };
  }
}

/**
 * TEST-ONLY scripted reply for the model gateway's fake provider (`@tamam/model-gateway/testing`): reads the drafter's
 * prompt (Sender / To / Topic lines) and answers with the StubDrafter text as `{ subject, body }` JSON. This keeps E2E
 * screenshots stable while the real path (gateway → provider) is exercised end to end.
 */
export function scriptedDraftReply(seen: { body: Record<string, unknown> }): string {
  const msgs = (seen.body["messages"] ?? []) as { role: string; content: string }[];
  const user = msgs.filter((m) => m.role === "user").at(-1)?.content ?? "";
  const line = (k: string) => new RegExp(`^${k}: (.*)$`, "m").exec(user)?.[1] ?? "";
  const ownerName = line("Sender");
  const firstTo = line("To").split(";")[0]?.replace(/\s*\(.*\)\s*$/, "").trim() ?? "";
  const topic = line("Topic") || "New-joiner AI course";
  const first = firstTo.split(" ")[0] || "there";
  const me = ownerName.split(" ")[0] ?? ownerName;
  return JSON.stringify({
    subject: `${topic}: approach for your review`,
    body: `Hi ${first},\n\nAttached is a short outline for the ${topic.charAt(0).toLowerCase()}${topic.slice(1)}. I've booked 30 minutes so we can agree the approach. `
      + `Main question: is a ~45-minute self-paced course right?\n\nThanks,\n${me}`,
  });
}
