import { useEffect, useSyncExternalStore } from "react";
import { useCardDb } from "./cardStore";
import { idbGet, idbSetMany } from "./idb";
import type { Card } from "./types";
import { fetchGenesysPoints } from "./ygoprodeck";

// Pontos do formato Genesys. A YGOPRODeck publica a lista da Konami, mas só na consulta própria do
// formato, que devolve a base inteira: por isso ela é baixada apenas quando alguém usa o Genesys e fica
// guardada neste aparelho. Até lá (ou sem internet), valem os pontos da camada, que podem ser mais antigos.

const CHAVE = "genesys-v1";
const VALIDADE = 24 * 60 * 60 * 1000;

interface Lista {
  pontos: Record<number, number>;
  consultadaEm: number;
}

let lista: Lista | undefined;
let leitura: Promise<void> | undefined;
let consulta: Promise<void> | undefined;
const ouvintes = new Set<() => void>();
const publicar = (nova: Lista) => {
  lista = nova;
  ouvintes.forEach((f) => f());
};

/** Lê, uma vez por sessão, a lista guardada neste aparelho */
const lerSalva = () =>
  (leitura ??= idbGet<Lista>(CHAVE).then(
    (salva) => {
      if (salva && !lista) publicar(salva);
    },
    () => undefined, // armazenamento indisponível: vale a camada
  ));

/** Consulta a lista atual se a guardada tem mais de um dia */
function atualizar() {
  consulta ??= lerSalva()
    .then(async () => {
      if (lista && Date.now() - lista.consultadaEm < VALIDADE) return;
      const pontos = await fetchGenesysPoints();
      // resposta vazia é falha da fonte: não apaga os pontos que já existem
      if (!Object.keys(pontos).length) return;
      publicar({ pontos, consultadaEm: Date.now() });
      await idbSetMany({ [CHAVE]: lista });
    })
    .catch((e) => console.warn("Pontos do Genesys: consulta indisponível:", e))
    .finally(() => (consulta = undefined));
}

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};

export interface PontosGenesys {
  /** pontos da carta (0 para as que não estão na lista) */
  de: (c: Card) => number;
  /** quando a lista em uso foi consultada; ausente sem lista nenhuma */
  data?: Date;
}

/** Pontos do Genesys; `emUso`: o formato está escolhido na tela, então confere se a lista mudou */
export function usePontosGenesys(emUso = false): PontosGenesys {
  const { extras, overlayDate } = useCardDb();
  const atual = useSyncExternalStore(assinar, () => lista);
  useEffect(() => void (emUso ? atualizar() : lerSalva()), [emUso]);
  const pontos: Record<number, number> = atual?.pontos ?? extras?.genesys ?? {};
  const data = atual ? new Date(atual.consultadaEm) : overlayDate ? new Date(overlayDate) : undefined;
  // a lista pode usar o id de uma arte alternativa
  return { de: (c) => pontos[c.images.find((id) => pontos[id]) ?? c.id] ?? 0, data };
}
