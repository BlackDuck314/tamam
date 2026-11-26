import { describe, expect, it } from "vitest";
import { findSlots, slotLabel } from "../src/slots.js";

const q = { people: ["per_noor", "per_karim"], from: new Date("2026-12-01T05:40:00.000Z"), until: new Date("2026-12-03T00:00:00.000Z"), durationMin: 30, workingHours: [9, 17] as [number, number], utcOffsetMin: 240 };

describe("free/busy slot finder (FR-EM-3)", () => {
  it("returns 3 conflict-free, spread slots inside working hours (Asia/Dubai)", () => {
    const busy = [
      { personId: "per_karim", start: new Date("2026-12-01T06:00:00.000Z"), end: new Date("2026-12-01T07:00:00.000Z") }, // 10:00–11:00 local
      { personId: "per_noor", start: new Date("2026-12-01T08:00:00.000Z"), end: new Date("2026-12-01T09:30:00.000Z") },  // 12:00–13:30 local
      { personId: "per_mira", start: new Date("2026-12-01T09:30:00.000Z"), end: new Date("2026-12-01T13:00:00.000Z") },  // not invited: ignored
    ];
    const s = findSlots(busy, q);
    expect(s.map((x) => x.label)).toEqual(["Tue 1 Dec 11:00", "Tue 1 Dec 13:30", "Tue 1 Dec 15:30"]);
    for (const slot of s) {
      for (const b of busy.filter((x) => q.people.includes(x.personId))) expect(slot.start < b.end && slot.end > b.start).toBe(false);
    }
  });
  it("uses the last slot of Friday, then skips the weekend", () => {
    const fri = { ...q, from: new Date("2026-12-04T12:10:00.000Z"), until: new Date("2026-12-08T00:00:00.000Z") }; // Fri 16:10 local
    expect(findSlots([], fri).map((x) => x.label)).toEqual(["Fri 4 Dec 16:30", "Mon 7 Dec 09:00", "Mon 7 Dec 11:00"]);
    expect(slotLabel(new Date("2026-12-01T06:00:00.000Z"), 240)).toBe("Tue 1 Dec 10:00");
  });
  it("returns fewer than 3 when the window is full (never a conflicting one)", () => {
    const allDay = [{ personId: "per_karim", start: new Date("2026-12-01T00:00:00.000Z"), end: new Date("2026-12-03T00:00:00.000Z") }];
    expect(findSlots(allDay, q)).toEqual([]);
  });
});
