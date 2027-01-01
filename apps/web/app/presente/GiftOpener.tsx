"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/forms";
import { GiftArt } from "@/components/GiftArt";
import { Icon } from "@/components/Icon";
import { fmtMoney } from "@/lib/format";
import { openGift, type GiftGot, type GiftResult } from "./actions";

export interface GiftOpenerProps {
  gift: string;
  /** valor do presente, como no título ("R$ 100 mil") */
  value: string;
  endsOn: string;
  /** quem ainda vai receber */
  waiting: string[];
  /** quem já recebeu */
  got: GiftGot[];
  /** o tempo de jogo da conta acabou: o dinheiro fica no personagem até a conta voltar a jogar (o preço do jogo completo) */
  expired: string | null;
}

/** O presente na tela: a caixa fechada com o botão e, depois do clique, a tampa que salta e o dinheiro na conta. */
export function GiftOpener({ gift, value, endsOn, waiting, got, expired }: GiftOpenerProps) {
  const [state, action] = useActionState<GiftResult, FormData>(openGift, {});
  const isOpen = !!state.ok || !waiting.length;
  const list = state.got ?? got;
  return (
    <section className={`giftcard${isOpen ? " is-open" : ""}`} aria-live="polite">
      <GiftArt open={isOpen} title={isOpen ? "Caixa de presente aberta, com fogos ao fundo" : "Caixa de presente fechada, com fogos ao fundo"} />
      <div className="giftcard__body">
        {isOpen ? (
          <>
            <span className="giftcard__kicker">Presente aberto</span>
            {list.length === 1 ? (
              <h1>
                {list[0].name} ganhou <em>{fmtMoney(list[0].money)}</em>
              </h1>
            ) : (
              <>
                <h1>Cada personagem seu ganhou o presente</h1>
                <ul className="giftcard__list">
                  {list.map((x) => (
                    <li key={x.world}>
                      <span>
                        <b>{x.name}</b>
                        <small>Brasil pós-{x.year}</small>
                      </span>
                      <em>{fmtMoney(x.money)}</em>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p>O dinheiro já está na conta. Use na campanha, na casa, no carro ou no que vier. Feliz 2027!</p>
            {expired ? (
              <>
                <p>
                  Seu tempo de jogo acabou, mas o presente fica guardado no personagem. O jogo completo custa <b>{expired}</b>, uma vez só.
                </p>
                <a className="ui-btn ui-btn--gold ui-btn--lg" href="/comprar">
                  <Icon name="play" size={18} /> <span>Voltar a jogar</span>
                </a>
              </>
            ) : (
              <a className="ui-btn ui-btn--gold ui-btn--lg" href={list.length === 1 ? `/jogo/${list[0].year}` : "/jogo"}>
                <Icon name="play" size={18} /> <span>Jogar agora</span>
              </a>
            )}
          </>
        ) : (
          <>
            <span className="giftcard__kicker">Presente de boas festas</span>
            <h1>
              Tem <em>{value}</em> esperando por {waiting.length === 1 ? waiting[0] : "cada personagem seu"}
            </h1>
            <p>
              É dinheiro do jogo: cai na conta do personagem e você usa como quiser, na campanha, na casa ou no carro. Abra até <b>{endsOn}</b>.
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
