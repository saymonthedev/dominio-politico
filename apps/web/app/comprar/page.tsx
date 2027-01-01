import { redirect } from "next/navigation";
import { Checkout } from "@/components/Checkout";
import { ContentPage } from "@/components/ContentPage";
import { GiftNotice } from "@/components/GiftNotice";
import { Icon } from "@/components/Icon";
import { AUTHOR } from "@/lib/author";
import { fmtDay, fmtHour } from "@/lib/format";
import { getSession, mySubscription } from "@/lib/game";
import { isExempt, paywallOn, PRICE_LABEL } from "@/lib/payments";
import { TRIAL_LABEL } from "@/lib/price";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({
  title: "Jogo completo",
  path: "/comprar",
  description: `O Domínio Político completo por ${PRICE_LABEL}, uma vez só, com Pix. Sem mensalidade, e o acesso libera na hora.`,
  index: false,
});

/** Jogo completo: a situação da conta, o que ele inclui e o pagamento por Pix. */
export default async function Page() {
  const { user } = await getSession();
  if (!user) redirect("/entrar?next=/comprar");
  const on = paywallOn();
  const exempt = isExempt(user.id);
  const sub = await mySubscription();
  const paidUntil = sub?.until ?? null;
  const trial = !!sub?.trial;
  const full = !!sub?.full;
  const active = !!paidUntil && Date.parse(paidUntil) > Date.now();

  // como está a conta: some quando o pagamento cai (a tela passa a mostrar a confirmação)
  const notice = full ? (
    <p className="pay__state is-ok">
      <Icon name="check" size={18} />
      <span>
        Sua conta tem o <b>jogo completo</b>.{" "}
        {sub?.upgraded ? "Você já tinha pago a assinatura, então não paga mais nada." : "Não há mais nada a pagar."}{" "}
        <a href="/jogo">Ir para o jogo</a>
      </span>
    </p>
  ) : active && trial ? (
    <p className="pay__state is-ok">
      <Icon name="clock" size={18} />
      <span>
        Você está no teste grátis até <b>{fmtHour(paidUntil!)}</b>. Gostou? Compre agora e continue jogando sem parar quando ele acabar.{" "}
        <a href="/jogo">Voltar para o jogo</a>
      </span>
    </p>
  ) : active ? (
    <p className="pay__state is-ok">
      <Icon name="clock" size={18} />
      <span>
        Você pode jogar até <b>{fmtDay(paidUntil!)}</b>. Com o jogo completo, seus dias não acabam mais.{" "}
        <a href="/jogo">Ir para o jogo</a>
      </span>
    </p>
  ) : exempt ? (
    <p className="pay__state is-ok">
      <Icon name="shield" size={18} />
      <span>
        Sua conta joga sem pagar (administração). O pagamento abaixo funciona normalmente, se quiser testar.{" "}
        <a href="/jogo">Ir para o jogo</a>
      </span>
    </p>
  ) : !on ? (
    <p className="pay__state is-ok">
      <Icon name="info" size={18} />
      <span>
        As vendas ainda não começaram: por enquanto o jogo segue aberto. <a href="/jogo">Ir para o jogo</a>
      </span>
    </p>
  ) : (
    <p className="pay__state">
      <Icon name="lock" size={18} />
      <span>
        {trial ? `Seu teste grátis de ${TRIAL_LABEL} acabou.` : paidUntil ? `Seus dias de jogo acabaram em ${fmtDay(paidUntil)}.` : "O jogo agora é pago."}{" "}
        Seus personagens e mundos continuam guardados e voltam do jeito que você deixou.
      </span>
    </p>
  );

  return (
    <ContentPage
      kicker="Jogo completo"
      title={full ? "O jogo completo é seu" : "Pague uma vez e continue jogando"}
      lede={
        full
          ? "Sem mensalidade e sem vencimento. Obrigado por apoiar um jogo feito por uma pessoa só."
          : `${PRICE_LABEL} por Pix, uma vez só: sem mensalidade e sem renovação. É o que mantém os servidores no ar e o jogo crescendo, feito por uma pessoa só.`
      }
    >
      <section className="pay">
        <div className="pay__main">
          <GiftNotice />
          {on && !full ? <Checkout notice={notice} /> : notice}
        </div>

        <aside className="pay__side" aria-labelledby="pay-side-title">
          <h2 id="pay-side-title">O que o jogo completo inclui</h2>
          <ul className="pay__perks">
            <li>
              <Icon name="check" size={16} />
              <span>Todos os mundos: os compartilhados com outros jogadores, o só seu e o fictício.</span>
            </li>
            <li>
              <Icon name="check" size={16} />
              <span>Acesso sem vencimento: jogue quando quiser, enquanto o jogo estiver no ar.</span>
            </li>
            <li>
              <Icon name="check" size={16} />
              <span>Seu personagem continua de onde parou, no computador e no celular.</span>
            </li>
          </ul>
          <a className="pay__invite" href="/conta#convite">
            <Icon name="gift" size={18} />
            <span>
              {full ? (
                <>
                  <b>Chame os amigos:</b> mande o seu link de convite e joguem no mesmo Brasil.
                </>
              ) : (
                <>
                  <b>Ganhe dias de graça:</b> chame os amigos pelo seu link de convite. A cada amigo que comprar, você ganha 7 dias.
                </>
              )}
            </span>
          </a>
          <p className="pay__fine">
            Pagamento processado pelo Mercado Pago. Pagou e se arrependeu? Em até 7 dias do pagamento, devolvemos o valor: é só pedir pelo Instagram{" "}
            <a href={AUTHOR.instagram} target="_blank" rel="noopener">
              {AUTHOR.handle}
            </a>
            . Detalhes nos <a href="/termos#pagamento">Termos de Uso</a>.
          </p>
        </aside>
      </section>
    </ContentPage>
  );
}
