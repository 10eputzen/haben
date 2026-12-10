import { kleinunternehmerBeiLeistung, type TaxTreatment } from "@haben/core";
import type { Db, Tx } from "../../db/index.ts";
import { kleinunternehmerStand } from "../stammdaten/index.ts";

/**
 * War die Firma am Leistungstag Kleinunternehmer (#2014)? Nur gefragt, wenn sie heute regelbesteuert ist und die Rechnung
 * § 19 UStG wählt: Umsätze vor dem Übergang fallen weiter unter § 19 Abs. 1 (Abschn. 19.7 Abs. 1 Satz 1 UStAE). Sonst
 * undefined, dann prüft `outgoingTaxIssues` wie bisher nach dem Stand heute. Der Stand kommt aus dem Verlauf der
 * Firmendaten samt „Regelbesteuerung ab“ (#2772).
 */
export async function kleinunternehmerAmLeistungstag(
  heute: { kleinunternehmer: boolean },
  rechnung: { taxTreatment: TaxTreatment; issueDate: string; serviceFrom?: string | null; serviceTo?: string | null },
  q: Db | Tx,
): Promise<boolean | undefined> {
  if (heute.kleinunternehmer || rechnung.taxTreatment !== "kleinunternehmer") return undefined;
  return kleinunternehmerBeiLeistung(await kleinunternehmerStand(q), {
    belegdatum: rechnung.issueDate,
    leistungVon: rechnung.serviceFrom,
    leistungBis: rechnung.serviceTo,
  });
}
