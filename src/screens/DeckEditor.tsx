import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent } from "react";
import ScreenShell from "./ScreenShell";
import { initCardDb, useCardDb } from "../db/cardStore";
import { temRecursosAvancados, useConta } from "../db/conta";
import { copiasPorCarta, juntarColecaoDaConta, useColecao } from "../db/colecao";
import { adicionarDesejos } from "../db/listaDesejos";
import {
  avisos,
  contagem,
  criarDeck,
  deckComNome,
  definirOpcoes,
  definirPadrao,
  ehExtra,
  excluirDeck,
  lerDeckList,
  motivoBloqueio,
  motivoParte,
  OPCOES_PADRAO,
  ordenarParte,
  salvarDeck,
  TETO_GENESYS,
  trazerDecksDaConta,
  useDecks,
  type Deck,
  type DeckTemporario,
  type Estoque,
  type OpcoesDeck,
  type Parte,
} from "../db/decks";
import { cardImage } from "../db/images";
import { ATTRIBUTES, kindLabel, levelLabel, MONSTER_CLASSES, MONSTER_RACES, SPELL_TYPES, TRAP_TYPES } from "../db/labels";
import { usePontosGenesys } from "../db/genesys";
import { FORMATOS_DECK, type FormatoDeck } from "../db/legality";
import { EMPTY_FILTERS, searchCards, type Filters, type SortKey } from "../db/search";
import { bilingualName, categoryOf, displayName, type Card } from "../db/types";
import { conquistar } from "../db/minhasConquistas";
import { abrirMenuCarta } from "../components/MenuCarta";
import CardSelos, { PapeisDaCarta } from "../components/CardSelos";
import Popover from "../components/Popover";
import TestarDialog, { type OpcaoTeste } from "../components/TestarDialog";
import { useEsc } from "../components/useEsc";
import { CartaViradaIcon, GearIcon } from "../icons";
import TesteJogo, { type ComboTeste } from "./TesteJogo";
import "./deck-editor.css";
import { t, LOCALE } from "../i18n";
import Lateral from "../components/Lateral";
import BotaoDesejo from "../components/BotaoDesejo";

const POR_PAGINA = 24;
// grade do deck: 10 cartas por linha no Main (4 a 6 linhas, até 60) e as 15 do Extra numa linha só
const COLUNAS_MAIN = 10;
const COLUNAS_EXTRA = 15;
const VAO = 4; // espaço entre as cartas (px)
const PROPORCAO = 86 / 59; // altura / largura da carta
const ESTOQUES: { id: Estoque; label: string }[] = [
  { id: "nao", label: t("Não Aplicar Estoque de Cartas") },
  { id: "todas", label: t("Listar todas as cartas") },
  { id: "possuo", label: t("Listar apenas cartas que possuo") },
];
// Main, Extra e Side (até 15 cartas, com as cópias contando junto com Main e Extra)
const PARTES: { id: Parte; label: string }[] = [
  { id: "main", label: t("Deck") },
  { id: "extra", label: t("Extra") },
  { id: "side", label: t("Side") },
];

const DICA_FORMATO: Record<FormatoDeck, string> = {
  TCG: t("Banlist e lançamentos do TCG"),
  OCG: t("Banlist e lançamentos do OCG"),
  Genesys: t("Sem banlist: até {0} pontos no deck, sem Link e Pêndulo", [TETO_GENESYS]),
};

type Nomeando = { modo: "novo" | "renomear" | "salvarComo"; valor: string } | null;

/** Como o editor abre: direto no Teste de Jogo, num deck e (vindo de Combos) com uma linha */
export interface EditorInicial {
  deckId?: string;
  testar?: boolean;
  combo?: ComboTeste;
  /** deck montado para testar um combo: fica só em memória até o usuário importar */
  temporario?: DeckTemporario;
}

