# Tamam — design system, motion, skins & avatars

Status: DRAFT for Dante. Date: 2026-12-10. Author: Daedalus.
Principle (Dante, throughout): the graphical layer "wins the common people." Standard: Mac-level,
pushing to Rolls-Royce. Explicitly anti-AI-slop: no teal/purple, no neon-on-black, no gratuitous glow.

## 1. The one idea that governs everything: skeleton ≠ skin (Winamp principle)

The visual layer is split into two things, and only one of them is "the product":

- **Skeleton (constant, our craft):** layout, the spatial field (notch / object field / sheet), the
  zoom model, motion timing and easing, the peek/settle, the interrupt materialization, the team
  shelf, the semantic *roles* of color. This is architecture and it is the same in every skin.
- **Skin (data, swappable):** palette, type, radius, density, texture, shadow/tone, avatar part style.
  A skin is a **package** (like Winamp's `.wsz`): a manifest of tokens + optional imagery. Runtime-
  swappable, per-user preference. **No style is hardcoded and no single skin is "the brand."**

This is how we keep our promise that the model/host/persona/style are all parameters, never baked in.

## 2. Invariants (true in every skin, so it can never become visual chaos)

- **Motion is ours, always.** One easing philosophy (see §4) shipped by the skeleton; skins may
  *tint* the finished states but never re-time the zoom or the sheet.
- **Semantic color roles are fixed, their values vary per skin:**
  1. `sealed` — "done / approved / verified" (the completion badge, the audit seal).
  2. `urgent` — interrupt, kill-switch, a decision that is live right now.
  3. `needs-you` — a quiet "waiting on the human" affordance (the notch badge).
  4. `muted` / `ink` / `paper` / `line` — the neutral hierarchy.
- **Color that "means nothing" lives only in the avatars.** Everywhere else, color means a state or
  an identity (the current team's accent), never decoration.

## 3. The skins (launch set — none privileged)

Four first-class defaults, distinct enough to prove the system. (Exact token values are a visual pass,
with a vision model, before ship — here we fix the *families* and their *temperature*, not final hex.)

1. **Ledger** — *the launch default.* Warm near-white **paper**, deep warm **ink**, one **brass** accent
   for `sealed` (the "it's settled / it's sealed" cue), a deep subdued red for `urgent`. The emotional
   read: an instrument of completion — warm, earned, authoritative. No glow, no gradient.
2. **Graphite** — fully achromatic; color appears *only* in the avatars and the `urgent` signal.
   The most austere; the hardest to call AI-slop.
3. **Foundry** — matte industrial: graphite/concrete neutrals, one safety-orange `urgent`. Gravitas.
4. **Dusk** — a muted, low-saturation twilight (ink-blue, clay, ember), deliberately desaturated so it
   never reads "purple glow." The warm-dark alternative.

Default config: **Ledger**, with Graphite/Foundry/Dusk one click away. Light/dark is a per-user
preference orthogonal to skin; each skin ships both.

## 4. Motion language (the Rolls-Royce bar lives here)

One philosophy, three words: **continuity, legibility, inevitability.**

- **Continuity** — the notch, the object, and the sheet are the *same thing* at different zoom; a
  transition is the object *travelling*, never a cut or a fade-to-new-screen. (Jenson: readability at
  every size; we rejected blur/scale-morphing because it broke legibility.)
- **Legibility** — nothing essential ever disappears mid-motion; text stays crisp; no motion-blur
  candy. The reward of a transition is *understanding where things went*, not spectacle.
- **Inevitability** — the interrupt is the highest-stakes beat: it should feel like the system
  *arriving*, not flashing. A single, confident motion, no bounce-laugh, no jitter.

Concrete sinks (each with a target feel):
- **Sheet** (docked→peek→half→full→full↔docked): one spring eased *once*, then settle; drag is
  1:1 with the pointer (no lag, no snap-jump). Double-click = full, double-click again = docked.
- **Object zoom** (edge→center): the object grows in place and returns on the same path; the
  background recedes (Jenson's center/periphery) without changing the object's content.
- **Interrupt** (the cop / a live decision): the notch expands into a focused card with one
  authoritative motion; the only thing allowed to be *loud*.
- **Peek-settle**: a reply arrives → sheet peeks to show it → auto-settles back unless the human
  interacts. The "settle" is a slow, confident return — the system respects your attention.

## 5. Avatars — a generative character system (Gacha-Life idea)

Not 5 fixed mascots: a **part-rig** of graphical archetypes that permute into unlimited Tams.

- **Archetypes** (bounded kit to start): a base body/head shape set (~6–8), each with swappable
  parts: face/eye style, mouth, color, pattern, accessory, and a motion *tempo*. Parts are **data**,
  so the kit grows without code changes (same philosophy as skins).
- **Every Tam is visually distinct by construction**, from 10 Tams to 100.
- **The editor is a delight, not a utility** ("user-enamouring, not really useful but fun"). Two
  surfaces: **inline tweak** (tap a Tam → change its look in place, immediate Gacha-style feedback)
  and a full **wardrobe** view (deep customization, preview with idle/thinking/working/needs-you states).
- **Animation** via **Rive** (runtime free; the part/character design is a joint craft item — I wire
  it, Dante/design shapes it). States: idle, thinking, working, needs-you, plus a small "handing you
  a deliverable" moment for the demo.
- **The Tams are the only place full color and personality live freely** — restrained chrome, vivid cast.

## 6. The external library surface (which of Dante's repos serve which layer)

Adopted *for* our language, never *as* the language; each for one job:

| Layer | Library | Why |
|---|---|---|
| Base components + tokens | shadcn/ui (Radix) | accessible, stable; our tokens live here |
| Spatial transition | Motion (`motion`) | the zoom/travel that defines the field |
| Avatar animation | Rive (`rive-wasm`) | per-Tam idle/thinking/working presence |
| "Wow" details | magicui / react-bits / liquid-glass (selective) | micro-flourish, used sparingly, never as a whole kit |
| Landing/hero only | paper-design/shaders | the one place spectacle is allowed |

Hard rule: **no library defines our aesthetic; skins + avatars are our editorial layer.**

## 7. Deliverable order (graphics workstream)

1. Skin *system* (skeleton/`skin` package loader + 4 skins, Ledger default) behind the existing shell.
2. Motion pass on the sheet/zoom/interrupt (Motion).
3. Avatar rig + a first fun editor slice (Rive); shore up the December demo beats.
4. Full "wardrobe" editor + kit extension, post-demo.

## 8. Open / deferred (NOT silently assumed)

- Exact token hex values: a vision-model visual pass before ship (I cannot see pixels on my current model).
- Rive character art: joint with Dante (editor is where the character design happens).
- Do we ever ship a "make your own skin" authoring UI, or is the 4-default set + a hand-editable token
  file the extent of skin customization for now? (Deferred; the system supports both.)
