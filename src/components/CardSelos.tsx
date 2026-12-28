import { banNoFormato, papeisDa } from "../db/classificacao";
import { useCategoriasManuais } from "../db/categoriasManuais";
import { BAN_LABELS } from "../db/labels";
import { usePontosGenesys } from "../db/genesys";
import type { FormatoDeck } from "../db/legality";
import type { Card } from "../db/types";
import "./selos.css";
import { t } from "../i18n";

/** Classificação por extenso (painel da carta) */
export function PapeisDaCarta({ card }: { card: Card }) {
  useCategoriasManuais();
  const papeis = papeisDa(card);
  if (!papeis.length) return null;
  return (
    <span className="papeis-da-carta">
      {papeis.map((p) => (
        <span key={p.id} className="selo-papel" style={{ background: p.cor }}>
          {p.label}
        </span>
      ))}
    </span>
  );
}

/**
 * Indicações sobre a imagem da carta, como na Buscar Carta: no canto de cima, a banlist do formato
 * (Proibida, Limitada, Semi-Limitada ou Não lançada) ou, no Genesys, os pontos da carta; embaixo, as siglas da classificação
 * (Hand trap, Starter, Extender, Board breaker, Floodgate, Staple, Brick).
 */
export default function CardSelos({ card, formato }: { card: Card; formato: FormatoDeck }) {
  useCategoriasManuais();
  const genesys = usePontosGenesys();
  const ban = banNoFormato(card, formato);
  const pontos = formato === "Genesys" && !ban ? genesys.de(card) : 0;
  const papeis = papeisDa(card);
  return (
    <>
      {ban && (
        <span className={`selo-ban ban-${ban}`} title={ban === "fora" ? t("Não lançada no {0}", [formato]) : t("{0} no {1}", [BAN_LABELS[ban], formato])}>
          {ban === "fora" ? t("Não lançada") : BAN_LABELS[ban]}
        </span>
      )}
      {pontos > 0 && (
        <span className="selo-ban selo-pontos" title={t("{0} pontos no Genesys", [pontos])}>
          {pontos}
        </span>
      )}
      {papeis.length > 0 && (
        <span className="selo-papeis" title={papeis.map((p) => p.label).join(", ")}>
          {papeis.map((p) => (
            <span key={p.id} className="selo-papel" style={{ background: p.cor }}>
              {p.sigla}
            </span>
          ))}
        </span>
      )}
    </>
  );
}
