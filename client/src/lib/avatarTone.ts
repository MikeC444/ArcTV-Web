import type { CSSProperties } from "react";
import { avatarById } from "../domain/profiles";

/** The colour behind a profile picture, for the styles that take it (`--tone`). Yellows and oranges keep their hue in a gradient (`--turn`): turned like the others they would go brick red. */
export function avatarTone(avatar: string): CSSProperties {
  const { tone } = avatarById(avatar);
  const warm = parseInt(tone.slice(1, 3), 16) > 200;
  return { "--tone": tone, ...(warm ? { "--turn": 6 } : {}) } as CSSProperties;
}