export default function DeckEditor({ onBack, inicial = {} }: { onBack: () => void; inicial?: EditorInicial }) {
  const db = useCardDb();
  const conta = useConta();
  const { decks, padrao } = useDecks();
  const { itens: itensColecao } = useColecao();
  const naColecao = useMemo(() => copiasPorCarta(itensColecao), [itensColecao]);
  const [deckId, setDeckId] = useState<string | undefined>(inicial.deckId ?? padrao ?? decks[0]?.id);
  // cópia de trabalho: as mudanças só vão para os decks salvos em "Salvar"
  const [trabalho, setTrabalho] = useState<Deck | null>(null);
  const [preview, setPreview] = useState<Card | null>(null);
  const [filtros, setFiltros] = useState<Filters>({ ...EMPTY_FILTERS, sort: "name" });
  const [pagina, setPagina] = useState(0);
  const [nomeando, setNomeando] = useState<Nomeando>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  /** painel aberto na linha do nome do deck: opções (engrenagem), avisos ou formato */
  const [painel, setPainel] = useState<"opcoes" | "avisos" | "formato" | null>(null);
  const alternarPainel = (p: NonNullable<typeof painel>) => (abrir: boolean) => {
    setPainel(abrir ? p : null);
    setNomeando(null);
    setConfirmarExclusao(false);
    setImportando(false);
    setDesejoDeck(null);
  };
  // tamanho das cartas do deck: o maior em que Main e Extra cabem inteiros no centro, sem rolar
  const centroRef = useRef<HTMLElement>(null);
  const [cartaPx, setCartaPx] = useState({ main: 60, extra: 50, linhas: 4 });
  // "Importar deck list": painel com arquivo .ydk ou texto/link colado
  const [importando, setImportando] = useState(false);
  const [textoImport, setTextoImport] = useState("");
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  // "Adicionar deck à Lista de Desejos": todas as cartas ou só o que falta na coleção
  const [desejoDeck, setDesejoDeck] = useState<"tudo" | "falta" | null>(null);
  const totalDeck = trabalho ? trabalho.main.length + trabalho.extra.length + trabalho.side.length : 0;
  const adicionarDeckAosDesejos = () => {
    if (!trabalho || !desejoDeck) return;
    const porCarta = new Map<number, number>();
    for (const id of [...trabalho.main, ...trabalho.extra, ...trabalho.side]) porCarta.set(id, (porCarta.get(id) ?? 0) + 1);
    const cartas = [...porCarta].map(([cartaId, n]) => ({ cartaId, quantidade: desejoDeck === "falta" ? n - (naColecao.get(cartaId) ?? 0) : n })).filter((c) => c.quantidade > 0);
    const mudaram = adicionarDesejos(cartas, false);
    setDesejoDeck(null);
    setPainel(null);
    setMensagem({
      tipo: "ok",
      texto: !cartas.length
        ? t("Você já tem todas as cartas deste deck na coleção.")
        : mudaram
          ? t("{0} carta(s) do deck na Lista de Desejos.", [mudaram])
          : t("As cartas deste deck já estavam na Lista de Desejos."),
    });
  };
  const arrastando = useRef<{ id: number; de?: Parte; indice?: number } | null>(null);
  // Teste de Jogo (Solo Mode) com o deck aberto
  const [testando, setTestando] = useState(!!inicial.testar);
  // deck temporário do combo: fica disponível no editor (bloco "Teste do combo") até ser descartado;
  // `importado`: nome com que já foi para Meus decks
  const [temporario, setTemporario] = useState(inicial.temporario);
  const [importado, setImportado] = useState<string | null>(null);
  // o teste aberto é o do combo (deck temporário e Executar combo) ou o do deck aberto no editor
  const [testeCombo, setTesteCombo] = useState(!!inicial.temporario && !!inicial.testar);
  /** Importar Deck: o deck temporário vira um deck em Meus decks, com nome livre (não substitui outro) */
  const importarTemporario = () => {
    if (!temporario) return "";
    let nome = temporario.nome;
    for (let n = 2; deckComNome(nome); n++) nome = `${temporario.nome} (${n})`;
    setDeckId(criarDeck(nome, { main: temporario.main, extra: temporario.extra, side: temporario.side }).id);
    setImportado(nome);
    return nome;
  };
  // Teste Avançado (campo do oponente e Indicações de resposta): Usuário Avançado ou Mentor
  const [avancado, setAvancado] = useState(false);
  const podeAvancado = temRecursosAvancados(conta);
  const [escolhendoTeste, setEscolhendoTeste] = useState(false);
  const abrirTeste = (modo: "simples" | "avancado") => {
    setEscolhendoTeste(false);
    setAvancado(modo === "avancado");
    setTesteCombo(false);
    setTestando(true);
  };
  const deckTeste = testeCombo && temporario ? temporario : trabalho;

  useEffect(() => void initCardDb(), []);
  // com conta: traz os decks salvos nela que ainda não estão neste computador
  useEffect(() => {
    if (conta) void trazerDecksDaConta();
    if (conta) void juntarColecaoDaConta();
  }, [conta]);

  const salvo = decks.find((d) => d.id === deckId) ?? null;
  useEffect(() => {
    if (!deckId && decks[0]) setDeckId(padrao ?? decks[0].id);
  }, [decks, deckId, padrao]);
  useEffect(() => setTrabalho(salvo ? { ...salvo, main: [...salvo.main], extra: [...salvo.extra], side: [...salvo.side] } : null), [salvo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // opções do deck aberto; sem deck salvo na tela (nenhum aberto, ou o teste de um combo), só o formato
  // pode mudar, e vale para esta tela
  const [formatoSolto, setFormatoSolto] = useState<FormatoDeck>(OPCOES_PADRAO.formato);
  const comOpcoes = testando && testeCombo ? null : salvo;
  const opcoes: OpcoesDeck = {
    formato: comOpcoes ? (comOpcoes.formato ?? OPCOES_PADRAO.formato) : formatoSolto,
    estoque: comOpcoes?.estoque ?? OPCOES_PADRAO.estoque,
    naoLancadas: comOpcoes?.naoLancadas ?? OPCOES_PADRAO.naoLancadas,
  };
  const { formato, estoque, naoLancadas } = opcoes;
  const escolherFormato = (f: FormatoDeck) => {
    if (comOpcoes) definirOpcoes(comOpcoes.id, { formato: f });
    else setFormatoSolto(f);
    setPainel(null);
  };
  const genesys = formato === "Genesys";
  const pontos = usePontosGenesys(genesys);
  const [filtroPontos, setFiltroPontos] = useState<"" | "com" | "sem">("");

  const byId = useMemo(() => {
    const m = new Map(db.cards.map((c) => [c.id, c]));
    return m;
  }, [db.cards]);

  // ids de artes alternativas (dos .ydk) → id da carta
  const idCanonico = useMemo(() => {
    const m = new Map<number, number>();
    for (const c of db.cards) for (const img of [c.id, ...c.images]) m.set(img, c.id);
    return (id: number) => m.get(id);
  }, [db.cards]);

  const resultados = useMemo(
    () =>
      // no Genesys não há banlist: o filtro de limite dá lugar ao de pontos
      searchCards(db.cards, genesys ? { ...filtros, ban: "" } : filtros, db.archetypePt).filter(
        (c) =>
          c.frame !== "skill" &&
          c.frame !== "token" &&
          (estoque !== "possuo" || (naColecao.get(c.id) ?? 0) > 0) &&
          (!genesys || !filtroPontos || pontos.de(c) > 0 === (filtroPontos === "com")),
      ),
    // `pontos` é refeito a cada desenho; a lista só muda junto com a data dela
    [db.cards, filtros, db.archetypePt, estoque, naColecao, genesys, filtroPontos, pontos.data?.getTime()], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const paginas = Math.max(1, Math.ceil(resultados.length / POR_PAGINA));
  useEffect(() => setPagina(0), [filtros, filtroPontos, genesys]);

  const alterado = !!trabalho && !!salvo && JSON.stringify([trabalho.main, trabalho.extra, trabalho.side]) !== JSON.stringify([salvo.main, salvo.extra, salvo.side]);
  const avisar = (tipo: "ok" | "erro", texto: string) => setMensagem({ tipo, texto });

  // ---------------------------------------------------------------- edição

  const adicionar = (c: Card, parte?: Parte, indice?: number) => {
    const destino: Parte = parte ?? (ehExtra(c) ? "extra" : "main");
    // sem deck aberto: a primeira carta cria "Novo deck" já com ela
    const deck: Deck = trabalho ?? { id: "", nome: "Novo deck", main: [], extra: [], side: [], atualizadoEm: "" };
    const motivo = motivoBloqueio(deck, c, destino, formato, naoLancadas);
    if (motivo) return avisar("erro", motivo);
    const lista = [...deck[destino]];
    lista.splice(indice ?? lista.length, 0, c.id);
    setMensagem(null);
    if (!trabalho) return setDeckId(criarDeck(t("Novo deck"), { main: [], extra: [], side: [], formato, [destino]: lista }).id);
    setTrabalho({ ...deck, [destino]: lista });
  };

  const remover = (parte: Parte, indice: number) => {
    if (!trabalho) return;
    setTrabalho({ ...trabalho, [parte]: trabalho[parte].filter((_, i) => i !== indice) });
  };

  const mover = (de: Parte, indice: number, para: Parte, destinoIndice?: number) => {
    if (!trabalho) return;
    const id = trabalho[de][indice];
    const c = byId.get(id);
    if (!c) return;
    if (de === para) {
      const lista = trabalho[de].filter((_, i) => i !== indice);
      lista.splice(Math.min(destinoIndice ?? lista.length, lista.length), 0, id);
      return setTrabalho({ ...trabalho, [de]: lista });
    }
    // mover entre partes: a carta sai de uma e precisa caber na outra (as cópias não mudam)
    const semEla = { ...trabalho, [de]: trabalho[de].filter((_, i) => i !== indice) };
    const motivo = motivoParte(semEla, c, para);
    if (motivo) return avisar("erro", motivo);
    const lista = [...semEla[para]];
    lista.splice(destinoIndice ?? lista.length, 0, id);
    setTrabalho({ ...semEla, [para]: lista });
  };

  // ---------------------------------------------------------------- arrastar e soltar

  const arrastar = (id: number, de?: Parte, indice?: number) => (e: DragEvent) => {
    arrastando.current = { id, de, indice };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(id));
  };
  const soltar = (para: Parte, destinoIndice?: number) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const a = arrastando.current;
    arrastando.current = null;
    if (!a) return;
    if (a.de !== undefined && a.indice !== undefined) mover(a.de, a.indice, para, destinoIndice);
    else {
      const c = byId.get(a.id);
      if (c) adicionar(c, para, destinoIndice);
    }
  };
  /** Soltar a carta do deck fora das partes (na busca) a retira do deck */
  const soltarFora = (e: DragEvent) => {
    e.preventDefault();
    const a = arrastando.current;
    arrastando.current = null;
    if (a?.de !== undefined && a.indice !== undefined) remover(a.de, a.indice);
  };

  // ---------------------------------------------------------------- deck

  const confirmarNome = () => {
    if (!nomeando) return;
    const nome = nomeando.valor.trim();
    if (!nome) return;
    const existente = deckComNome(nome, nomeando.modo === "renomear" ? trabalho?.id : undefined);
    setPainel(null);
    if (nomeando.modo === "novo") {
      setNomeando(null);
      return comAlteracoes(() => {
        setDeckId(criarDeck(nome).id);
        setMensagem(existente ? { tipo: "ok", texto: t("Já existe um deck \"{0}\": ele foi aberto.", [existente.nome]) } : null);
      });
    }
    if (nomeando.modo === "salvarComo" && trabalho) {
      setDeckId(criarDeck(nome, { main: trabalho.main, extra: trabalho.extra, side: trabalho.side, formato }).id);
      conquistar("meu_primeiro_deck");
    }
    else if (nomeando.modo === "renomear" && trabalho && existente) {
      // renomear para um nome que já existe: este deck vai por cima do existente
      salvarDeck({ ...existente, main: trabalho.main, extra: trabalho.extra, side: trabalho.side });
      excluirDeck(trabalho.id);
      setDeckId(existente.id);
    } else if (nomeando.modo === "renomear" && trabalho) {
      const d = salvarDeck({ ...(salvo ?? trabalho), nome });
      setTrabalho({ ...trabalho, nome: d.nome });
    }
    if (existente) avisar("ok", t("Salvo por cima do deck \"{0}\", que já existia.", [existente.nome]));
    setNomeando(null);
  };

  const salvar = () => {
    if (!trabalho || !salvo) return;
    setPainel(null);
    // parte do deck salvo: as opções dele e o vínculo com a conta podem ter mudado desde que foi aberto
    salvarDeck({ ...salvo, main: trabalho.main, extra: trabalho.extra, side: trabalho.side });
    conquistar("meu_primeiro_deck");
    avisar("ok", conta ? t("Deck salvo neste computador e na sua conta.") : t("Deck salvo neste computador."));
  };

  /**
   * Importa uma deck list (.ydk ou ydke://) como deck novo, com o nome do arquivo; se já existir um
   * deck com esse nome, salva por cima dele (um deck por nome). O Side vem junto (até 15 cartas).
   */
  const importarDeckList = (texto: string, nomeArquivo?: string) => {
    const { deck, ignorados } = lerDeckList(texto, idCanonico);
    if (!deck.main.length && !deck.extra.length) return avisar("erro", "Nenhuma carta reconhecida. Use um arquivo .ydk (#main, #extra, !side) ou um link ydke://.");
    setPainel(null);
    setImportando(false);
    setTextoImport("");
    comAlteracoes(() => {
      const nome = nomeArquivo?.replace(/\.(ydk|txt)$/i, "").trim() || t("Deck importado");
      const novo = criarDeck(nome, { main: deck.main, extra: deck.extra, side: deck.side.slice(0, 15) });
      conquistar("meu_primeiro_deck");
      setDeckId(novo.id);
      setTrabalho({ ...novo, main: [...novo.main], extra: [...novo.extra], side: [...novo.side] });
      avisar(
        "ok",
        t("Importado \"{0}\": {1} no Main, {2} no Extra e {3} no Side{4}.", [novo.nome, deck.main.length, deck.extra.length, novo.side.length, ignorados ? t(" ({0} cartas não reconhecidas)", [ignorados]) : ""]),
      );
    });
  };
  const lerArquivo = (f?: File | null) => {
    if (f) void f.text().then((t) => importarDeckList(t, f.name));
  };

  // abrir outro deck com alterações não salvas pergunta antes se é para salvar
  const [pendente, setPendente] = useState<(() => void) | null>(null);
  const comAlteracoes = (abrir: () => void) => (alterado ? setPendente(() => abrir) : abrir());
  const responderPendente = (gravar: boolean) => {
    if (gravar) salvar();
    setPendente(null);
    pendente?.();
  };
  useEsc(!!pendente, () => setPendente(null));
  const trocarDeck = (id: string) =>
    comAlteracoes(() => {
      setDeckId(id);
      setMensagem(null);
    });

  // ---------------------------------------------------------------- tamanho das cartas do deck

  const qtdMain = trabalho?.main.length ?? 0;
  useLayoutEffect(() => {
    const centro = centroRef.current;
    if (!centro) return;
    const medir = () => {
      const grade = centro.querySelector<HTMLElement>(".de-main .de-grade");
      const titulo = centro.querySelector<HTMLElement>(".de-cabeca");
      if (!grade) return;
      const linhas = Math.max(4, Math.ceil(qtdMain / COLUNAS_MAIN));
      const largura = grade.clientWidth;
      const estilo = getComputedStyle(centro);
      // fora do centro: espaçamento interno do painel, título, vãos entre os 3 blocos e o respiro de cada bloco
      const altura =
        centro.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom) - (titulo?.offsetHeight ?? 0) - 3 * 10 - 6 * 8;
      let extra = Math.floor((largura - (COLUNAS_EXTRA - 1) * VAO) / COLUNAS_EXTRA);
      let main = Math.floor((largura - (COLUNAS_MAIN - 1) * VAO) / COLUNAS_MAIN);
      // tela larga (três colunas): a altura também limita; no celular (uma coluna), só a largura
      if (window.innerWidth > 1100) {
        // Extra e Side: uma linha cada, com as cartas do mesmo tamanho
        const cabeAltura = (altura - 2 * extra * PROPORCAO - (linhas - 1) * VAO) / linhas / PROPORCAO;
        main = Math.min(main, Math.floor(cabeAltura));
        extra = Math.min(extra, main);
      }
      setCartaPx({ main: Math.max(10, main), extra: Math.max(10, extra), linhas });
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(centro);
    // a linha do nome quebra quando há mensagem ou pouca largura
    const cabeca = centro.querySelector(".de-cabeca");
    if (cabeca) obs.observe(cabeca);
    return () => obs.disconnect();
    // o centro só existe com a base carregada e fora do Teste de Jogo
  }, [qtdMain, trabalho?.id, db.status, testando]);

  // ---------------------------------------------------------------- render

  const ready = db.status === "ready";
  const n = trabalho ? contagem(trabalho.main, byId) : { monster: 0, spell: 0, trap: 0 };
  const listaAvisos = trabalho ? avisos(trabalho, byId, formato, naoLancadas) : [];
  const totalPontos = genesys && trabalho ? [...trabalho.main, ...trabalho.extra, ...trabalho.side].reduce((s, id) => s + (byId.has(id) ? pontos.de(byId.get(id)!) : 0), 0) : 0;
  if (totalPontos > TETO_GENESYS) listaAvisos.unshift(t("Genesys: {0} pontos (máximo {1}).", [totalPontos, TETO_GENESYS]));
  const atualizar = (patch: Partial<Filters>) => setFiltros((f) => ({ ...f, ...patch }));

  // função de desenho (não componente): o React não recria a carta a cada redesenho (hover),
  // o que quebraria arrastos e cliques começados nela
  // estoque (Minha Coleção): no deck, a cópia além das que o usuário possui fica escurecida (conta
  // só a quantidade, somando as raridades; Main antes do Extra); na busca, a carta sem cópia livre
  const possuo = (id: number) => naColecao.get(id) ?? 0;
  const noDeck = (id: number) => (trabalho ? [...trabalho.main, ...trabalho.extra, ...trabalho.side].filter((x) => x === id).length : 0);
  const semEstoque = (id: number, parte?: Parte, indice?: number) => {
    if (estoque === "nao") return false;
    if (!parte || indice === undefined || !trabalho) return possuo(id) - noDeck(id) <= 0;
    const antes = parte === "main" ? trabalho.main.slice(0, indice) : parte === "extra" ? [...trabalho.main, ...trabalho.extra.slice(0, indice)] : [...trabalho.main, ...trabalho.extra, ...trabalho.side.slice(0, indice)];
    return antes.filter((x) => x === id).length >= possuo(id);
  };

  const thumb = (id: number, parte?: Parte, indice?: number, key?: string) => {
    const c = byId.get(id);
    if (!c) return <div key={key} className="de-thumb de-desconhecida">#{id}</div>;
    const faltando = semEstoque(id, parte, indice);
    return (
      <div
        key={key}
        className={`de-thumb ${faltando ? "de-sem-estoque" : ""}`}
        draggable
        onDragStart={arrastar(id, parte, indice)}
        onDragOver={parte ? (e) => e.preventDefault() : undefined}
        onDrop={parte ? soltar(parte, indice) : undefined}
        onMouseEnter={() => setPreview(c)}
        onClick={(e: MouseEvent) => {
          // Shift+clique: na busca, vai para o Side; no deck, troca entre o Side e o Main (ou o Extra)
          if (e.shiftKey) {
            if (!parte) return adicionar(c, "side");
            if (indice !== undefined) return mover(parte, indice, parte === "side" ? (ehExtra(c) ? "extra" : "main") : "side");
          }
          if (parte) setPreview(c);
          else adicionar(c);
        }}
        onContextMenu={(e: MouseEvent) => {
          // menu da carta: a ação do editor (retirar ou adicionar) e "Categorizar"
          e.preventDefault();
          abrirMenuCarta(e.clientX, e.clientY, c.id, [
            parte && indice !== undefined
              ? { label: t("Retirar do deck"), fazer: () => remover(parte, indice) }
              : { label: t("Adicionar ao deck"), fazer: () => adicionar(c) },
            ...(parte && indice !== undefined
              ? [{ label: parte === "side" ? t("Mover para o Deck") : t("Mover para o Side"), fazer: () => mover(parte, indice, parte === "side" ? (ehExtra(c) ? "extra" : "main") : "side") }]
              : [{ label: t("Adicionar ao Side"), fazer: () => adicionar(c, "side") }]),
          ]);
        }}
        title={
          parte
            ? t("{0} — botão direito: retirar, Side ou categorizar; Shift+clique troca com o Side", [bilingualName(c)])
            : t("{0} — clique adiciona ao Deck (ou ao Extra); Shift+clique, ao Side; botão direito: mais opções", [bilingualName(c)])
        }
        data-card-id={c.id}
      >
        <img src={cardImage(c.id, "small")} alt={displayName(c)} loading="lazy" draggable={false} />
        <CardSelos card={c} formato={formato} />
        {estoque !== "nao" && !parte && <span className="selo-possuo">{t("possuo {0}", [possuo(id)])}</span>}
      </div>
    );
  };

  const testes: OpcaoTeste<"simples" | "avancado">[] = [
    { id: "simples", titulo: t("Teste de Combo Manual"), dica: t("Teste de mão e jogadas com o seu deck") },
    {
      id: "avancado",
      titulo: t("Teste Avançado"),
      dica: podeAvancado ? t("Teste com o campo do oponente e as Indicações de resposta") : t("Teste Avançado: disponível para Usuário Avançado ou Mentor"),
      desativada: !podeAvancado,
    },
  ];

  const seletorFormato = (
    <Popover className="de-formato" lado="dir" titulo={t("Formato")} botao={<>{formato} <span aria-hidden>▾</span></>} aberto={painel === "formato"} onAberto={alternarPainel("formato")}>
      <div className="de-formatos" role="radiogroup" aria-label={t("Formato")}>
        {FORMATOS_DECK.map((f) => (
          <button key={f} role="radio" aria-checked={formato === f} className={`ghost-btn ${formato === f ? "active" : ""}`} onClick={() => escolherFormato(f)}>
            <strong>{f}</strong>
            <small>{DICA_FORMATO[f]}</small>
          </button>
        ))}
      </div>
    </Popover>
  );

  const seletorDeck = (
    <select className="de-deck" value={deckId ?? ""} onChange={(e) => trocarDeck(e.target.value)} aria-label={t("Deck")}>
      {!decks.length && <option value="">{t("Nenhum deck")}</option>}
      {decks.map((d) => (
        <option key={d.id} value={d.id}>
          {d.nome}
          {d.id === padrao ? t(" (padrão)") : ""}
        </option>
      ))}
    </select>
  );

  const opcoesDoDeck = (
    <Popover className="de-opcoes" titulo={t("Opções do deck")} botao={<GearIcon />} aberto={painel === "opcoes"} onAberto={alternarPainel("opcoes")}>
      <div className="de-controles">
        {nomeando ? (
          <div className="de-nome">
            <input
              autoFocus
              value={nomeando.valor}
              placeholder={t("Nome do deck")}
              maxLength={80}
              onChange={(e) => setNomeando({ ...nomeando, valor: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && confirmarNome()}
              aria-label={t("Nome do deck")}
            />
            <button className="ghost-btn" onClick={confirmarNome}>
              {t("OK")}</button>
            <button className="ghost-btn" onClick={() => setNomeando(null)}>
              {t("Cancelar")}</button>
          </div>
        ) : (
          <div className="de-botoes">
            <button className="ghost-btn" onClick={() => setNomeando({ modo: "novo", valor: "" })}>{t("Novo")}</button>
            <button className="ghost-btn" disabled={!trabalho} onClick={() => setNomeando({ modo: "renomear", valor: trabalho?.nome ?? "" })}>{t("Renomear")}</button>
            <button className="ghost-btn de-salvar" disabled={!trabalho} onClick={salvar}>
              {t("Salvar{0}", [alterado ? " •" : ""])}
            </button>
            <button className="ghost-btn" disabled={!trabalho} onClick={() => setNomeando({ modo: "salvarComo", valor: `${trabalho?.nome ?? ""} (cópia)` })}>{t("Salvar como")}</button>
            <button className="ghost-btn de-importar" onClick={() => setImportando(!importando)}>{t("Importar deck list")}</button>
            <button className="ghost-btn de-desejo" disabled={!trabalho || !totalDeck} onClick={() => setDesejoDeck(desejoDeck ? null : "tudo")}>{t("♡ Adicionar deck à Lista de Desejos")}</button>
            <button className="ghost-btn" disabled={!trabalho || trabalho.id === padrao} onClick={() => trabalho && definirPadrao(trabalho.id)}>{t("Definir padrão")}</button>
            {confirmarExclusao ? (
              <button
                className="danger-btn"
                onClick={() => {
                  if (trabalho) excluirDeck(trabalho.id);
                  setDeckId(undefined);
                  setPainel(null);
                  setConfirmarExclusao(false);
                }}
              >
                {t("Confirmar exclusão")}</button>
            ) : (
              <button className="ghost-btn" disabled={!trabalho} onClick={() => setConfirmarExclusao(true)}>{t("Excluir")}</button>
            )}
          </div>
        )}
        {desejoDeck && trabalho && (
          <div className="de-painel de-desejo-painel">
            <p className="tags-note">{t("Leva as cartas deste deck, com as quantidades (Main, Extra e Side), para a Lista de Desejos. Carta que já está na lista fica com a quantidade maior.")}</p>
            <label className="respostas-toggle">
              <input type="radio" checked={desejoDeck === "tudo"} onChange={() => setDesejoDeck("tudo")} /> {t("Todas as cartas do deck")}
            </label>
            <label className="respostas-toggle">
              <input type="radio" checked={desejoDeck === "falta"} onChange={() => setDesejoDeck("falta")} /> {t("Só o que falta na Minha Coleção")}
            </label>
            <div className="de-botoes">
              <button className="ghost-btn" onClick={adicionarDeckAosDesejos}>{t("Adicionar deck")}</button>
              <button className="ghost-btn" onClick={() => setDesejoDeck(null)}>{t("Cancelar")}</button>
            </div>
          </div>
        )}
        {importando && (
          <div className="de-painel">
            <label className="ghost-btn de-arquivo">
              {t("Escolher arquivo .ydk")}<input type="file" accept=".ydk,.txt" onChange={(e) => lerArquivo(e.target.files?.[0])} />
            </label>
            <textarea
              rows={4}
              placeholder={"Ou cole o conteúdo do .ydk ou um link ydke://"}
              value={textoImport}
              onChange={(e) => setTextoImport(e.target.value)}
              aria-label={t("Deck list")}
            />
            <button className="ghost-btn" disabled={!textoImport.trim()} onClick={() => importarDeckList(textoImport)}>
              {t("Importar")}</button>
            <p className="tags-note">{t("Vira um deck novo (com o nome do arquivo), com Main, Extra e Side.")}</p>
          </div>
        )}
        <label className="de-opcao">
          {t("Aplicar estoque de cartas")}
          <select className="de-estoque" value={estoque} disabled={!salvo} onChange={(e) => salvo && definirOpcoes(salvo.id, { estoque: e.target.value as Estoque })} title={t("Compara o deck com Minha Coleção")}>
            {ESTOQUES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="de-nao-lancadas" title={t("Aceita cartas que ainda não saíram no formato escolhido. Proibidas, limitadas e semi-limitadas continuam valendo.")}>
          <input type="checkbox" checked={naoLancadas} disabled={!salvo} onChange={(e) => salvo && definirOpcoes(salvo.id, { naoLancadas: e.target.checked })} />
          {t("Desativar limite de cartas não lançadas")}
        </label>
      </div>
    </Popover>
  );

  return (
    <>
      <ScreenShell
      title={testando ? (avancado && podeAvancado ? t("Teste Avançado") : t("Teste de Combo Manual")) : t("Editor de Deck")}
      accent="magenta"
      onBack={onBack}
      actions={
        testando ? (
          seletorFormato
        ) : (
          <button className="ghost-btn de-teste" disabled={!trabalho?.main.length} onClick={() => setEscolhendoTeste(true)} title={t("Testar este deck")}>
            <CartaViradaIcon />
            {t("Teste")}
          </button>
        )
      }
      plain
    >
      {!ready ? (
        <div className="db-loading">
          <span className="spinner" />
          <p>{db.step ?? t("Carregando base de cartas…")}</p>
        </div>
      ) : testando && deckTeste ? (
        <TesteJogo
          nome={deckTeste.nome}
          main={deckTeste.main}
          extra={deckTeste.extra}
          byId={byId}
          formato={formato}
          onFechar={() => setTestando(false)}
          onImportar={testeCombo && temporario && !importado ? importarTemporario : undefined}
          // o combo vem com o deck temporário dele; no teste do deck aberto, não
          combo={testeCombo && temporario ? inicial.combo : undefined}
          avancado={avancado && podeAvancado}
          onModo={setAvancado}
        />
      ) : (
        <div className="deck-editor">
          {/* ---------------- esquerda: carta e controles */}
          <Lateral className="de-left" titulo={t("Carta")}>
            {/* combo testado com deck temporário: volta ao teste dele, importa o deck ou descarta */}
            {temporario && (
              <section className="de-bloco de-combo-teste" aria-label={t("Teste do combo")}>
                <h3 className="de-bloco-titulo">{t("Teste do combo")}</h3>
                <p className="tags-note">
                  {importado
                    ? t("O deck do combo já está em Meus decks como \"{0}\".", [importado])
                    : t("Deck temporário \"{0}\": não fica salvo, a menos que você o importe.", [temporario.nome])}
                </p>
                <div className="de-controles">
                  <button className="ghost-btn" onClick={() => { setTesteCombo(true); setTestando(true); }}>
                    ▶ {t("Voltar ao teste do combo")}</button>
                  {!importado && (
                    <button className="ghost-btn" onClick={() => { const nome = importarTemporario(); setMensagem({ tipo: "ok", texto: t("Deck importado em Meus decks como \"{0}\".", [nome]) }); }}>
                      {t("Importar Deck")}</button>
                  )}
                  <button className="ghost-btn" onClick={() => setTemporario(undefined)}>{t("Descartar")}</button>
                </div>
              </section>
            )}
            {/* apresentação da carta em foco (passar o mouse ou clicar) */}
            <section className="de-bloco de-carta" aria-label={t("Carta")}>
              <div className="de-preview">
                {preview ? (
                  <>
                    <img src={cardImage(preview.id, "full")} alt={displayName(preview)} />
                    <div className="de-preview-texto">
                      <strong>{displayName(preview)}</strong>
                      <small>
                        {kindLabel(preview)}
                        {categoryOf(preview) === "monster" && levelLabel(preview) && ` · ${levelLabel(preview)}`}
                        {categoryOf(preview) === "monster" && t(" · ATK {0}{1}", [preview.atk ?? "?", preview.frame === "link" ? "" : t(" / DEF {0}", [preview.def ?? "?"])])}
                      </small>
                      <PapeisDaCarta card={preview} />
                      <BotaoDesejo cartaId={preview.id} />
                      <p>{preview.descPt ?? preview.desc}</p>
                    </div>
                  </>
                ) : (
                  <p className="tags-note">{t("Passe o mouse sobre uma carta para ver os detalhes.")}</p>
                )}
              </div>
            </section>
          </Lateral>

          {/* ---------------- centro: Main, Side e Extra */}
          <section
            className="de-centro"
            ref={centroRef}
            style={{ "--carta-main": `${cartaPx.main}px`, "--carta-extra": `${cartaPx.extra}px`, "--linhas-main": cartaPx.linhas } as CSSProperties}
          >
            <div className="de-cabeca">
              <div className="de-titulo">
                {seletorDeck}
                {opcoesDoDeck}
                {alterado && <small>{t("· alterações não salvas")}</small>}
                <span className="de-situacao">
                  {genesys && trabalho && (
                    <strong className={`de-pontos ${totalPontos > TETO_GENESYS ? "de-pontos-acima" : ""}`} title={pontos.data && t("Lista de pontos de {0}", [pontos.data.toLocaleDateString(LOCALE)])}>
                      {t("{0} / {1} pontos", [totalPontos, TETO_GENESYS])}
                    </strong>
                  )}
                  {listaAvisos.length > 0 && (
                    <Popover className="de-avisos" lado="dir" titulo={t("Avisos do deck")} botao={<>⚠ {listaAvisos.length}</>} aberto={painel === "avisos"} onAberto={alternarPainel("avisos")}>
                      <ul>
                        {listaAvisos.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </Popover>
                  )}
                  {seletorFormato}
                </span>
              </div>
              {mensagem && <p role="status" className={`de-mensagem ${mensagem.tipo === "erro" ? "db-warning" : "conta-ok"}`}>{mensagem.texto}</p>}
            </div>
            {!trabalho ? (
              <div className="combos-empty">
                <p>{t("Nenhum deck aberto.")}</p>
                <small>{t("Crie um deck em Opções do deck ou simplesmente clique numa carta da busca para começar.")}</small>
              </div>
            ) : (
              <>
                {PARTES.map(({ id: parte, label }) => (
                  <div key={parte} className={`de-parte de-${parte}`} onDragOver={(e) => e.preventDefault()} onDrop={soltar(parte)}>
                    <div className="de-lateral">
                      <span className="de-rotulo">{label}</span>
                      <span className="de-total" title={t("Total")}>{trabalho[parte].length}</span>
                      {parte === "main" && (
                        <>
                          <span className="de-n de-n-monster" title={t("Monstros")}>{n.monster}</span>
                          <span className="de-n de-n-spell" title={t("Magias")}>{n.spell}</span>
                          <span className="de-n de-n-trap" title={t("Armadilhas")}>{n.trap}</span>
                          <button className="link-btn de-ordenar" onClick={() => setTrabalho({ ...trabalho, main: ordenarParte(trabalho.main, byId) })} title={t("Ordenar: monstros, magias, armadilhas")}>
                            {t("A-Z")}</button>
                        </>
                      )}
                    </div>
                    <div className="de-grade">
                      {trabalho[parte].map((id, i) => thumb(id, parte, i, `${parte}-${i}-${id}`))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>

          {/* ---------------- direita: busca */}
          <Lateral lado="dir" className="de-busca" titulo={t("Buscar cartas")} onDragOver={(e) => e.preventDefault()} onDrop={soltarFora}>
            <h3>{t("Busca")}</h3>
            <input placeholder={t("Nome")} value={filtros.inDesc ? "" : filtros.text} onChange={(e) => atualizar({ text: e.target.value, inDesc: false })} aria-label={t("Nome")} />
            <input placeholder={t("Texto da carta")} value={filtros.inDesc ? filtros.text : ""} onChange={(e) => atualizar({ text: e.target.value, inDesc: true })} aria-label={t("Texto da carta")} />
            <div className="de-linha">
              <select value={filtros.category} onChange={(e) => atualizar({ category: e.target.value as Filters["category"], monsterClass: "", spellTrapType: "", race: "", attributes: [] })} aria-label={t("Carta")}>
                <option value="all">{t("Carta: todas")}</option>
                <option value="monster">{t("Monstro")}</option>
                <option value="spell">{t("Magia")}</option>
                <option value="trap">{t("Armadilha")}</option>
              </select>
              {filtros.category === "monster" ? (
                <select value={filtros.monsterClass} onChange={(e) => atualizar({ monsterClass: e.target.value })} aria-label={t("Tipo de monstro")}>
                  <option value="">{t("Tipo: todos")}</option>
                  {MONSTER_CLASSES.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              ) : filtros.category === "spell" || filtros.category === "trap" ? (
                <select value={filtros.spellTrapType} onChange={(e) => atualizar({ spellTrapType: e.target.value })} aria-label={t("Tipo")}>
                  <option value="">{t("Tipo: todos")}</option>
                  {Object.entries(filtros.category === "spell" ? SPELL_TYPES : TRAP_TYPES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              ) : (
                <select disabled aria-label={t("Tipo")}><option>{t("Tipo")}</option></select>
              )}
            </div>
            {filtros.category === "monster" && (
              <div className="de-linha">
                <select value={filtros.race} onChange={(e) => atualizar({ race: e.target.value })} aria-label={t("Tipo do monstro")}>
                  <option value="">{t("Raça: todas")}</option>
                  {Object.entries(MONSTER_RACES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
                <select value={filtros.attributes[0] ?? ""} onChange={(e) => atualizar({ attributes: e.target.value ? [e.target.value] : [] })} aria-label={t("Atributo")}>
                  <option value="">{t("Atributo: todos")}</option>
                  {Object.entries(ATTRIBUTES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
            )}
            {filtros.category === "monster" && (
              <>
                <div className="de-faixa">
                  <input inputMode="numeric" value={filtros.levelMin} onChange={(e) => atualizar({ levelMin: e.target.value })} aria-label={t("Nível mínimo")} />
                  <span>{t("≤ Nível/Rank/Link ≤")}</span>
                  <input inputMode="numeric" value={filtros.levelMax} onChange={(e) => atualizar({ levelMax: e.target.value })} aria-label={t("Nível máximo")} />
                </div>
                <div className="de-faixa">
                  <input inputMode="numeric" value={filtros.atkMin} onChange={(e) => atualizar({ atkMin: e.target.value })} aria-label={t("ATK mínimo")} />
                  <span>{t("≤ ATK ≤")}</span>
                  <input inputMode="numeric" value={filtros.atkMax} onChange={(e) => atualizar({ atkMax: e.target.value })} aria-label={t("ATK máximo")} />
                </div>
                <div className="de-faixa">
                  <input inputMode="numeric" value={filtros.defMin} onChange={(e) => atualizar({ defMin: e.target.value })} aria-label={t("DEF mínima")} />
                  <span>{t("≤ DEF ≤")}</span>
                  <input inputMode="numeric" value={filtros.defMax} onChange={(e) => atualizar({ defMax: e.target.value })} aria-label={t("DEF máxima")} />
                </div>
              </>
            )}
            <div className="de-linha">
              {genesys ? (
                <select value={filtroPontos} onChange={(e) => setFiltroPontos(e.target.value as typeof filtroPontos)} aria-label={t("Pontos")}>
                  <option value="">{t("Pontos: todos")}</option>
                  <option value="com">{t("Com pontos")}</option>
                  <option value="sem">{t("Sem pontos")}</option>
                </select>
              ) : (
                <select value={filtros.ban} onChange={(e) => atualizar({ ban: e.target.value as Filters["ban"] })} aria-label={t("Limite")}>
                  <option value="">{t("Limite: todos")}</option>
                  <option value="Forbidden">{t("Proibida")}</option>
                  <option value="Limited">{t("Limitada")}</option>
                  <option value="Semi-Limited">{t("Semi-limitada")}</option>
                </select>
              )}
              <select value={filtros.sort} onChange={(e) => atualizar({ sort: e.target.value as SortKey })} aria-label={t("Ordem")}>
                <option value="name">{t("Ordem: nome")}</option>
                <option value="popular">{t("Mais populares")}</option>
                <option value="new">{t("Mais recentes")}</option>
                <option value="atk">{t("ATK")}</option>
                <option value="def">{t("DEF")}</option>
                <option value="level">{t("Nível")}</option>
              </select>
            </div>
            <div className="de-paginacao">
              <button className="ghost-btn" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)} aria-label={t("Página anterior")}>◀</button>
              <span>
                {t("{0} / {1} · {2} cartas", [resultados.length ? pagina + 1 : 0, resultados.length ? paginas : 0, resultados.length.toLocaleString(LOCALE)])}</span>
              <button className="ghost-btn" disabled={pagina >= paginas - 1} onClick={() => setPagina((p) => p + 1)} aria-label={t("Próxima página")}>▶</button>
            </div>
            <div className="de-resultados">
              {resultados.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((c) => thumb(c.id, undefined, undefined, String(c.id)))}
            </div>
            <p className="tags-note">{t("Clique adiciona ao Deck (ou ao Extra); Shift+clique, ao Side (até 15 cartas). Arraste para mover; solte aqui para retirar.")}</p>
          </Lateral>
        </div>
      )}
      </ScreenShell>
      {escolhendoTeste && <TestarDialog opcoes={testes} onEscolher={abrirTeste} onCancel={() => setEscolhendoTeste(false)} />}
      {pendente && (
        <div className="overlay" onClick={() => setPendente(null)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="salvar-antes" onClick={(e) => e.stopPropagation()}>
            <p id="salvar-antes">{t("Algumas alterações foram feitas, deseja salvar?")}</p>
            <div className="dialog-actions">
              <button className="ghost-btn" onClick={() => responderPendente(false)}>{t("Não")}</button>
              <button className="ghost-btn de-salvar" autoFocus onClick={() => responderPendente(true)}>{t("Sim")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
