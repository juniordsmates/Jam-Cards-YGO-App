import type { BanStatus, Card } from "./types";

// Legalidade por formato. O campo "formats" da YGOPRODeck é incompleto (ex.: Mitsurugi Prayers
// não lista OCG, mas está na banlist do OCG), então uma carta conta como lançada num formato se
// aparecer em qualquer um destes sinais: formats, data de lançamento ou banlist do formato.

export type GameFormat = "TCG" | "OCG";

/** Formatos com aba própria (Combos); um formato novo entra aqui */
export const FORMATS: GameFormat[] = ["TCG", "OCG"];

/**
 * Formatos do Editor de Deck. O Genesys (https://www.yugioh-card.com/en/genesys/) usa as cartas do TCG
 * sem a banlist: cada carta custa pontos e o deck inteiro tem um teto. Monstros Link e Pêndulo não entram.
 */
export type FormatoDeck = GameFormat | "Genesys";
export const FORMATOS_DECK: FormatoDeck[] = [...FORMATS, "Genesys"];

export function releasedIn(c: Card, format: FormatoDeck): boolean {
  if (format === "OCG") return !!(c.formats?.includes("OCG") || c.ocgDate || c.ban?.ocg);
  return !!(c.formats?.includes("TCG") || c.tcgDate || c.ban?.tcg);
}

/** Situação da carta na lista do formato (no Genesys, só Link e Pêndulo são proibidos) */
export function banIn(c: Card, format: FormatoDeck): BanStatus | undefined {
  if (format === "Genesys") return /link|pendulum/.test(c.frame) ? "Forbidden" : undefined;
  return format === "TCG" ? c.ban?.tcg : c.ban?.ocg;
}

/** Pode ser usada no formato: lançada e não proibida */
export function legalIn(c: Card, format: FormatoDeck): boolean {
  if (c.frame === "skill" || c.frame === "token") return false;
  return releasedIn(c, format) && banIn(c, format) !== "Forbidden";
}

/** Exclusiva de um formato (lançada só nele) */
export function exclusiveTo(c: Card): GameFormat | undefined {
  const tcg = releasedIn(c, "TCG");
  const ocg = releasedIn(c, "OCG");
  if (tcg && !ocg) return "TCG";
  if (ocg && !tcg) return "OCG";
  return undefined;
}
