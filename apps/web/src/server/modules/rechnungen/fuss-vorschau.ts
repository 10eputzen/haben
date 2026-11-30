import { footerValues, type FooterValues } from "@haben/core";
import { footerColumns, legalLines } from "@haben/dokumente";
import { loadCompany } from "../stammdaten/index.ts";
import { sellerFrom } from "./invoice-document.ts";

/**
 * Für die Vorschau der Karte „Fußzeile“ (#1651): die automatische Fußzeile, die Pflichtangaben der Gesellschaft je
 * Angabe und die Werte der Platzhalter für die eigenen Spalten, alles aus dem Verkäufer der Belege, also mit der
 * Abweichende Postanschrift (#923)
 */
export async function footerPreview(): Promise<{ automatic: string[][]; legal: string[]; values: FooterValues }> {
  const seller = sellerFrom(await loadCompany());
  return { automatic: footerColumns(seller), legal: legalLines(seller.legalInfo), values: footerValues(seller) };
}
