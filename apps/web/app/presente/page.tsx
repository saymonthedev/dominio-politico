import { GiftArt } from "@/components/GiftArt";
import { Icon } from "@/components/Icon";
import { AppHeader, Footer, PublicHeader } from "@/components/SiteChrome";
import { daysLabel, fmtDay } from "@/lib/format";
import { getSession } from "@/lib/game";
import { myGift } from "@/lib/gift";
import { pageMeta } from "@/lib/seo";
import { GiftOpener } from "./GiftOpener";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ title: "Seu presente", path: "/presente", description: "Abra o presente de boas festas do Domínio Político.", index: false });

/** Presente de boas festas: quem já tinha conta abre os dias de jogo (o e-mail e os avisos do jogo trazem para cá). */
export default async function Page() {
  const { user } = await getSession();
  const gift = user ? await myGift() : null;
  return (
    <>
      {user ? <AppHeader /> : <PublicHeader loggedIn={false} />}
      <main className="container page-body">
        {!user ? (
          <Closed kicker="Presente de boas festas" title="Entre para abrir o seu presente" text="O presente está guardado na sua conta: entre com o mesmo e-mail em que você recebeu o aviso." href="/entrar?next=/presente" cta="Entrar" icon="gift" />
        ) : !gift ? (
          <Closed kicker="Presente" title="Nenhum presente por aqui agora" text="Quando houver um, avisamos no jogo e por e-mail." href="/jogo" cta="Ir para o jogo" icon="play" />
        ) : !gift.openedAt && !gift.mine ? (
          <Closed kicker="Presente de boas festas" title="Este presente é de quem já jogava" text="Ele foi para as contas criadas antes das festas. Sua conta é mais nova, e o próximo presente já conta com você." href="/jogo" cta="Ir para o jogo" icon="play" />
        ) : !gift.openedAt && !gift.open ? (
          <Closed kicker="Presente de boas festas" title="O prazo para abrir acabou" text={`O presente podia ser aberto até ${fmtDay(gift.endsAt)}. Fique de olho nos avisos do jogo: o próximo vem por lá.`} href="/jogo" cta="Ir para o jogo" icon="play" />
        ) : (
          <GiftOpener gift={gift.id} days={daysLabel(gift.days)} endsOn={fmtDay(gift.endsAt)} opened={gift.openedAt && gift.until ? { until: gift.until } : null} />
        )}
      </main>
      <Footer />
    </>
  );
}

/** Sem presente para abrir agora: a mesma cena, com o motivo e um caminho. */
function Closed({ kicker, title, text, href, cta, icon }: { kicker: string; title: string; text: string; href: string; cta: string; icon: string }) {
  return (
    <section className="giftcard">
      <GiftArt title="Caixa de presente fechada, com fogos ao fundo" />
      <div className="giftcard__body">
        <span className="giftcard__kicker">{kicker}</span>
        <h1>{title}</h1>
        <p>{text}</p>
        <a className="ui-btn ui-btn--gold ui-btn--lg" href={href}>
          <Icon name={icon} size={18} /> <span>{cta}</span>
        </a>
      </div>
    </section>
  );
}
