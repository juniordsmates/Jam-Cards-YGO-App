import { useEffect, useRef, type ReactNode } from "react";
import { useEsc } from "./useEsc";

type Props = {
  /** nome do painel, para leitores de tela */
  titulo: string;
  /** conteúdo do botão que abre o painel */
  botao: ReactNode;
  className?: string;
  /** borda do botão em que o painel se alinha */
  lado?: "esq" | "dir";
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  children: ReactNode;
};

/** Botão que abre um painel logo abaixo; fecha com Esc ou com um clique fora */
export default function Popover({ titulo, botao, className = "", lado = "esq", aberto, onAberto, children }: Props) {
  const raiz = useRef<HTMLSpanElement>(null);
  useEsc(aberto, () => onAberto(false));
  useEffect(() => {
    if (!aberto) return;
    const onDown = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) onAberto(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [aberto, onAberto]);

  return (
    <span className={`popover ${className}`} ref={raiz}>
      <button className="ghost-btn popover-botao" aria-haspopup="dialog" aria-expanded={aberto} aria-label={titulo} title={titulo} onClick={() => onAberto(!aberto)}>
        {botao}
      </button>
      {aberto && (
        <div className={`popover-painel popover-${lado}`} role="dialog" aria-label={titulo}>
          {children}
        </div>
      )}
    </span>
  );
}
