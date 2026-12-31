import { cache } from "react";
import type { PersonRow, WorldState } from "@dp/engine";
import { defaultAvatar, isAvatarCode } from "./avatar-code";

/** Visual que os jogadores escolheram para quem da família entrou na política (pessoa no mundo → avatar). */
const relativeFaces = cache((state: WorldState): Map<string, string> => {
  const out = new Map<string, string>();
  for (const st of state.t.person_states.values()) {
    const f = st.story?.family;
    if (!f?.politicos || !f.faces) continue;
    for (const [member, person] of Object.entries(f.politicos)) if (isAvatarCode(f.faces[member])) out.set(person, f.faces[member]);
  }
  return out;
});

/** Avatar de um jogador (o escolhido ou o sorteado pelo id) ou do parente que ele vestiu; os outros políticos usam foto ou iniciais. */
export function avatarOf(state: WorldState | null | undefined, p: (Pick<PersonRow, "id" | "kind"> & { gender?: PersonRow["gender"] }) | null | undefined): string | null {
  if (!p) return null;
  if (p.kind !== "PLAYER") return state && p.kind === "FICTIONAL_GENERATED" ? relativeFaces(state).get(p.id) ?? null : null;
  const chosen = state?.t.person_states.get(p.id)?.story?.avatar;
  return isAvatarCode(chosen) ? chosen : defaultAvatar(p.id, p.gender);
}
