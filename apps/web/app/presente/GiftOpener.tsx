"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { GiftArt } from "@/components/GiftArt";
import { Icon } from "@/components/Icon";
import { fmtDay } from "@/lib/format";
import { openGift, type GiftResult } from "./actions";

/** O presente na tela: a caixa fechada com o botão e, depois do clique, a tampa que salta e os dias ganhos. */
export function GiftOpener({ gift, days, endsOn, opened }: { gift: string; days: string; endsOn: string; opened: { until: string } | null }) {
  const [state, action] = useActionState<GiftResult, FormData>(openGift, {});
  const until = state.until ?? opened?.until;
  const isOpen = !!state.ok || !!opened;
  return (
    <section className={`giftcard${isOpen ? " is-open" : ""}`} aria-live="polite">
      <GiftArt open={isOpen} title={isOpen ? "Caixa de presente aberta, com fogos ao fundo" : "Caixa de presente fechada, com fogos ao fundo"} />
      <div className="giftcard__body">
        {isOpen ? (
          <>
            <span className="giftcard__kicker">Presente aberto</span>
            <h1>
              Você ganhou <em>{days} de jogo</em>
            </h1>
            {until && (
              <p>
                Sua conta joga até <b>{fmtDay(until)}</b>. Feliz 2027!
              </p>
            )}
            <a className="ui-btn ui-btn--gold ui-btn--lg" href="/jogo">
              <Icon name="play" size={18} /> <span>Jogar agora</span>
            </a>
          </>
        ) : (
          <>
            <span className="giftcard__kicker">Presente de boas festas</span>
            <h1>
              Tem <em>{days} de jogo</em> esperando por você
            </h1>
            <p>
              Os dias começam a contar quando você abre. Se você já assina, eles somam ao que falta da sua assinatura. Abra até <b>{endsOn}</b>.
            </p>
            {state.error && <FormMessage tone="err">{state.error}</FormMessage>}
            <form action={action}>
              <input type="hidden" name="gift" value={gift} />
              <SubmitButton tone="gold" size="lg" icon="gift" pendingLabel="Abrindo…">
                Abrir meu presente
              </SubmitButton>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
