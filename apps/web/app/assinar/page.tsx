import { redirect } from "next/navigation";
import { Checkout } from "@/components/Checkout";
import { ContentPage } from "@/components/ContentPage";
import { GiftNotice } from "@/components/GiftNotice";
import { Icon } from "@/components/Icon";
import { AUTHOR } from "@/lib/author";
import { daysLabel, fmtDay, fmtHour } from "@/lib/format";
import { getSession, mySubscription } from "@/lib/game";
import { myGift } from "@/lib/gift";
import { ANNUAL_LABEL, isExempt, paywallOn, PRICE_LABEL } from "@/lib/payments";
import { TRIAL_LABEL } from "@/lib/price";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({
  title: "Assinatura",
  path: "/assinar",
  description:
    `Assine o Domínio Político por ${PRICE_LABEL} por mês ou ${ANNUAL_LABEL} por ano, com Pix. O acesso libera na hora.`,
  index: false,
});

/** Assinatura mensal: situação da conta, o que inclui e o pagamento por Pix. */
export default async function Page() {
  const { user } = await getSession();
  if (!user) redirect("/entrar?next=/assinar");
  const on = paywallOn();
  const exempt = isExempt(user.id);
  const sub = await mySubscription();
  const paidUntil = sub?.until ?? null;
  const trial = !!sub?.trial;
  const active = !!paidUntil && Date.parse(paidUntil) > Date.now();
  // os dias que a conta tem (ou teve) por último vieram do presente de boas festas
  const gift = await myGift();
  const gifted = !!gift?.until && !!paidUntil && Date.parse(gift.until) === Date.parse(paidUntil);

  return (
    <ContentPage
      kicker="Assinatura"
      title="Assine o Domínio Político"
      lede={`${PRICE_LABEL} por mês ou ${ANNUAL_LABEL} por ano, por Pix. É a assinatura que mantém os servidores no ar e o jogo crescendo, feito por uma pessoa só.`}
    >
      <section className="pay">
        <div className="pay__main">
          <GiftNotice />
          {active && trial ? (
            <p className="pay__state is-ok">
              <Icon name="clock" size={18} />
              <span>
                Você está no teste grátis até <b>{fmtHour(paidUntil!)}</b>. Gostou?
                Assine agora e continue jogando sem parar quando ele acabar: os
                dias do plano começam a contar no fim do teste.{" "}
                <a href="/jogo">Voltar para o jogo</a>
              </span>
            </p>
          ) : active ? (
            <p className="pay__state is-ok">
              <Icon name="check" size={18} />
              <span>
                {gifted ? "Com o presente de boas festas, sua conta joga até" : "Sua assinatura vale até"} <b>{fmtDay(paidUntil!)}</b>. {gifted ? "Aproveite" : "Obrigado por apoiar o jogo"}! Se quiser, já dá para {gifted ? "assinar" : "renovar"}: os dias do
                plano somam ao que ainda falta.{" "}
                <a href="/jogo">Ir para o jogo</a>
              </span>
            </p>
          ) : exempt ? (
            <p className="pay__state is-ok">
              <Icon name="shield" size={18} />
              <span>
                Sua conta joga sem assinatura (administração). O pagamento
                abaixo funciona normalmente, se quiser testar.{" "}
                <a href="/jogo">Ir para o jogo</a>
              </span>
            </p>
          ) : !on ? (
            <p className="pay__state is-ok">
              <Icon name="info" size={18} />
              <span>
                As assinaturas ainda não começaram: por enquanto o jogo segue
                aberto. <a href="/jogo">Ir para o jogo</a>
              </span>
            </p>
          ) : (
            <p className="pay__state">
              <Icon name="lock" size={18} />
              <span>
                {trial
                  ? `Seu teste grátis de ${TRIAL_LABEL} acabou.`
                  : gifted
                    ? `Os ${daysLabel(gift!.days)} do seu presente acabaram em ${fmtDay(paidUntil!)}.`
                  : paidUntil
                    ? `Sua assinatura venceu em ${fmtDay(paidUntil)}.`
                    : "O jogo agora é por assinatura."}{" "}
                Para continuar jogando, assine por {PRICE_LABEL} por mês ou {ANNUAL_LABEL} por ano. Seus
                personagens e mundos continuam guardados e voltam do jeito que
                você deixou.
              </span>
            </p>
          )}

          {on && <Checkout renew={active && !trial} />}
        </div>

        <aside className="pay__side" aria-labelledby="pay-side-title">
          <h2 id="pay-side-title">O que a assinatura inclui</h2>
          <ul className="pay__perks">
            <li>
              <Icon name="check" size={16} />
              <span>
                Todos os mundos: os compartilhados com outros jogadores, o só
                seu e o fictício.
              </span>
            </li>
            <li>
              <Icon name="check" size={16} />
              <span>
                O Pix vale 30 dias (mensal) ou 365 dias (anual) de jogo e libera
                sozinho assim que o pagamento cai. Sem cartão e sem renovação
                automática: perto de vencer, o jogo avisa.
              </span>
            </li>
            <li>
              <Icon name="check" size={16} />
              <span>
                Se a assinatura vencer, nada se perde: seus personagens ficam
                guardados.
              </span>
            </li>
          </ul>
          <a className="pay__invite" href="/conta#convite">
            <Icon name="gift" size={18} />
            <span>
              <b>Ganhe dias de graça:</b> chame os amigos pelo seu link de convite. A cada amigo que assinar, você ganha 7 dias.
            </span>
          </a>
          <p className="pay__fine">
            Pagamento processado pelo Mercado Pago. Pagou e se arrependeu? Em
            até 7 dias do pagamento, devolvemos o valor: é só pedir pelo
            Instagram{" "}
            <a href={AUTHOR.instagram} target="_blank" rel="noopener">
              {AUTHOR.handle}
            </a>
            . Detalhes nos <a href="/termos#assinatura">Termos de Uso</a>.
          </p>
        </aside>
      </section>
    </ContentPage>
  );
}
