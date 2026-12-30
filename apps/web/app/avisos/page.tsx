import { ContentPage } from "@/components/ContentPage";
import { Icon } from "@/components/Icon";
import { readOptout } from "@/lib/correio";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ title: "Avisos por e-mail", path: "/avisos", description: "Escolha se quer receber novidades e presentes do Domínio Político por e-mail.", index: false });

/** Sair (ou voltar) da lista de avisos por e-mail, pelo link do próprio e-mail. */
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; fim?: string }> }) {
  const { c, fim } = await searchParams;
  const valid = !!readOptout(c);
  const out = fim === "saiu";
  return (
    <ContentPage
      kicker="E-mail"
      title={!valid ? "Este link não vale mais" : out ? "Pronto, você saiu da lista" : fim === "voltou" ? "Você voltou para a lista" : "Sair da lista de avisos?"}
      lede={
        !valid
          ? "Abra o link que veio no fim do último e-mail que você recebeu do jogo."
          : out
            ? "Você não recebe mais novidades e presentes por e-mail. Os e-mails da sua conta, como o de senha nova, continuam chegando quando você pedir."
            : fim === "voltou"
              ? "Quando houver novidade ou presente, avisamos por e-mail. São poucos por ano."
              : "Você deixa de receber novidades e presentes do Domínio Político por e-mail. Os e-mails da sua conta, como o de senha nova, continuam chegando quando você pedir."
      }
    >
      <div className="optout">
        {valid && !out && fim !== "voltou" && (
          <form action={`/api/avisos?c=${encodeURIComponent(c!)}`} method="post">
            <button className="ui-btn ui-btn--primary ui-btn--lg">
              <Icon name="mail" size={18} /> <span>Sair da lista</span>
            </button>
          </form>
        )}
        {valid && out && (
          <form action={`/api/avisos?c=${encodeURIComponent(c!)}&volta=1`} method="post">
            <button className="ui-btn ui-btn--ghost">
              <Icon name="mail" size={18} /> <span>Mudei de ideia: quero receber</span>
            </button>
          </form>
        )}
        <a className="ui-btn ui-btn--ghost" href="/jogo">
          <Icon name="play" size={18} /> <span>Ir para o jogo</span>
        </a>
      </div>
    </ContentPage>
  );
}
