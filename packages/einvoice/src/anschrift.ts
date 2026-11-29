import { countryName } from "./format.ts";
import { TEXTS, type Texts } from "./i18n.ts";
import type { Address, Buyer, Seller } from "./types.ts";

/** Anschriften auf den Belegen: Zeilen einer Anschrift, Absenderzeile und Empfängerblock */

export function addressLines(address: Address, t: Texts = TEXTS.de): string[] {
  // Der Adresszusatz (Abteilung, c/o) steht vor der Straße (#914)
  const lines = [...(address.adresszusatz ? [address.adresszusatz] : []), address.strasse, `${address.plz} ${address.ort}`];
  if (address.land.toUpperCase() !== "DE") lines.push(countryName(address.land, t.countryLocale).toUpperCase());
  return lines;
}

/** Kleine Absenderzeile über dem Anschriftfeld; der Adresszusatz der Firma (c/o) steht zwischen Name und Straße (#923) */
export function senderLine(seller: Seller): string {
  return [seller.name, ...(seller.adresszusatz ? [seller.adresszusatz] : []), seller.strasse, `${seller.plz} ${seller.ort}`].join(" · ");
}

/**
 * Empfängerblock aller Belege, eine Zeile je Eintrag: Name des Käufers, bei einem Ansprechpartner „z. Hd. …“ (#424),
 * dann die Anschrift. Die Zeile kommt als Eintrag im Feld `recipient` bei jeder Vorlage an, auch bei eigenen.
 */
export function recipientLines(buyer: Buyer, t: Texts = TEXTS.de): string[] {
  return [buyer.name, ...(buyer.ansprechpartner ? [t.attention(buyer.ansprechpartner.name)] : []), ...addressLines(buyer, t)];
}
