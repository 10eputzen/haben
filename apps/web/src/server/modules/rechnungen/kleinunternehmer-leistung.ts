import { kleinunternehmerAm, type TaxTreatment } from "@haben/core";
import type { Db, Tx } from "../../db/index.ts";
import { kleinunternehmerStand } from "../stammdaten/index.ts";

/**
 * War die Firma am Leistungstag Kleinunternehmer (#2014)? Nur gefragt, wenn sie heute regelbesteuert ist und die Rechnung
 * § 19 UStG wählt: Umsätze vor dem Übergang fallen weiter unter § 19 Abs. 1 (Abschn. 19.7 Abs. 1 Satz 1 UStAE). Sonst
 * undefined, dann prüft `outgoingTaxIssues` wie bisher nach dem Stand heute. Den Leistungstag bestimmt der Aufrufer
 * (`leistungsdatum`, beim Rechnungsaustausch der des Originals); der Stand kommt aus dem Verlauf der Firmendaten samt
 * „Regelbesteuerung ab“ (#2772).
 */
export async function kleinunternehmerAmLeistungstag(
  heute: { kleinunternehmer: boolean },
  taxTreatment: TaxTreatment,
  leistungstag: string,
  q: Db | Tx,
): Promise<boolean | undefined> {
  if (heute.kleinunternehmer || taxTreatment !== "kleinunternehmer") return undefined;
  return kleinunternehmerAm(await kleinunternehmerStand(q), leistungstag);
}
