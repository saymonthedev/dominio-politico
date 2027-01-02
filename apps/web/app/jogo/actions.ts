"use server";
import { revalidatePath } from "next/cache";
import { dropUserPhotos } from "@/lib/suggestions";
import { redirect } from "next/navigation";
import { createCharacter, createHeir, familyOf, familyStateOf, genderize, genderOf, isGender, performAction, stageTitle, type ActionResult, type Gender, type WorldState } from "@dp/engine";
import { activePersonId, getSession, myActiveCharacters, myCharacters, myWorldId } from "@/lib/game";
import { supabaseServer } from "@/lib/supabase/server";
import { isAvatarCode } from "@/lib/avatar-code";
import { bumpWorldRev,
  advanceStep,
  asPlayer,
  careerEnd,
  clearPlayerWorlds,
  countPrivateWorlds,
  decideStory,
  dropWorld,
  ensureWorld,
  fastForward,
  isStartYear,
  logError,
  MAX_PRIVATE_WORLDS,
  modeOfWorld,
  WORLD_MODES,
  withWorld,
  worldExists,
  worldIdFor,
  yearOfWorld,
  type CareerEndView,
  type DecideResult,
  type FastForwardResult,
  type StepAdvanceResult,
  type WorldMode,
} from "@/lib/sim";

