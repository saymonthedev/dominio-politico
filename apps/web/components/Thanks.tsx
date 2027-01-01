import { Icon } from "./Icon";

/**
 * Agradecimento no lugar do antigo convite para apoiar com Pix: no fim do menu do jogo e na tela de
 * mundos. Para quem tem o jogo completo, agradece a compra; para quem assina, mostra até quando vale.
 */
export function ThanksCard({ variant = "side", until, full = false }: { variant?: "side" | "wide"; until?: string | null; full?: boolean }) {
  const wide = variant === "wide";
  return (
    <aside className={`thanks thanks--${variant}`} aria-label="Obrigado">
      <span className="thanks__icon" aria-hidden="true">
        <Icon name="heart" size={wide ? 20 : 16} />
      </span>
      <span className="thanks__text">
        <b>{until || full ? (wide ? "Obrigado por apoiar o Domínio Político!" : "Obrigado por apoiar o jogo!") : "Obrigado por jogar o Domínio Político!"}</b>
        <span>
          {full
            ? wide
              ? "É quem compra que mantém os servidores no ar e o jogo crescendo, feito por uma pessoa só. Você tem o jogo completo, sem mensalidade e sem vencimento."
              : "Você tem o jogo completo, sem mensalidade e sem vencimento."
            : until
            ? wide
              ? "É a sua assinatura que mantém os servidores no ar e o jogo crescendo, feito por uma pessoa só."
              : "Sua assinatura mantém o jogo no ar."
            : wide
              ? "O jogo é feito por uma pessoa só, e cada partida jogada ajuda ele a crescer."
              : "Cada partida ajuda o jogo a crescer."}
        </span>
        {until && !full && (
          <span>
            Assinatura até {until}. <a href="/comprar">Ver ou renovar</a>
          </span>
        )}
      </span>
    </aside>
  );
}
