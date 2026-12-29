/**
 * Tamam mascots — the Islamic-geometric Tam family: Khatam (8-point star), Thinker (octagon),
 * Girih (pebble), Rosette (rosette). Geometry traced from the owner's
 * `brand/avatars/tams_avatars.svg`.
 *
 * A 560-unit viewBox (-280..280) keeps the soft glow inside the square.
 * States: idle (default) and done ("Tamam!" — gold body + dark check); when `animate` is on the
 * closed-eye arcs (their blink frame) toggle in, the pupils drift, and the glow breathes.
 */
/** FNV-1a, the same hash `shippedHash` uses — kept local so this module has no dependencies. */
function shippedHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

export const MASCOT_KEYS = ["khatam", "thinker", "girih", "rosette"] as const;
export type MascotKey = (typeof MASCOT_KEYS)[number];

/** How the mascot is drawn: the full design, mood variations of it. */
export type MascotVariant = "full" | "matte" | "minimal" | "line";

/** Which mascot a bot draws: a stable pick from its identity. */
export function mascotKeyFor(identity: string): MascotKey {
  return MASCOT_KEYS[shippedHash(identity) % MASCOT_KEYS.length]!;
}

interface MascotArt {
  fill: string;
  glow: string;
  shape: string;
  inner: string;
  /** Inner geometry in the "Tamam!" done palette. */
  innerDone: string;
  /** The floating sparkle ornament (Girih only). */
  sparkle?: string;
}

/** The Girih sparkle — a small floating diamond at its top right. */
const GIRIH_SPARKLE =
  '<path d="M 130,-165 L 146,-135 L 176,-130 L 146,-125 L 130,-95 L 114,-125 L 84,-130 L 114,-135 Z" fill="#F4D068" stroke="#DDA83A" stroke-width="4" stroke-linejoin="round"/>';

const ART: Record<MascotKey, MascotArt> = {
  khatam: {
    fill: "#1FA391",
    glow: "#1FA391",
    shape:
      "M 0,-175 L 48,-118 L 123,-123 L 118,-48 L 175,0 L 118,48 L 123,123 L 48,118 L 0,175 L -48,118 L -123,123 L -118,48 L -175,0 L -118,-48 L -123,-123 L -48,-118 Z",
    inner:
      `<path d="M 0,-125 L 34,-84 L 88,-88 L 84,-34 L 125,0 L 84,34 L 88,88 L 34,84 L 0,125 L -34,84 L -88,88 L -84,34 L -125,0 L -84,-34 L -88,-88 L -34,-84 Z" fill="none" stroke="#2EC0AB" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="75" fill="none" stroke="#2EC0AB" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/><line x1="0" y1="-125" x2="0" y2="-75" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="0" y1="125" x2="0" y2="75" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="-125" y1="0" x2="-75" y2="0" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="125" y1="0" x2="75" y2="0" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="-88" y1="-88" x2="-53" y2="-53" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="88" y1="88" x2="53" y2="53" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="88" y1="-88" x2="53" y2="-53" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><line x1="-88" y1="88" x2="-53" y2="53" stroke="#2EC0AB" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/>`,
    innerDone:
      `<path d="M 0,-125 L 34,-84 L 88,-88 L 84,-34 L 125,0 L 84,34 L 88,88 L 34,84 L 0,125 L -34,84 L -88,88 L -84,34 L -125,0 L -84,-34 L -88,-88 L -34,-84 Z" fill="none" stroke="#E6BA4A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="75" fill="none" stroke="#E6BA4A" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
  },
  thinker: {
    fill: "#29B6C8",
    glow: "#29B6C8",
    shape:
      "M -67,-162 L 67,-162 L 162,-67 L 162,67 L 67,162 L -67,162 L -162,67 L -162,-67 Z",
    inner:
      `<path d="M -54,-130 L 54,-130 L 130,-54 L 130,54 L 54,130 L -54,130 L -130,54 L -130,-54 Z" fill="none" stroke="#53D3E4" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><path d="M 0,-130 L 130,0 L 0,130 L -130,0 Z" fill="none" stroke="#53D3E4" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/><circle cx="0" cy="0" r="65" fill="none" stroke="#53D3E4" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
    innerDone:
      `<path d="M -54,-130 L 54,-130 L 130,-54 L 130,54 L 54,130 L -54,130 L -130,54 L -130,-54 Z" fill="none" stroke="#E6BA4A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><path d="M 0,-130 L 130,0 L 0,130 L -130,0 Z" fill="none" stroke="#E6BA4A" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/><circle cx="0" cy="0" r="65" fill="none" stroke="#E6BA4A" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
  },
  girih: {
    fill: "#F07A33",
    glow: "#F07A33",
    shape:
      "M -47,-150 L 47,-150 Q 110,-125 142,-70 Q 165,-5 142,65 Q 110,125 47,150 L -47,150 Q -110,125 -142,65 Q -165,-5 -142,-70 Q -110,-125 -47,-150 Z",
    inner:
      `<path d="M -37,-118 L 37,-118 Q 87,-98 112,-55 Q 130,-4 112,51 Q 87,98 37,118 L -37,118 Q -87,98 -112,51 Q -130,-4 -112,-55 Q -87,-98 -37,-118 Z" fill="none" stroke="#F89E62" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="70" fill="none" stroke="#F89E62" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
    innerDone:
      `<path d="M -37,-118 L 37,-118 Q 87,-98 112,-55 Q 130,-4 112,51 Q 87,98 37,118 L -37,118 Q -87,98 -112,51 Q -130,-4 -112,-55 Q -87,-98 -37,-118 Z" fill="none" stroke="#E6BA4A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="70" fill="none" stroke="#E6BA4A" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
    sparkle: GIRIH_SPARKLE,
  },
  rosette: {
    fill: "#D9577E",
    glow: "#D9577E",
    shape:
      "M 0,-165 Q 16,-150 33,-160 Q 48,-142 66,-147 Q 80,-125 98,-125 Q 110,-100 126,-95 Q 135,-70 148,-60 Q 152,-34 160,-20 Q 162,5 160,20 Q 152,34 148,60 Q 135,70 126,95 Q 110,100 98,125 Q 80,125 66,147 Q 48,142 33,160 Q 16,150 0,165 Q -16,150 -33,160 Q -48,142 -66,147 Q -80,125 -98,125 Q -110,100 -126,95 Q -135,70 -148,60 Q -152,34 -160,20 Q -162,-5 -160,-20 Q -152,-34 -148,-60 Q -135,-70 -126,-95 Q -110,-100 -98,-125 Q -80,-125 -66,-147 Q -48,-142 -33,-160 Q -16,-150 0,-165 Z",
    inner:
      `<circle cx="0" cy="0" r="125" fill="none" stroke="#EA819F" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="80" fill="none" stroke="#EA819F" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
    innerDone:
      `<circle cx="0" cy="0" r="125" fill="none" stroke="#E6BA4A" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" opacity="0.5"/><circle cx="0" cy="0" r="80" fill="none" stroke="#E6BA4A" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" opacity="0.35"/>`,
  },
};

