import { t } from "../i18n";
import { useEsc } from "./useEsc";

/** Quem começa com a mão do combo no teste contra a IA */
export type QuemTemOCombo = "eu" | "ia" | "ambos";
export type ModoTeste = "manual" | QuemTemOCombo;

export interface OpcaoTeste<M> {
  id: M;
  titulo: string;
  dica: string;
  desativada?: boolean;
}

export const TESTES_DO_COMBO: OpcaoTeste<ModoTeste>[] = [
  { id: "manual", titulo: t("Testar Execução do Combo Manualmente"), dica: t("Abre o Teste de Combo Manual: você move as cartas e segue os passos do combo.") },
  { id: "eu", titulo: t("Teste Contra a IA (Eu Tenho o Combo)"), dica: t("Você começa com a mão do combo no Simulador, e a IA tenta interromper.") },
  { id: "ia", titulo: t("Teste Contra a IA (A IA Tem o Combo)"), dica: t("A IA começa com a mão do combo e tenta executá-lo contra você.") },
  { id: "ambos", titulo: t("Teste Contra a IA (Ambos Temos o Combo)"), dica: t("Os dois começam com a mão do combo; a IA joga primeiro.") },
];

/** Janela "Testar": as formas de testar um combo ou o deck aberto no Editor de Deck */
export default function TestarDialog<M extends string>({ opcoes, onEscolher, onCancel }: { opcoes: OpcaoTeste<M>[]; onEscolher: (m: M) => void; onCancel: () => void }) {
  useEsc(true, onCancel);

  return (
    <div className="overlay" onClick={onCancel}>
      <div className="dialog testar-dialog" role="dialog" aria-modal="true" aria-labelledby="testar-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="testar-title">{t("Testar")}</h2>
        <div className="testar-opcoes">
          {opcoes.map((o, i) => (
            <button key={o.id} className="ghost-btn testar-opcao" disabled={o.desativada} onClick={() => onEscolher(o.id)} autoFocus={i === 0}>
              <strong>{o.titulo}</strong>
              <small>{o.dica}</small>
            </button>
          ))}
        </div>
        <div className="dialog-actions">
          <button className="ghost-btn" onClick={onCancel}>
            {t("Cancelar")}</button>
        </div>
      </div>
    </div>
  );
}
