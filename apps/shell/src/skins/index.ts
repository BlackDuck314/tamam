// Skins are DATA, not code. A skin is a set of semantic tokens; the skeleton reads only these
// variables, never a raw color. Swappable at runtime (Winamp principle — no hardcoded style).
//
// Semantic roles (invariant across skins): ink / paper / bg / dim / line / soft /
// sealed (done-approved-verified) / urgent (interrupt-kill-decision) / needsYou (waiting-on-human).
// Color with no meaning lives ONLY in the avatars, never in the chrome.

export interface Skin {
  id: string;
  name: string;
  /** themed tokens, keyed by semantic role */
  light: Record<string, string>;
  dark: Record<string, string>;
}

export const SKINS: Skin[] = [
  {
    id: "ledger",
    name: "Ledger",
    light: {
      paper: "#FBFAF7", // warm near-white
      ink: "#1C1A16",   // warm near-black
      bg: "#EEECE6",
      dim: "#6E675B",
      line: "#C9C3B6",
      soft: "#F3F1EB",
      sealed: "#9A7B2F", // brass: "settled / sealed"
      urgent: "#9E3A2E", // deep subdued red
      needsYou: "#6E675B",
    },
    dark: {
      paper: "#1C1A16",
      ink: "#FBFAF7",
      bg: "#12100C",
      dim: "#A89F8F",
      line: "#3A352C",
      soft: "#262219",
      sealed: "#C7A64B",
      urgent: "#C96A58",
      needsYou: "#A89F8F",
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    light: {
      paper: "#FFFFFF",
      ink: "#171717",
      bg: "#F4F4F5",
      dim: "#71717A",
      line: "#D4D4D8",
      soft: "#F4F4F5",
      sealed: "#171717",
      urgent: "#DC2626",
      needsYou: "#71717A",
    },
    dark: {
      paper: "#171717",
      ink: "#FAFAFA",
      bg: "#0A0A0A",
      dim: "#A1A1AA",
      line: "#3F3F46",
      soft: "#27272A",
      sealed: "#FAFAFA",
      urgent: "#EF4444",
      needsYou: "#A1A1AA",
    },
  },
  {
    id: "foundry",
    name: "Foundry",
    light: {
      paper: "#F5F5F0",
      ink: "#20201E",
      bg: "#E6E6E0",
      dim: "#6B6B64",
      line: "#C2C2BA",
      soft: "#ECECE6",
      sealed: "#20201E",
      urgent: "#E8601A", // safety orange
      needsYou: "#6B6B64",
    },
    dark: {
      paper: "#20201E",
      ink: "#F0F0EA",
      bg: "#141412",
      dim: "#8F8F86",
      line: "#3A3A36",
      soft: "#2A2A26",
      sealed: "#F0F0EA",
      urgent: "#F06A1E",
      needsYou: "#8F8F86",
    },
  },
  {
    id: "dusk",
    name: "Dusk",
    light: {
      paper: "#F7F5F2",
      ink: "#2B2F40",
      bg: "#EDEBE8",
      dim: "#7A7D8C",
      line: "#CFCCD6",
      soft: "#F1EFF0",
      sealed: "#8A5A3C", // clay
      urgent: "#B6473E", // ember
      needsYou: "#7A7D8C",
    },
    dark: {
      paper: "#22263A",
      ink: "#E7E5EC",
      bg: "#161927",
      dim: "#8D91A6",
      line: "#3A3E54",
      soft: "#2A2E44",
      sealed: "#C98E62",
      urgent: "#E07A6E",
      needsYou: "#8D91A6",
    },
  },
];

export const DEFAULT_SKIN = "ledger";
