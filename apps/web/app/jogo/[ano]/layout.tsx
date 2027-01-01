import { after } from "next/server";
import { sideVitals } from "@/lib/vitals";
import { canonicalGeo, clockTarget, genderize, genderizeEvent, genderOf, geoName, stageTitle, usesRounds, type NotificationRow } from "@dp/engine";
import { Announce } from "@/components/Announce";
import { GiftNotice } from "@/components/GiftNotice";
import { Icon } from "@/components/Icon";
import { GameSidebar } from "@/components/game/GameSidebar";
import { HashScroll } from "@/components/game/HashScroll";
import { KeyboardMode } from "@/components/game/KeyboardMode";
import { MobileStatus } from "@/components/game/MobileStatus";
import { NotificationBell } from "@/components/game/NotificationBell";
import { StoryBell } from "@/components/game/StoryCenter";
import { Toaster } from "@/components/game/Toaster";
import { UserMenu } from "@/components/game/UserMenu";
import { SuggestionNews } from "@/components/game/SuggestionNews";
import type { SuggestionPopups } from "@/lib/suggestions";
import { LogoMark } from "@/components/Logo";
import { fmtDay, fmtHour, initials } from "@/lib/format";
import { defaultAvatar, isAvatarCode } from "@/lib/avatar-code";
import { getSession, getWorld, mySubscription, requireMe } from "@/lib/game";
import { isExempt, paywallOn, PRICE_LABEL } from "@/lib/payments";
import { asPlayer, backgroundAdvance, citiesFor, ensureWorld, modeOfWorld } from "@/lib/sim";

export const dynamic = "force-dynamic";
/** avançar 30 dias pode levar alguns segundos */
export const maxDuration = 60;

