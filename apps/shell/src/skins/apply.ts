// Applies a skin by writing its tokens as CSS custom properties on <html>.
// The skeleton CSS reads ONLY these variables; skins never touch component styles directly.
import { SKINS, DEFAULT_SKIN, type Skin } from "./index.js";

const VAR = (role: string) => `--t-${role}`;

export function applySkin(skin: Skin, mode: "light" | "dark"): void {
  const tokens = mode === "dark" ? skin.dark : skin.light;
  const root = document.documentElement;
  for (const [role, value] of Object.entries(tokens)) {
    root.style.setProperty(VAR(role), value);
  }
  root.dataset.skin = skin.id;
  root.dataset.mode = mode;
}

export function skinById(id: string): Skin {
  return SKINS.find((s) => s.id === id) ?? SKINS.find((s) => s.id === DEFAULT_SKIN)!;
}
