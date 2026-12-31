import { fmtDay, fmtRound } from "@/lib/format";
import { waitingGift } from "@/lib/gift";
import { Icon } from "./Icon";

/** Lembrete do presente que ainda não foi aberto (escolha de mundo, assinatura e painel do jogo). */
export async function GiftNotice() {
  const gift = await waitingGift();
  if (!gift) return null;
  return (
    <a className="giftnote" href="/presente">
      <span className="giftnote__icon" aria-hidden="true">
        <Icon name="gift" size={22} />
      </span>
      <span className="giftnote__text">
        <b>Presente de boas festas: {fmtRound(gift.money)} para o seu personagem</b>
        <span>É dinheiro do jogo. Abra até {fmtDay(gift.endsAt)}.</span>
      </span>
      <span className="giftnote__go">
        Abrir <Icon name="arrow" size={16} />
      </span>
    </a>
  );
}
