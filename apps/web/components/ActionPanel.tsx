"use client";
import { useEffect, useRef, useState } from "react";
import type { ActionView } from "@/lib/actions-view";
import { useModal } from "./a11y";
import { Button, Select, TextField } from "./forms";
import { Icon } from "./Icon";
import { DeltaChips, useGameAction } from "./game/ActionFx";

/** Ícone próprio de cada ação; sem entrada, vale o da categoria. */
const ACTION_ICON: Record<string, string> = {
  trabalhar: "briefcase", evento_local: "home", voluntariado: "users", artigo: "newspaper", reuniao_partidaria: "flag", conversar: "users",
  candidatar_conselho: "shield", renunciar_conselho: "logout", pedir_cargo_confianca: "briefcase", deixar_cargo_confianca: "logout",
  renunciar_mandato: "logout", transferir_domicilio: "map",
  responder_convite_secretaria: "landmark", deixar_secretaria: "logout", investir_orcamento: "coins",
  curso: "book", pedir_filiacao: "flag", responder_convite: "mail", desfiliar: "logout", militancia: "megaphone", aproximar_faccao: "sliders",
  contribuir_partido: "coins", pre_candidatura: "ballot", comicio: "megaphone", lancar_proposta: "file", mobilizacao_regional: "map",
  contratar_equipe: "briefcase", preparar_debate: "users", impulsionar_boato: "alert", votar_projeto: "ballot", apresentar_projeto: "file",
  destinar_emenda: "coins", fiscalizar_governo: "eye", lancar_politica: "trending", abrir_cpi: "gavel", investigar: "search", denunciar: "shield",
  vazar_imprensa: "newspaper", responder_oferta: "alert", contratar_defesa: "scale", colaborar: "key", nota_publica: "megaphone",
  investigar_partido: "search", denunciar_partido: "shield", rachadinha: "coins", funcionario_fantasma: "user", desviar_cota: "file",
  nomear_parentes: "users", cobrar_propina: "coins", fraudar_licitacao: "file", desviar_verba: "landmark", desviar_emenda: "coins",
  vender_influencia: "key", buscar_caixa_dois: "coins", comprar_votos: "ballot", usar_maquina: "landmark", gastar_por_fora: "coins",
  pagar_mesada: "coins", lancar_laranjas: "users", desviar_fundo: "flag", lavar_dinheiro: "coins", obstruir_investigacao: "trash",
  encerrar_esquema: "x", fundar_partido: "flag", coletar_assinaturas: "file", mobilizar_voluntarios: "users", desistir_fundacao: "x",
  filiar_meu_partido: "flag", decidir_filiacao: "check", convidar_filiacao: "mail", pegar_emprestimo: "coins", quitar_divida: "check",
  indicar_candidato: "ballot", retirar_indicacao: "x", repassar_fundo: "coins",
  pesquisa_cenario: "chart", acompanhar_cidade: "landmark", palanque: "megaphone", declarar_apoio: "heart",
  // descanso e lazer
  academia: "zap", jogar_bola: "users", caminhada: "map", pedalar: "map", dia_familia: "home", lancar_familiar: "users", campanha_familiar: "megaphone", doar_campanha: "coins", passar_bastao: "arrow", viagem_fds: "globe", terapia: "user", folga: "clock",
  hobby: "book", churrasco_vizinhos: "users", checkup: "shield",
  // bens
  alugar_imovel: "home", comprar_imovel: "key", vender_imovel: "coins", morar_familia: "home", sair_de_casa: "alert", comprar_carro: "briefcase",
  vender_carro: "coins", quitar_financiamento: "check",
  // gestão de escândalos
  crise_silencio: "eye", crise_voltar: "megaphone", crise_entrevista: "chat", crise_aliado: "users", crise_pauta: "newspaper",
  // comando do partido
  reuniao_executiva: "users", campanha_filiacao: "flag", formacao_militancia: "book", nomear_dirigente: "plus", afastar_dirigente: "x",
  processo_expulsao: "gavel", orientar_bancada: "ballot", indicar_nome_partido: "star", negociar_alianca: "users",
  reunir_grupo_partido: "users", conversar_filiado: "chat", visitar_liderancas: "pin", pedir_nomeacao_estado: "plus", retirar_nome_chapa: "x",
  // pauta da Casa, emendas, obras e o governador nas cidades
  articular_votos: "users", comandar_pauta: "calendar", solicitar_emenda: "coins", responder_pedido_emenda: "mail", propor_obra: "home",
  visita_oficial: "pin", reuniao_prefeitos: "users", anunciar_investimento: "coins",
  // a pasta no governo
  programa_pasta: "flag", projeto_pasta: "file", agenda_pasta: "briefcase", verba_pasta: "coins",
};

