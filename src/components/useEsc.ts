import { useEffect, useRef } from "react";

/** Esc fecha a janela aberta. Escuta antes do App, que com Esc voltaria ao menu. */
export function useEsc(ativo: boolean, fechar: () => void) {
  const acao = useRef(fechar);
  acao.current = fechar;
  useEffect(() => {
    if (!ativo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      acao.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ativo]);
}
