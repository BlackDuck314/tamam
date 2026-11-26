/**
 * Free/busy slot finder (S1-12, FR-EM-3). Pure: busy intervals in, the first `count` conflict-free slots out.
 * Working hours are in the tenant's zone, given as a fixed UTC offset (Asia/Dubai = +4, no DST; A-7 default).
 */
export interface Busy { personId: string; start: Date; end: Date }
export interface SlotQuery {
  people: string[];
  from: Date;
  until: Date;
  durationMin: number;
  /** Working day in local hours, e.g. [9, 17]. */
  workingHours: [number, number];
  utcOffsetMin: number;
  stepMin?: number;
  /** Minimum gap between suggested slot starts, so the 3 options are real alternatives. */
  spreadMin?: number;
  count?: number;
}
export interface Slot { start: Date; end: Date; label: string }

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n: number) => String(n).padStart(2, "0");

export function slotLabel(d: Date, utcOffsetMin: number): string {
  const l = new Date(d.getTime() + utcOffsetMin * 60_000);
  return `${DOW[l.getUTCDay()]} ${l.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][l.getUTCMonth()]} ${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}`;
}

export function findSlots(busy: Busy[], q: SlotQuery): Slot[] {
  const step = (q.stepMin ?? 30) * 60_000;
  const dur = q.durationMin * 60_000;
  const spread = (q.spreadMin ?? 120) * 60_000;
  const want = q.count ?? 3;
  const mine = busy.filter((b) => q.people.includes(b.personId));
  const out: Slot[] = [];
  let t = Math.ceil(q.from.getTime() / step) * step;
  while (t + dur <= q.until.getTime() && out.length < want) {
    const local = new Date(t + q.utcOffsetMin * 60_000);
    const startH = local.getUTCHours() + local.getUTCMinutes() / 60;
    const endH = startH + q.durationMin / 60;
    const workDay = local.getUTCDay() !== 0 && local.getUTCDay() !== 6; // UAE working week Mon–Fri
    const free = !mine.some((b) => b.start.getTime() < t + dur && b.end.getTime() > t);
    const spaced = out.every((s) => Math.abs(s.start.getTime() - t) >= spread);
    if (workDay && startH >= q.workingHours[0] && endH <= q.workingHours[1] && free && spaced) {
      out.push({ start: new Date(t), end: new Date(t + dur), label: slotLabel(new Date(t), q.utcOffsetMin) });
    }
    t += step;
  }
  return out;
}