const CAT: Record<string, { icon: string; label: string; cls: string }> = {
  BASE: { icon: "users", label: "Base", cls: "" },
  PARTIDO: { icon: "flag", label: "Partido", cls: "" },
  CAMPANHA: { icon: "megaphone", label: "Campanha", cls: "camp" },
  MANDATO: { icon: "landmark", label: "Mandato", cls: "" },
  INVESTIGACAO: { icon: "search", label: "Investigação", cls: "" },
  ESQUEMA: { icon: "key", label: "Esquema", cls: "crime" },
  MEU_PARTIDO: { icon: "flag", label: "Meu partido", cls: "camp" },
  FINANCAS: { icon: "coins", label: "Finanças", cls: "" },
  VIDA: { icon: "zap", label: "Vida", cls: "" },
  BENS: { icon: "home", label: "Bens", cls: "" },
  COMANDO: { icon: "flag", label: "Comando", cls: "camp" },
  CRISE: { icon: "alert", label: "Escândalo", cls: "" },
  PASTA: { icon: "briefcase", label: "Pasta", cls: "" },
};
const brl = (v: number) => `R$ ${v.toLocaleString("pt-BR")}`;
/** Ações de saída, sem volta: vão para o fim da lista, com botão discreto. */
const EXIT = new Set(["aposentar", "desfiliar", "desistir_fundacao", "deixar_secretaria"]);

function ConfirmDialog({ title, text, onCancel, onConfirm, pending }: { title: string; text: string; onCancel: () => void; onConfirm: () => void; pending: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // em ação irreversível, o foco começa em "Cancelar"
  useModal(box, true, () => !pending && onCancel(), { initial: "[data-cancel]" });
  return (
    <div className="ui-overlay" onMouseDown={(e) => e.target === e.currentTarget && !pending && onCancel()}>
      <div className="ui-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" ref={box}>
        <span className="ui-dialog__icon">
          <Icon name="alert" size={24} />
        </span>
        <h2 id="confirm-title">{title}?</h2>
        <p id="confirm-text">{text}</p>
        <div className="ui-dialog__actions">
          <Button type="button" tone="ghost" onClick={onCancel} data-cancel="">
            Cancelar
          </Button>
          <Button type="button" tone="danger" loading={pending} onClick={onConfirm}>
            Confirmar
          </Button>
        </div>
      </div>
    </div>
  );
}

function ActionCard({ year, a }: { year: number; a: ActionView }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<Record<string, string> | null>(null);
  /** o que já foi escolhido nos campos de que outros dependem (o tema, para mostrar os lados dele) */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const { run: exec, pending, locked: waiting, phrase, result, clear } = useGameAction(year, a.category);
  const locked = !!a.reason;
  const needsForm = a.params.length > 0;
  const run = (params: Record<string, string>) =>
    exec(a.id, params, a.label, (r) => {
      if (r.ok) setOpen(false);
      setAsking(null);
    });
  const attempt = (params: Record<string, string>) => (a.confirm ? setAsking(params) : run(params));
  // o resultado fica no cartão por alguns segundos e some sozinho
  useEffect(() => {
    if (!result || pending) return;
    const t = setTimeout(clear, result.ok ? 3400 : 4500);
    return () => clearTimeout(t);
  }, [result, pending, clear]);
  const state = pending ? " is-running" : result ? (result.ok ? " is-done" : " is-failed") : "";
  return (
    <article className={`acard${locked ? " is-locked" : ""}${open ? " is-open" : ""}${state}`} aria-busy={pending || undefined}>
      {pending && <span className="acard__progress" aria-hidden="true" />}
      {result?.ok && result.deltas && result.deltas.length > 0 && <DeltaChips deltas={result.deltas} float />}
      <div className="acard__top">
        <span className={`acard__icon ${CAT[a.category]?.cls ?? ""}`} aria-hidden="true">
          <Icon name={ACTION_ICON[a.id] ?? CAT[a.category]?.icon ?? "flag"} size={18} />
        </span>
        <div className="acard__title">
          <b>{a.label}</b>
          <div className="acard__chips">
            {a.energy > 0 && (
              <span className="cost-chip" title={`${a.energy} de energia`}>
                <Icon name="zap" size={12} /> {a.energy}
                <span className="cost-chip__unit"> de energia</span>
              </span>
            )}
            {!!a.cost && <span className="cost-chip">{brl(a.cost)}</span>}
            {a.crime && <span className="cost-chip cost-chip--crime">ilegal · {a.crime.sphere}</span>}
          </div>
        </div>
      </div>
      {pending ? (
        <p className="acard__status" role="status">
          <span className="acard__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span key={phrase} className="acard__phrase">{phrase}</span>
        </p>
      ) : result ? (
        <p className={`acard__result ${result.ok ? "ok" : "err"}`} role="status">
          <Icon name={result.ok ? "check" : "alert"} size={15} /> {result.message}
        </p>
      ) : (
        <p className="acard__desc">{a.description}</p>
      )}
      {a.crime && (
        <p className="acard__law">
          <Icon name="scale" size={13} /> {a.crime.law}
        </p>
      )}
      {locked ? (
        <div className="acard__lock">
          <Icon name="lock" size={14} /> {a.reason}
        </div>
      ) : !needsForm ? (
        <Button tone={a.confirm ? "danger" : "primary"} size="sm" icon="play" loading={pending} disabled={waiting} title={waiting ? "Espere a ação em andamento terminar" : undefined} onClick={() => attempt({})}>
          Fazer agora
        </Button>
      ) : !open ? (
        <Button tone="primary" size="sm" icon="sliders" onClick={() => setOpen(true)}>
          Escolher e fazer
        </Button>
      ) : (
        <form
          className="acard__form"
          noValidate
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const params: Record<string, string> = {};
            // os campos vão com prefixo (o navegador não reconhece e não oferece preenchimento)
            for (const [k, v] of new FormData(e.currentTarget).entries()) if (typeof v === "string" && v !== "") params[k.replace(/^f_/, "")] = v;
            attempt(params);
          }}
        >
          {a.params.map((p) =>
            p.dependsOn ? (
              <Select
                key={p.name}
                name={`f_${p.name}`}
                label={p.label}
                options={p.dependsOn.options[picked[p.dependsOn.param] ?? ""] ?? []}
                optional={p.optional}
                placeholder={picked[p.dependsOn.param] ? "Escolha…" : "Escolha o tema primeiro"}
                emptyText="Escolha o tema primeiro"
                hint={picked[p.dependsOn.param] ? undefined : p.dependsOn.hint}
              />
            ) : p.options ? (
              <Select
                key={p.name}
                name={`f_${p.name}`}
                label={p.label}
                options={p.options}
                optional={p.optional}
                onChange={(v) => setPicked((cur) => ({ ...cur, [p.name]: v }))}
              />
            ) : (
              <TextField key={p.name} name={`f_${p.name}`} label={p.label} optional={p.optional} inputMode={p.type === "number" ? "numeric" : undefined} maxLength={p.name === "ementa" ? 160 : 90} />
            ),
          )}
          <div className="acard__formactions">
            <Button type="button" tone="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" tone="gold" size="sm" icon="play" loading={pending} disabled={waiting} title={waiting ? "Espere a ação em andamento terminar" : undefined}>
              Fazer
            </Button>
          </div>
        </form>
      )}
      {asking && a.confirm && <ConfirmDialog title={a.label} text={a.confirm} pending={pending} onCancel={() => setAsking(null)} onConfirm={() => run(asking)} />}
    </article>
  );
}

