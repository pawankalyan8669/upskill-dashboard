// The seed data is from early October 2026. To keep the demo meaningful, the API
// evaluates "now" at AS_OF (default 2026-10-06 12:00 IST). Set AS_OF=now for the real clock.
const DEMO_AS_OF = '2026-10-06T12:00:00+05:30';

export function now() {
  const v = process.env.AS_OF ?? DEMO_AS_OF;
  if (v === 'now') return new Date();
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid AS_OF: ${v}`);
  return d;
}

export const isDemoClock = () => (process.env.AS_OF ?? DEMO_AS_OF) !== 'now';
