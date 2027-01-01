"use client";
import { useEffect, useState } from "react";
import { checkPix, startPix } from "@/app/comprar/actions";
import type { PixCharge } from "@/lib/payments";
import { isFull, PLANS, type Plan } from "@/lib/price";
import { fmtDay } from "@/lib/format";
import { Button } from "./forms";
import { Icon } from "./Icon";

type Phase = "idle" | "creating" | "waiting" | "paid" | "expired";

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Pagamento da assinatura: gera o Pix, mostra o QR Code e o copia e cola, e confere sozinho a cada
 * poucos segundos (com a aba à vista). Caiu o pagamento: agradece e libera o jogo na hora.
 */
export function Checkout({ renew }: { renew: boolean }) {
  const [plan, setPlan] = useState<Plan>("ANUAL");
  const { price, days, label: priceLabel } = PLANS[plan];
  const monthly = PLANS.MENSAL;
  // quanto o anual economiza perto de 12 mensais
  const saving = Math.round((1 - PLANS.ANUAL.price / (monthly.price * 12)) * 100);
  const [phase, setPhase] = useState<Phase>("idle");
  const [charge, setCharge] = useState<PixCharge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [until, setUntil] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const start = async () => {
    setError(null);
    setPhase("creating");
    const r = await startPix(plan).catch(() => ({ ok: false as const, message: "Sem conexão. Tente de novo." }));
    if (!r.ok) {
      setError(r.message);
      setPhase("idle");
      return;
    }
    setCharge(r.charge);
    setNow(Date.now());
    setPhase("waiting");
  };

  // confere o pagamento a cada 4 s (10 s depois de um erro), até cair ou o Pix vencer
  useEffect(() => {
    if (phase !== "waiting" || !charge) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      if (Date.parse(charge.expiresAt) < Date.now()) return setPhase("expired");
      if (document.visibilityState !== "visible") {
        timer = setTimeout(tick, 4_000);
        return;
      }
      const r = await checkPix(charge.id).catch(() => ({ status: "error", paidUntil: null }));
      if (stop) return;
      if (r.status === "approved") {
        setUntil(r.paidUntil);
        setPhase("paid");
        return;
      }
      if (r.status === "rejected" || r.status === "cancelled") {
        setError("O pagamento não foi aprovado. Gere outro Pix.");
        setPhase("idle");
        return;
      }
      timer = setTimeout(tick, r.status === "error" ? 10_000 : 4_000);
    };
    timer = setTimeout(tick, 4_000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [phase, charge]);

  // contagem do vencimento do Pix
  useEffect(() => {
    if (phase !== "waiting") return;
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [phase]);

  const copy = async () => {
    if (!charge) return;
    try {
      await navigator.clipboard.writeText(charge.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_500);
    } catch {
      // sem permissão para a área de transferência: o código continua selecionável na tela
    }
  };

  if (phase === "paid") {
    return (
      <div className="pay__done" role="status">
        <Icon name="check" size={34} />
        <h2>Pagamento confirmado!</h2>
        <p>
          Muito obrigado por apoiar o Domínio Político. É a sua assinatura que mantém os servidores no ar e o jogo crescendo.
          {isFull(until) ? " Sua conta agora tem o jogo completo, sem vencimento." : until ? ` Sua assinatura vale até ${fmtDay(until)}.` : ""}
        </p>
        <a className="ui-btn ui-btn--gold" href="/jogo">
          <Icon name="play" size={16} /> <span>Ir para o jogo</span>
        </a>
      </div>
    );
  }

  if ((phase === "waiting" || phase === "expired") && charge) {
    const left = Date.parse(charge.expiresAt) - now;
    return (
      <div className="pay__card">
        {phase === "expired" ? (
          <p className="pay__err">Este Pix venceu sem pagamento. Gere outro para continuar.</p>
        ) : (
          <div className="pay__qr">
            <img src={`data:image/png;base64,${charge.qr}`} alt={`QR Code do Pix de ${priceLabel}`} width={200} height={200} />
            <div className="pay__copy">
              <b>Pix copia e cola</b>
              <div className="pay__code">{charge.code}</div>
              <Button type="button" tone="gold" icon={copied ? "check" : "copy"} onClick={copy}>
                {copied ? "Copiado!" : "Copiar código"}
              </Button>
              <p className="pay__fine">Abra o app do seu banco, escolha Pix e pague com o QR Code ou com o código copiado.</p>
            </div>
          </div>
        )}
        {phase === "waiting" ? (
          <p className="pay__wait" role="status" aria-live="polite">
            <span className="ui-spinner" aria-hidden="true" /> Esperando o pagamento. Assim que o Pix cair, o jogo libera sozinho (o código vale por mais {mmss(left)}).
          </p>
        ) : (
          <Button type="button" tone="gold" icon="qr" onClick={start}>
            Gerar outro Pix
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="pay__card">
      <div className="plans" role="radiogroup" aria-label="Plano da assinatura">
        <button type="button" role="radio" aria-checked={plan === "ANUAL"} className={`plan${plan === "ANUAL" ? " is-on" : ""}`} onClick={() => setPlan("ANUAL")}>
          <span className="plan__tag">economize {saving}%</span>
          <b>Anual</b>
          <span className="plan__price">{PLANS.ANUAL.label}</span>
          <small>por {PLANS.ANUAL.days} dias de jogo</small>
        </button>
        <button type="button" role="radio" aria-checked={plan === "MENSAL"} className={`plan${plan === "MENSAL" ? " is-on" : ""}`} onClick={() => setPlan("MENSAL")}>
          <b>Mensal</b>
          <span className="plan__price">{monthly.label}</span>
          <small>por {monthly.days} dias de jogo</small>
        </button>
      </div>
      <p className="pay__price">
        <b>{priceLabel}</b>
        <span>por {days} dias de jogo</span>
      </p>
      <Button type="button" tone="gold" size="lg" icon="qr" loading={phase === "creating"} onClick={start} disabled={phase === "creating"}>
        {renew ? `Renovar por mais ${days} dias` : `Pagar ${priceLabel} com Pix`}
      </Button>
      {error && (
        <p className="pay__err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
