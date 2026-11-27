import type { Note, Person, PersonId, Room } from "@tamam/totul-port";

export interface SimSeed {
  people: Person[];
  inbox: { to: string; from: string; subject: string; body: string; receivedAt: Date }[];
  rooms: Room[];
  busy: { personId: PersonId; start: Date; end: Date }[];
  slots: string[];
  notes?: Note[];
  /** Files readable through the READ port (research desk E7-S4: "add a file from Totul Files"). Fictitious text only. */
  files?: { path: string; text: string; modifiedAt: Date }[];
}

/** Shape of fixtures/sandbox/v1/sandbox.yaml that the Sim needs (parsed by @tamam/db readFixture). */
export interface FixtureLike {
  people: { id: string; name: string; email: string; title: string; manager: string | null; groups: string[]; start_date: string }[];
  rooms: { id: string; name: string; capacity: number }[];
  vps_slots: string[];
  inbox: { to: string; from: string; received_at: string; subject: string; body: string }[];
  busy: { person: string; start: string; end: string }[];
}

export function seedFromFixture(f: FixtureLike): SimSeed {
  return {
    people: f.people.map((p): Person => ({
      id: p.id, displayName: p.name, email: p.email, title: p.title, startDate: p.start_date, groups: p.groups,
      ...(p.manager ? { managerId: p.manager } : {}),
    })),
    rooms: f.rooms,
    slots: f.vps_slots,
    inbox: f.inbox.map((m) => ({ to: m.to, from: m.from, subject: m.subject, body: m.body, receivedAt: new Date(m.received_at) })),
    busy: f.busy.map((b) => ({ personId: b.person, start: new Date(b.start), end: new Date(b.end) })),
  };
}
