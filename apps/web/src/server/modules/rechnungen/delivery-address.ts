import { plzProblem } from "@haben/core";
import type { DeliveryAddress } from "@haben/dokumente";
import { z } from "zod";

/*
 * Abweichende Lieferanschrift am Beleg (#913, erste Stufe): an Rechnung und Angebot, `null` = wie die Rechnungsanschrift
 * (die des Kunden). Sie wird mit dem Beleg festgeschrieben und geht in Rechnung aus Angebot, Korrektur, Storno und Kopie
 * über; Auftragsbestätigung und Lieferschein zeigen die ihres Angebots bzw. ihrer Rechnung. Im PDF steht sie im Kopfblock,
 * in der E-Rechnung als BT-70 und BG-15. Die Steuer richtet sich weiter nach dem Kunden, nicht nach dem Lieferort.
 * Längen wie am Kontakt; Ort und PLZ sind Pflicht, weil XRechnung sie in BG-15 verlangt (BR-DE-10, BR-DE-11).
 */
export const deliveryAddressSchema = z
  .object({
    name: z.string().trim().min(1, "Empfänger fehlt").max(200),
    adresszusatz: z.string().trim().max(100).optional(),
    strasse: z.string().trim().min(1, "Straße fehlt").max(200),
    plz: z.string().trim().min(1, "PLZ fehlt").max(10),
    ort: z.string().trim().min(1, "Ort fehlt").max(100),
    land: z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/, "Ländercode wie DE"),
  })
  .superRefine((address, ctx) => {
    const problem = plzProblem(address.land, address.plz);
    if (problem) ctx.addIssue({ code: "custom", path: ["plz"], message: problem });
  });

/** Feld für die Schemas von Rechnungs- und Angebotsentwurf */
export const deliveryAddressField = { deliveryAddress: deliveryAddressSchema.nullable().default(null) };

/** Spalte aus der Eingabe, geprüft und getrimmt wie in den Schemas; fehlt sie, gilt die Anschrift des Kunden */
export function deliveryAddressColumn(value: DeliveryAddress | null | undefined): DeliveryAddress | null {
  return value ? deliveryAddressSchema.parse(value) : null;
}

/** Für PDF und E-Rechnung; ohne abweichende Lieferanschrift nichts */
export function documentDeliveryAddress(row: { deliveryAddress: DeliveryAddress | null }): { deliveryAddress?: DeliveryAddress } {
  const address = row.deliveryAddress;
  if (!address) return {};
  const { adresszusatz, ...rest } = address;
  return { deliveryAddress: { ...rest, ...(adresszusatz ? { adresszusatz } : {}) } };
}
