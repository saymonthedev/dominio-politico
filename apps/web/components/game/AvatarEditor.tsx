"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAvatar, saveFamilyAvatar } from "@/app/jogo/actions";
import { AVATAR_PARTS, avatarCode, parseAvatar, randomAvatar, type AvatarKey, type AvatarSpec } from "@/lib/avatar-code";
import { useModal } from "../a11y";
import { AvatarSvg } from "../Avatar";
import { Button } from "../forms";
import { Icon } from "../Icon";

/** Partes que mudam o desenho: as opções aparecem como miniaturas do próprio avatar. */
const SHAPES = new Set<AvatarKey>(["hair", "facial", "glasses", "top"]);

/** Alguém da família do personagem (o visual fica com a vida de quem joga). */
export interface AvatarRelative {
  id: string;
  name: string;
  /** criança: sem barba nem terno nas opções */
  child?: boolean;
  /** já tem um visual escolhido (dá para voltar ao sorteado) */
  custom?: boolean;
}

/** Botão "Editar visual" e a janela de montar o avatar (só aparência: não gasta tempo nem energia). */
export function AvatarEditor({ year, code, gender = null, relative }: { year: number; code: string; gender?: "F" | "M" | null; relative?: AvatarRelative }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" tone="ghost" size="sm" icon="user" onClick={() => setOpen(true)} aria-label={relative ? `Editar visual de ${relative.name}` : undefined}>
        {relative ? "Visual" : "Editar visual"}
      </Button>
      {open && <AvatarDialog year={year} code={code} gender={gender} relative={relative} onClose={() => setOpen(false)} />}
    </>
  );
}

const GENDERS: Array<{ value: "F" | "M" | null; label: string }> = [
  { value: "F", label: "Mulher" },
  { value: "M", label: "Homem" },
  { value: null, label: "Prefiro não dizer" },
];

function AvatarDialog({ year, code, gender, relative, onClose }: { year: number; code: string; gender: "F" | "M" | null; relative?: AvatarRelative; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [spec, setSpec] = useState<AvatarSpec>(() => parseAvatar(code) ?? parseAvatar(randomAvatar())!);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [who, setWho] = useState<"F" | "M" | null>(gender);
  useModal(box, true, () => !pending && onClose());
  const current = avatarCode(spec);
  const set = (key: AvatarKey, v: number) => setSpec((s) => ({ ...s, [key]: v }));
  const save = (reset = false) =>
    start(async () => {
      setError(null);
      const r = relative ? await saveFamilyAvatar(year, relative.id, reset ? null : current) : await saveAvatar(year, current, who);
      if (!r.ok) return setError(r.message);
      router.refresh();
      onClose();
    });

  return (
    <div className="ui-overlay" onMouseDown={(e) => e.target === e.currentTarget && !pending && onClose()}>
      <div className="ui-dialog avedit" role="dialog" aria-modal="true" aria-labelledby="avedit-title" ref={box}>
        <div className="avedit__head">
          <span className="avedit__preview">
            <AvatarSvg code={current} title={relative ? `Prévia do visual de ${relative.name}` : "Prévia do seu visual"} />
          </span>
          <div>
            <h2 id="avedit-title">{relative ? `Visual de ${relative.name}` : "Seu visual"}</h2>
            <p className="muted small">{relative ? "Só aparência: aparece na sua família e na página política da pessoa, se houver." : "Só aparência: aparece para você e para os outros jogadores, sem mudar nada no jogo."}</p>
            <Button type="button" tone="ghost" size="sm" icon="sparkle" onClick={() => setSpec(parseAvatar(randomAvatar())!)}>
              Sortear
            </Button>
          </div>
        </div>
        {!relative && (
          <fieldset className="avedit__part avedit__gender">
            <legend>Personagem</legend>
            <div className="seg" role="radiogroup" aria-label="Gênero do personagem">
              {GENDERS.map((g) => (
                <button key={g.label} type="button" role="radio" aria-checked={who === g.value} className={who === g.value ? "on" : ""} onClick={() => setWho(g.value)}>
                  {g.label}
                </button>
              ))}
            </div>
            <p className="muted small">Muda como o jogo fala do personagem: {who === "F" ? "eleita, vereadora, cidadã" : who === "M" ? "eleito, vereador, cidadão" : "eleito(a), vereador(a), cidadão(ã)"}.</p>
          </fieldset>
        )}
        <div className="avedit__parts">
          {AVATAR_PARTS.filter((part) => !relative?.child || part.key !== "facial").map((part) => (
            <fieldset key={part.key} className="avedit__part">
              <legend>{part.label}</legend>
              <div className={`avedit__opts${SHAPES.has(part.key) ? " is-shapes" : ""}`}>
                {part.options.map((o, i) => {
                  const on = spec[part.key] === i;
                  return (
                    <button key={i} type="button" className={`avedit__opt${on ? " on" : ""}`} aria-pressed={on} title={o.label} aria-label={o.label} onClick={() => set(part.key, i)}>
                      {SHAPES.has(part.key) ? (
                        <AvatarSvg code={avatarCode({ ...spec, [part.key]: i })} />
                      ) : (
                        <i style={{ background: o.color }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        {error && (
          <p className="avedit__err" role="alert">
            <Icon name="alert" size={14} /> {error}
          </p>
        )}
        <div className="ui-dialog__actions">
          {relative?.custom && (
            <Button type="button" tone="ghost" onClick={() => save(true)} disabled={pending}>
              Voltar ao original
            </Button>
          )}
          <Button type="button" tone="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" tone="gold" icon="check" loading={pending} onClick={() => save()}>
            Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}
