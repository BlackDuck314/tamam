import { i18n } from "@lingui/core";
import type { BotAvatarSet } from "@rakazo/contracts";
import { avatarMessage } from "./avatar-messages.js";
import { avatarSetRequest } from "./avatar-set-request.prompt.js";

/** The Tam style menu: the Tamam mascot family (full, then its reduced looks) and Original. */
const AVATAR_PACK_MENU: readonly BotAvatarSet[] = [
  "mascot",
  "mascot-matte",
  "mascot-minimal",
  "mascot-line",
  "organic",
];

export function avatarPackOptions(
  value: BotAvatarSet | undefined,
  onChange: (set: BotAvatarSet) => void,
) {
  const choices = AVATAR_PACK_MENU.map((key) => ({ key, label: avatarLabel(key) }));
  return {
    choices,
    value: value ?? "",
    label: avatarLabel(value ?? "organic"),
    select(key: string) {
      const next = choices.find((choice) => choice.key === key);
      if (next && next.key !== value) onChange(next.key);
    },
  };
}

export function avatarLabel(key: string, group?: string) {
  return translated(avatarMessage(key, group));
}

export function wardrobeSummaryLabel(set: BotAvatarSet) {
  return avatarLabel(set === "birds" ? "outfit" : "accessories");
}

export function avatarRequestText() {
  return translated(avatarSetRequest);
}

function translated(message: { id: string; message: string }) {
  return i18n.locale ? i18n._(message) : message.message;
}