const GOLD = `stroke="#DDA83A" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"`;

/** The open eyes + pupils (`.pupils` drifts for the gaze). */
const EYES = `<g class="eyes"><ellipse cx="-38" cy="-12" rx="20" ry="32" fill="#FFFFFF"/><ellipse cx="38" cy="-12" rx="20" ry="32" fill="#FFFFFF"/><g class="pupils"><circle cx="-38" cy="-12" r="11" fill="#11141A"/><circle cx="38" cy="-12" r="11" fill="#11141A"/><circle cx="-34" cy="-17" r="4.5" fill="#FFFFFF"/><circle cx="42" cy="-17" r="4.5" fill="#FFFFFF"/></g></g>`;

/** The closed-eye arcs (the blink frame of the source sheet) — shown only at a blink. */
const LIDS = `<g class="lids" opacity="0"><path d="M -56,-12 Q -38,1 -20,-12" fill="none" stroke="#11141A" stroke-width="9" stroke-linecap="round"/><path d="M 20,-12 Q 38,1 56,-12" fill="none" stroke="#11141A" stroke-width="9" stroke-linecap="round"/></g>`;

/** The "Tamam!" checkmark. */
const CHECK = `<path d="M -48,2 L -12,38 L 48,-36" fill="none" stroke="#1C1A16" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`;

function motion(seed: number): string {
  const blink = 4 + (seed % 24) / 10;
  const gaze = 7 + (seed % 17) / 10;
  return `<style>@media(prefers-reduced-motion:no-preference){.eyes{animation:tm-eyes ${blink}s infinite}.lids{animation:tm-lids ${blink}s infinite}.pupils{animation:tm-gaze ${gaze}s ease-in-out infinite}.glow{animation:tm-glow 3.4s ease-in-out infinite alternate}@keyframes tm-eyes{0%,94%,100%{opacity:1}95%,97%{opacity:0}}@keyframes tm-lids{0%,94%,100%{opacity:0}95%,97%{opacity:1}}@keyframes tm-gaze{0%,55%,100%{transform:translateX(0)}62%,72%{transform:translateX(7px)}79%,89%{transform:translateX(-7px)}}@keyframes tm-glow{from{opacity:.4}to{opacity:.7}}}</style>`;
}

export function mascotAvatarSvg(
  kind: MascotKey,
  opts: { animate?: boolean; done?: boolean; seed?: number; variant?: MascotVariant } = {},
): string {
  const art = ART[kind];
  const variant = opts.variant ?? "full";
  const done = opts.done === true;
  const seed = opts.seed ?? 0;
  // Variant flags: full = glow + gold stroke + inner geometry + fill;
  // matte = no glow; minimal = shape + eyes only; line = outline drawing, no fill.
  const showGlow = variant === "full";
  const showStroke = variant !== "minimal";
  const showInner = variant === "full" || variant === "matte" || variant === "line";
  const showFill = variant !== "line";
  const showSparkle = (variant === "full" || variant === "matte") && art.sparkle ? art.sparkle : "";
  const stroke = showStroke ? ` ${GOLD}` : "";
  const blur = `<filter id="tm-blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${done ? 30 : 26}"/></filter>`;
  const glow = showGlow
    ? done
      ? `<circle class="glow" cx="0" cy="0" r="230" fill="#F2C230" opacity="0.7" filter="url(#tm-blur)"/>`
      : `<circle class="glow" cx="0" cy="0" r="210" fill="${art.glow}" opacity="0.55" filter="url(#tm-blur)"/>`
    : "";
  const body = done
    ? `<path d="${art.shape}" fill="${showFill ? "#F2C230" : "none"}"${stroke}/>${showInner ? art.innerDone : ""}${showSparkle}${CHECK}`
    : `<path d="${art.shape}" fill="${showFill ? art.fill : "none"}"${stroke}/>${showInner ? art.inner : ""}${showSparkle}${EYES}${LIDS}`;
  const style = opts.animate && !done ? motion(seed) : "";
  const defs = showGlow ? `<defs>${blur}</defs>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-290 -290 580 580">${style}${defs}${glow}<g class="body">${body}</g></svg>`;
}