/** Token de acesso do jogador: as chamadas ao motor rodam no papel autenticado (mais tempo por comando no banco). */
async function tokenOf(sb: Awaited<ReturnType<typeof getSession>>["sb"]): Promise<string | null> {
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

/** O que mudou no personagem com a ação (para animar o resultado na tela). */
export interface ActionDelta {
  key: string;
  label: string;
  value: number;
  money?: boolean;
  /** subir é ruim (risco de escândalo, dívida, dinheiro sujo) */
  bad?: boolean;
}

export type ActionState = ActionResult & {
  at?: number;
  deltas?: ActionDelta[];
  /** nova etapa da carreira, se a ação fez o personagem subir (ou cair) */
  stage?: { from: string; to: string };
  /** novo partido (sigla) ou null ao sair, se a filiação mudou */
  party?: { from: string | null; to: string | null };
};

type Vitals = { stage: string; party: string | null; n: Record<string, number> };

/** Fotografia do personagem para medir o efeito de uma ação. */
function vitalsOf(state: WorldState, personId: string): Vitals | null {
  const p = state.t.persons.get(personId);
  const st = state.t.person_states.get(personId);
  if (!p || !st) return null;
  return {
    stage: p.stage,
    party: p.party_id ? state.t.parties.get(p.party_id)?.acronym ?? null : null,
    n: {
      energia: st.energy,
      caixa: st.money,
      reputacao: p.reputation,
      ativismo: st.activism,
      capital: st.political_capital,
      prestigio: st.party_standing,
      debate: st.debate_prep,
      escandalo: st.scandal,
      sujo: st.dirty_money,
      divida: st.debt,
      // mesmos valores de partida do motor (cansaço começa em 25; aprovação só existe no mandato)
      cansaco: st.story?.fatigue ?? 25,
      saude: st.story?.health ?? NaN,
      aprovacao: st.story?.approval ?? NaN,
    },
  };
}

const DELTA_META: Array<{ key: string; label: string; money?: boolean; bad?: boolean; min: number }> = [
  { key: "energia", label: "energia", min: 0.5 },
  { key: "caixa", label: "caixa", money: true, min: 1 },
  { key: "reputacao", label: "reputação", min: 0.1 },
  { key: "ativismo", label: "ativismo", min: 0.1 },
  { key: "capital", label: "capital político", min: 0.1 },
  { key: "prestigio", label: "prestígio no partido", min: 0.1 },
  { key: "debate", label: "preparo p/ debate", min: 0.1 },
  { key: "escandalo", label: "exposição a escândalo", bad: true, min: 0.1 },
  { key: "sujo", label: "dinheiro não declarado", money: true, bad: true, min: 1 },
  { key: "divida", label: "dívida", money: true, bad: true, min: 1 },
  { key: "cansaco", label: "cansaço", bad: true, min: 0.5 },
  { key: "saude", label: "saúde", min: 0.2 },
  { key: "aprovacao", label: "aprovação popular", min: 0.1 },
];

function diffVitals(a: Vitals | null, b: Vitals | null): Pick<ActionState, "deltas" | "stage" | "party"> {
  if (!a || !b) return {};
  const deltas: ActionDelta[] = [];
  for (const m of DELTA_META) {
    const d = (b.n[m.key] ?? 0) - (a.n[m.key] ?? 0);
    if (Number.isFinite(d) && Math.abs(d) >= m.min) deltas.push({ key: m.key, label: m.label, value: m.money ? Math.round(d) : Math.round(d * 10) / 10, money: m.money, bad: m.bad });
  }
  return {
    deltas,
    stage: a.stage !== b.stage ? { from: a.stage, to: b.stage } : undefined,
    party: a.party !== b.party ? { from: a.party, to: b.party } : undefined,
  };
}

const META = new Set(["__year", "__action"]);

export async function createCharacterAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { sb, user } = await getSession();
  if (!user) redirect("/entrar");
  const year = Number(form.get("year"));
  if (!isStartYear(year)) return { ok: false, message: "Ponto de partida inválido." };
  const mode = (WORLD_MODES as readonly string[]).includes(String(form.get("mode"))) ? (String(form.get("mode")) as WorldMode) : "SHARED";
  const chars = await myCharacters();
  if ((await myActiveCharacters()).some((c) => yearOfWorld(c.world_id) === year)) return { ok: false, message: "Você já tem um personagem neste ponto de partida." };
  const worldId = worldIdFor(year, mode, user.id);
  if (mode !== "SHARED") {
    // o mundo próprio de quem encerrou a carreira recebe o novo personagem
    if (chars.some((c) => modeOfWorld(c.world_id) !== "SHARED" && c.world_id !== worldId)) return { ok: false, message: "Cada conta pode ter um mundo próprio. Apague o personagem do outro mundo próprio para criar este." };
    if (!(await worldExists(worldId)) && (await countPrivateWorlds()) >= MAX_PRIVATE_WORLDS) return { ok: false, message: "As vagas para mundos próprios estão esgotadas no momento. Escolha o mundo compartilhado ou tente mais tarde." };
  }
  try {
    const token = await tokenOf(sb);
    await asPlayer(token, () => ensureWorld(year, worldId));
    const ideology: Record<string, number> = {};
    for (const ax of ["economy", "social", "security", "institutions", "environment", "federalism"]) ideology[ax] = Number(form.get(`ax_${ax}`) ?? 0);
    const { result } = await asPlayer(token, () =>
      withWorld(worldId, (state, mk) =>
        createCharacter(mk(`novo-${user.id}`), {
          userId: user.id,
          name: String(form.get("persona") ?? form.get("name") ?? ""),
          uf: String(form.get("uf") ?? ""),
          city: String(form.get("city") ?? "") || undefined,
          age: Number(form.get("age") ?? 0),
          profession: String(form.get("profession") ?? ""),
          origin: String(form.get("origin") ?? ""),
          interests: form.getAll("interests").map(String),
          ideology,
          gender: isGender(form.get("gender")) ? (form.get("gender") as Gender) : null,
        }),
      ),
    );
    if (!result?.ok) return { ok: false, message: result?.error ?? "Não foi possível criar o personagem." };
  } catch (e) {
    await logError("action", `criar personagem ${worldId}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Erro ao criar o personagem." };
  }
  redirect(`/jogo/${year}`);
}

export async function doAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada. Entre novamente." };
  const year = Number(form.get("__year"));
  const actionId = String(form.get("__action") ?? "");
  if (!isStartYear(year)) return { ok: false, message: "Mundo inválido." };
  const worldId = await myWorldId(year);
  const pid = await activePersonId(worldId);
  if (!pid) return { ok: false, message: "Você não tem personagem ativo neste mundo." };
  const st = { id: pid };
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (!META.has(k) && typeof v === "string" && v !== "") params[k] = v;
  try {
    const { result } = await asPlayer(await tokenOf(sb), () =>
      withWorld(worldId, (state, mk) => {
        if (state.t.persons.get(st.id)?.user_id !== user.id) return { ok: false, message: "Personagem não pertence a esta conta." };
        const before = vitalsOf(state, st.id);
        const r = performAction(mk(st.id), st.id, actionId, params);
        // o resultado no gênero do personagem ("Você está cansada"; a etapa nova como "Filiada")
        const g = genderOf(state.t.persons.get(st.id));
        const said = { ...r, message: genderize(r.message, g) };
        if (!r.ok) return said;
        const d = diffVitals(before, vitalsOf(state, st.id));
        return { ...said, ...d, stage: d.stage ? { from: stageTitle(d.stage.from, g), to: stageTitle(d.stage.to, g) } : undefined };
      }),
    );
    revalidatePath(`/jogo/${year}`, "layout");
    return { ...(result ?? { ok: false, message: "Sem resultado." }), at: Date.now() };
  } catch (e) {
    await logError("action", `${actionId} ${worldId}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Erro ao executar a ação.", at: Date.now() };
  }
}

/**
 * Visual do personagem (só aparência): fica com a vida do personagem, sem gastar tempo nem energia.
 * Junto, o gênero do personagem (mulher, homem ou não dizer), que muda só como os textos falam dele.
 */
export async function saveAvatar(year: number, code: string, gender?: Gender | null): Promise<{ ok: boolean; message: string }> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada. Entre novamente." };
  if (!isStartYear(year) || !isAvatarCode(code)) return { ok: false, message: "Visual inválido." };
  const worldId = await myWorldId(year);
  const pid = await activePersonId(worldId);
  if (!pid) return { ok: false, message: "Você não tem personagem ativo neste mundo." };
  try {
    const { result } = await asPlayer(await tokenOf(sb), () =>
      withWorld(worldId, (state, mk) => {
        const st = state.t.person_states.get(pid);
        if (state.t.persons.get(pid)?.user_id !== user.id || !st?.story) return false;
        st.story.avatar = code;
        const ctx = mk(pid);
        ctx.save("person_states", st);
        const p = state.t.persons.get(pid)!;
        if (gender !== undefined && (gender === null || isGender(gender)) && (p.gender ?? null) !== gender) {
          p.gender = gender;
          ctx.save("persons", p);
        }
        return true;
      }),
    );
    if (!result) return { ok: false, message: "Não foi possível salvar o visual agora." };
    revalidatePath(`/jogo/${year}`, "layout");
    return { ok: true, message: "Visual salvo." };
  } catch (e) {
    await logError("action", `avatar ${worldId}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Não foi possível salvar o visual agora." };
  }
}

/** Visual de alguém da família do personagem (só aparência). `code` null volta ao visual sorteado. */
export async function saveFamilyAvatar(year: number, memberId: string, code: string | null): Promise<{ ok: boolean; message: string }> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada. Entre novamente." };
  if (!isStartYear(year) || typeof memberId !== "string" || memberId.length > 80 || (code !== null && !isAvatarCode(code))) return { ok: false, message: "Visual inválido." };
  const worldId = await myWorldId(year);
  const pid = await activePersonId(worldId);
  if (!pid) return { ok: false, message: "Você não tem personagem ativo neste mundo." };
  try {
    const { result } = await asPlayer(await tokenOf(sb), () =>
      withWorld(worldId, (state, mk) => {
        const st = state.t.person_states.get(pid);
        const p = state.t.persons.get(pid);
        if (!p || p.user_id !== user.id || !st?.story) return false;
        const ctx = mk(pid);
        // só quem é da família agora
        if (!familyOf(ctx, p, st).some((m) => m.id === memberId)) return false;
        const f = familyStateOf(st, p, ctx.date);
        const faces = { ...(f.faces ?? {}) };
        if (code === null) delete faces[memberId];
        else faces[memberId] = code;
        f.faces = faces;
        ctx.save("person_states", st);
        return true;
      }),
    );
    if (!result) return { ok: false, message: "Não foi possível salvar o visual agora." };
    revalidatePath(`/jogo/${year}`, "layout");
    return { ok: true, message: "Visual salvo." };
  } catch (e) {
    await logError("action", `avatar-familia ${worldId}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Não foi possível salvar o visual agora." };
  }
}

/** Marca as notificações como lidas (ao abrir a página ou o sino). */
export async function markNotificationsRead(year: number): Promise<void> {
  const { sb, user } = await getSession();
  if (!user) return;
  await sb.rpc("mark_notifications_read", { p_ids: null });
  if (isStartYear(year)) revalidatePath(`/jogo/${year}`, "layout");
}

/** Atalho: executa uma ação do jogo com parâmetros já definidos (ex.: aceitar um convite). */
export async function quickAction(year: number, actionId: string, params: Record<string, string> = {}): Promise<ActionState> {
  const form = new FormData();
  form.set("__year", String(year));
  form.set("__action", actionId);
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  return doAction({ ok: true, message: "" }, form);
}

export async function deleteMyData(): Promise<void> {
  const { sb, user } = await getSession();
  const chars = user ? await myCharacters() : [];
  // o motor limpa dossiês, achados, dinheiro não declarado, fundação e presidência de partido; o banco anonimiza o resto
  if (user) await clearPlayerWorlds(chars).catch(() => undefined);
  // fotos das sugestões (as sugestões em si saem com a conta, no banco)
  if (user) await dropUserPhotos(user.id).catch(() => undefined);
  await sb.rpc("delete_my_data");
  // o banco mexeu nesses mundos por fora do motor: nenhuma memória do servidor deles vale mais
  await Promise.all([...new Set(chars.map((c) => c.world_id))].map((w) => bumpWorldRev(w).catch(() => undefined)));
  await (await supabaseServer({ signOut: true })).auth.signOut();
  redirect("/?conta=excluida");
}

/** Apaga um mundo próprio inteiro (com o personagem). Os compartilhados não podem ser apagados. */
export async function deleteMyWorld(form: FormData): Promise<void> {
  const { sb, user } = await getSession();
  if (!user) redirect("/entrar?next=/conta");
  const worldId = String(form.get("world") ?? "");
  const chars = await myCharacters();
  if (form.get("confirm") !== "on" || modeOfWorld(worldId) === "SHARED" || !chars.some((c) => c.world_id === worldId)) redirect("/conta?mundo=erro");
  await asPlayer(await tokenOf(sb), () => dropWorld(worldId));
  revalidatePath("/jogo");
  redirect("/conta?mundo=apagado");
}

export async function advanceTime(_: FastForwardResult | null, form: FormData): Promise<FastForwardResult> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada.", days: 0 };
  const year = Number(form.get("__year"));
  const days = Number(form.get("days"));
  if (!isStartYear(year)) return { ok: false, message: "Mundo inválido.", days: 0 };
  try {
    const worldId = await myWorldId(year);
    const res = await asPlayer(await tokenOf(sb), () => fastForward(worldId, days, user.id));
    if (res.ok) revalidatePath(`/jogo/${year}`, "layout");
    return res;
  } catch (e) {
    await logError("action", `passar ${days} dias ${year}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Erro ao passar o tempo.", days: 0 };
  }
}

/**
 * Passa o tempo vivendo os dias (para nas decisões que seguram o relógio). `untilEvent`: o botão
 * "Próximo dia", que deixa a rotina passar sozinha e para no primeiro dia com novidade.
 */
export async function advanceDays(year: number, days: number, untilEvent = false): Promise<StepAdvanceResult> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada.", days: 0 };
  if (!isStartYear(year)) return { ok: false, message: "Mundo inválido.", days: 0 };
  try {
    const worldId = await myWorldId(year);
    // sem redesenhar a página a cada pedaço: o relógio anima o diário e atualiza a tela no fim
    return await asPlayer(await tokenOf(sb), () => advanceStep(worldId, Math.round(days), user.id, untilEvent === true));
  } catch (e) {
    await logError("action", `viver ${days} dias ${year}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Erro ao passar o tempo.", days: 0 };
  }
}

/** Responde a um acontecimento da carreira. */
export async function answerEvent(year: number, eventId: string, choiceId: string): Promise<DecideResult> {
  const { sb, user } = await getSession();
  if (!user) return { ok: false, message: "Sessão expirada." };
  if (!isStartYear(year) || !eventId || !choiceId) return { ok: false, message: "Pedido inválido." };
  try {
    const worldId = await myWorldId(year);
    // quem mostra a decisão atualiza a tela ao continuar (no relógio, só no fim do período)
    return await asPlayer(await tokenOf(sb), () => decideStory(worldId, user.id, eventId, choiceId));
  } catch (e) {
    await logError("action", `responder ${eventId} ${year}`, e);
    return { ok: false, message: e instanceof Error ? e.message : "Erro ao registrar a decisão." };
  }
}

/**
 * Continuar com um herdeiro (clã político): o filho(a) ou o cônjuge da carreira encerrada vira o
 * novo personagem do jogador no mesmo mundo, com parte do nome, o partido, a herança e os aliados.
 */
export async function continueWithHeir(form: FormData): Promise<void> {
  const { sb, user } = await getSession();
  if (!user) redirect("/entrar");
  const year = Number(form.get("year"));
  const personId = String(form.get("person") ?? "");
  const memberId = String(form.get("member") ?? "");
  if (!isStartYear(year) || !personId || !memberId) redirect("/jogo");
  const worldId = (await myCharacters()).find((c) => c.person_id === personId)?.world_id;
  if (!worldId || yearOfWorld(worldId) !== year) redirect("/jogo");
  let ok = false;
  try {
    const { result } = await asPlayer(await tokenOf(sb), () =>
      withWorld(worldId, (state, mk) => {
        if (state.t.persons.get(personId)?.user_id !== user.id) return { ok: false, error: "Personagem não pertence a esta conta." };
        return createHeir(mk(`herdeiro-${user.id}`), { userId: user.id, titularId: personId, memberId });
      }),
    );
    ok = !!result?.ok;
  } catch (e) {
    await logError("action", `herdeiro ${worldId}`, e);
  }
  revalidatePath("/jogo", "layout");
  redirect(ok ? `/jogo/${year}` : `/jogo/fim/${year}?p=${encodeURIComponent(personId)}`);
}

/** Balanço da carreira que acabou de terminar neste mundo (para o pop-up final). */
export async function careerEndSummary(year: number, personId?: string): Promise<CareerEndView | null> {
  const { sb, user } = await getSession();
  if (!user || !isStartYear(year)) return null;
  const chars = await myCharacters();
  // pelo histórico (personagem indicado), o balanço é do mundo daquele personagem, mesmo que hoje o jogador esteja em outro
  const worldId = (personId && chars.find((c) => c.person_id === personId && yearOfWorld(c.world_id) === year)?.world_id) || (await myWorldId(year));
  const mine = chars.filter((c) => c.world_id === worldId).map((c) => c.person_id);
  const { data } = await sb.from("person_states").select("id, story").eq("world_id", worldId).eq("user_id", user.id);
  const ended = ((data ?? []) as Array<{ id: string; story: { ended?: { on: string } | null } | null }>)
    .filter((r) => r.story?.ended && mine.includes(r.id) && (!personId || r.id === personId))
    .sort((a, b) => (b.story!.ended!.on ?? "").localeCompare(a.story!.ended!.on ?? ""))[0];
  if (!ended) return null;
  return asPlayer(await tokenOf(sb), () => careerEnd(worldId, ended.id));
}