/** Ações disponíveis do personagem em cartões; as bloqueadas ficam agrupadas no fim, com o motivo. */
export function ActionPanel({ year, actions, empty }: { year: number; actions: ActionView[]; empty?: string }) {
  const [showLocked, setShowLocked] = useState(false);
  if (!actions.length) return <div className="gempty"><span className="gempty__text">{empty ?? "Nenhuma ação nesta categoria."}</span></div>;
  // sair do partido, desistir da fundação ou encerrar a carreira ficam no fim da lista
  const ready = actions.filter((a) => !a.reason).sort((a, b) => Number(EXIT.has(a.id)) - Number(EXIT.has(b.id)));
  const locked = actions.filter((a) => a.reason);
  return (
    <div className="actions2">
      {ready.length > 0 ? (
        <div className="agrid">
          {ready.map((a) => (
            <ActionCard key={a.id} year={year} a={a} />
          ))}
        </div>
      ) : (
        <div className="gempty">
          <span className="gempty__text">{empty ?? "Nenhuma ação disponível agora."}</span>
        </div>
      )}
      {locked.length > 0 && (
        <div className="alocked">
          <button type="button" className="alocked__toggle" aria-expanded={showLocked} onClick={() => setShowLocked((v) => !v)}>
            <Icon name="lock" size={15} /> {locked.length} {locked.length === 1 ? "ação bloqueada" : "ações bloqueadas"} por enquanto
            <Icon name="chevron" size={16} className={showLocked ? "rot" : ""} />
          </button>
          {showLocked && (
            <div className="agrid">
              {locked.map((a) => (
                <ActionCard key={a.id} year={year} a={a} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
