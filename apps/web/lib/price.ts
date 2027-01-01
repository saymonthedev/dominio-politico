/**
 * Preço do jogo completo, sem dependências (serve no servidor, nas páginas públicas e no navegador).
 * Desde 01/01/2027: R$ 19,90 por Pix, uma vez só, sem vencimento. Antes era assinatura: R$ 3 (13/11/2026) e
 * depois R$ 3,50 (14/11) por 30 dias, ou R$ 29,90 por 365 dias (19/11). Quem pagou ganhou o jogo completo.
 */
export const PRICE = 19.9;
/** "R$ 19,90", com um espaço que não deixa a linha quebrar entre o R$ e o valor */
export const PRICE_LABEL = `R$\u00a0${PRICE.toFixed(2).replace(".", ",")}`;
/** Teste grátis de conta nova (o banco usa o mesmo valor em trial_start, migração 0032). */
export const TRIAL_MINUTES = 60;
export const TRIAL_LABEL = "1 hora";

/**
 * Jogo completo (01/01/2027, migração 0045): a conta joga sem vencimento. No banco, o "até quando" dela
 * (subscriptions.paid_until) é uma data que não chega.
 */
export const isFull = (until: string | null | undefined): boolean => !!until && Date.parse(until) >= Date.UTC(2200, 0, 1);
/** Quem já tinha pago a assinatura ganhou o jogo completo com esta data (subscriptions.full_at). */
export const FULL_SWAP = Date.parse("2027-01-01T00:00:00-03:00");