const WEEKDAY = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTH = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export default async function GameLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ano: string }> }) {
  const year = Number((await params).ano);
  const me = await requireMe(year);
  const world = await getWorld(year);
  const { sb, user } = await getSession();
  const token = (await sb.auth.getSession()).data.session?.access_token;
  // mundo que não existe ou ficou pela metade (criação interrompida): monta ou completa agora
  if (!world || world.stats?.building) await asPlayer(token, () => ensureWorld(year, me.worldId));
  const [unreadQ, recentQ, invitesQ, cities, sub, popupsQ] = await Promise.all([
    sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user!.id).eq("world_id", me.worldId).is("read_at", null),
    sb.from("notifications").select("*").eq("user_id", user!.id).eq("world_id", me.worldId).order("tick", { ascending: false }).limit(8),
    sb.from("affiliation_requests").select("id").eq("world_id", me.worldId).eq("person_id", me.person.id).eq("kind", "CONVITE").eq("status", "PENDENTE"),
    citiesFor(year),
    mySubscription(),
    // sugestões que viraram atualização (para todos) e as reprovadas desta conta, para os avisos
    sb.rpc("suggestion_popups"),
  ]);
  const popups = (popupsQ.data as SuggestionPopups | null) ?? { news: [], mine: [] };
  // assinatura: a data vai para o agradecimento do menu; faltando 3 dias ou menos, aviso no topo
  const paidUntil = sub?.until ?? null;
  const paidActive = !!paidUntil && Date.parse(paidUntil) > Date.now();
  const daysLeft = paidActive ? Math.ceil((Date.parse(paidUntil!) - Date.now()) / 86_400_000) : 0;
  const full = !!sub?.full;
  const counted = paywallOn() && paidActive && !full && !!user && !isExempt(user.id);
  const renewSoon = counted && !sub?.trial && daysLeft <= 3;
  // teste grátis de conta nova: quanto falta, no topo de todas as telas do jogo
  const trialLeft = counted && sub?.trial ? Math.max(1, Math.ceil((Date.parse(paidUntil!) - Date.now()) / 60_000)) : 0;
  const unread = unreadQ.count ?? 0;
  // acontecimentos esperando resposta (os que seguram o tempo primeiro)
  // os textos no gênero do personagem (sugestão da jogadora Emyle Victorya)
  const g = genderOf(me.person);
  const storyPending = [...(me.state.story?.pending ?? [])].sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.on.localeCompare(b.on)).map((ev) => genderizeEvent(ev, g));
  const invites = (invitesQ.data ?? []).map((r) => r.id as string);

  // O mundo segue andando: o relógio passou do dia do mundo, avança em segundo plano (com trava: uma tentativa
  // por mundo a cada 90 s nesta instância, sem fila de servidores esperando o mesmo lease)
  // (mundo compartilhado ainda fora das rodadas: entra nelas já, sem esperar o cron)
  const shared = modeOfWorld(me.worldId) === "SHARED";
  if (world && (clockTarget(world, Date.now()) > world.tick || (shared && !usesRounds(world)))) after(() => asPlayer(token, () => backgroundAdvance(year)));
  // mundo compartilhado nas rodadas: o jogador está no dia dele (pode estar à frente do mundo)
  const own = me.state.story?.personal;
  const myDate = world && own && usesRounds(world) && own.tick > world.tick ? own.date : world?.game_date;
  const d = myDate ? new Date(`${myDate}T12:00:00Z`) : null;
  const city = canonicalGeo(me.person.municipality);
  const place = /^\d{7}$/.test(city) ? geoName(city, { cities }) : me.person.uf;

  // os mesmos números que o relógio e as decisões devolvem (a barra muda na hora da escolha)
  const vitals = sideVitals(me.person, me.state, !!me.party);
  const chosen = me.state.story?.avatar;
  const avatar = isAvatarCode(chosen) ? chosen : defaultAvatar(me.person.id, me.person.gender);

  return (
    <Toaster>
      <a className="skip" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="gtop">
        <div className="gtop__inner">
          <a className="gtop__brand" href="/jogo" title="Seus mundos">
            <LogoMark size={32} />
            <b>
              Domínio <em>Político</em>
            </b>
          </a>
          <span className="gtop__world" title={`Ponto de partida: Brasil pós-${year}`}>
            {year} · {world?.stats?.fictional ? "Fictício" : world?.stats?.private ? "Só seu" : "Compartilhado"}
          </span>
          <a className="gtop__date" href={`/jogo/${year}#tempo`} title={shared ? "Seu dia na rodada: viva os dias no Painel" : "Passar o tempo no Painel"}>
            <Icon name="calendar" size={16} />
            {d ? (
              <span>
                <small>{WEEKDAY[d.getUTCDay()]}</small>
                <b>
                  {d.getUTCDate()} de {MONTH[d.getUTCMonth()]} de {d.getUTCFullYear()}
                </b>
              </span>
            ) : (
              <b>Montando o mundo…</b>
            )}
          </a>
          <span className="gtop__spacer" />
          <StoryBell year={year} events={storyPending} today={myDate ?? storyPending[0]?.on ?? ""} />
          <NotificationBell
            year={year}
            unread={unread}
            openInvites={invites}
            items={((recentQ.data ?? []) as NotificationRow[]).map((n) => ({ id: n.id, title: genderize(n.title, g), body: genderize(n.body, g), date: n.game_date, link: n.link, unread: !n.read_at }))}
          />
          <UserMenu initials={initials(me.person.name)} avatar={avatar} full={full} />
        </div>
        <MobileStatus year={year} energy={vitals.energy} money={vitals.money} reputation={vitals.reputation} stage={vitals.stage} approval={vitals.approval} fatigue={vitals.fatigue} />
      </header>
      <div className="gshell">
        <GameSidebar
          year={year}
          badges={{ "/notificacoes": unread, "": invites.length }}
          paidUntil={paidActive && !sub?.trial && !full ? fmtDay(paidUntil!) : null}
          full={full}
          profile={{
            name: me.person.name,
            stage: stageTitle(me.person.stage, g),
            age: world?.game_date ? Number(world.game_date.slice(0, 4)) - me.person.birth_year : null,
            place,
            party: me.party ? { acronym: me.party.acronym, color: me.party.color } : null,
            photo: null,
            avatar,
            initials: initials(me.person.name),
            energy: vitals.energy,
            money: vitals.money,
            reputation: vitals.reputation,
            attrs: vitals.attrs,
          }}
        />
        <main className="gmain" id="conteudo" tabIndex={-1}>
          <HashScroll />
          <KeyboardMode />
          <Announce />
          <SuggestionNews news={popups.news} mine={popups.mine} />
          <GiftNotice />
          {trialLeft > 0 && (
            <p className="paynote" role="note">
              <Icon name="clock" size={16} />
              <span>
                Teste grátis até {fmtHour(paidUntil!)} ({trialLeft === 1 ? "falta 1 minuto" : `faltam ${trialLeft} minutos`}). Gostou? Assine por {PRICE_LABEL} por mês para continuar: seu personagem e seu mundo seguem do jeito que você deixar.
              </span>
              <a href="/comprar">Assinar</a>
            </p>
          )}
          {renewSoon && (
            <p className="paynote" role="note">
              <Icon name="clock" size={16} />
              <span>
                Seus dias de jogo acabam {daysLeft <= 1 ? "em menos de 1 dia" : `em ${daysLeft} dias`} ({fmtDay(paidUntil!)}). Assine ou renove para seguir jogando sem parar: os 30 dias somam ao que falta.
              </span>
              <a href="/comprar">Continuar por {PRICE_LABEL}</a>
            </p>
          )}
          {children}
        </main>
      </div>
    </Toaster>
  );
}
