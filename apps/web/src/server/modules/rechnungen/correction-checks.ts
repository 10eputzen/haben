import { cancellationProblem, formatEuro, formatRate, type BasisPoints } from "@haben/core";
import { and, eq } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "../../db/index.ts";
import { today } from "../../today.ts";
import { deductedElsewhere } from "./advance-deductions.ts";
import { listInvoices, type Invoice } from "./invoices.ts";
import { korrekturAusGesamtstand } from "./korrektur-gesamtstand.ts";
import { invoiceEntgeltWrittenOff } from "./zahlungsstand.ts";

/* Was gegen Storno oder Korrektur einer Rechnung spricht; geprüft beim Anlegen und beim Festschreiben */

/** Was gegen Storno oder Korrektur einer Rechnung spricht; null = in Ordnung */
export async function originalProblem(original: Invoice, q: Db | Tx = db, of?: Invoice): Promise<string | null> {
  if (original.lexofficeVoucherId) {
    const [source] = await q
      .select({ source: schema.lexofficeVouchers.source })
      .from(schema.lexofficeVouchers)
      .where(eq(schema.lexofficeVouchers.id, original.lexofficeVoucherId));
    if (source?.source === "import")
      return "Diese Rechnung wurde mit fremden Originalbuchungen übernommen. Eine Korrektur muss zuerst mit diesen abgestimmt werden.";
  }
  const [storno] = await q
    .select({ id: schema.invoices.id })
    .from(schema.invoices)
    .where(and(eq(schema.invoices.correctsId, original.id), eq(schema.invoices.kind, "storno"), eq(schema.invoices.status, "final")))
    .limit(1);
  const deductedIn = (await deductedElsewhere([original.id], null, q)).get(original.id) ?? null;
  // Das Storno einer Korrektur entsteht nur zusammen mit dem Storno ihrer Rechnung (cancelInvoice)
  const kinds = of?.kind === "storno" ? (["rechnung", "korrektur"] as const) : (["rechnung"] as const);
  return cancellationProblem(original, { cancelled: Boolean(storno), deductedIn }, kinds);
}

/**
 * Mehrere Korrekturen zusammen mindern eine Rechnung höchstens bis auf 0. Gerechnet wird das Netto in der Währung der
 * Rechnung: Die Steuer folgt daraus (Gesamtstand, #2079), der Euro-Betrag rundet je Beleg; das Netto entscheidet. Je
 * Steuersatz gilt die Grenze ebenso, in Euro für Netto und Steuer.
 *
 * Ist ein Teil als Skonto oder Forderungsausfall ausgebucht, mindern sie höchstens bis auf diesen Teil (#2121): Die
 * Ausbuchung hat Entgelt und Umsatzsteuer dafür schon gemindert (§ 17 Abs. 1 und Abs. 2 Nr. 1 UStG), eine Korrektur
 * minderte dasselbe Entgelt ein zweites Mal und stünde als Guthaben offen, für das kein Geld geflossen ist. Verglichen
 * wird je Steuersatz in Euro, Netto und Steuer, mit den Anteilen der Ausbuchung: Mindert eine Korrektur nur einen Satz,
 * reicht ein Rest über alle Sätze nicht. Eine Kursdifferenz mindert kein Entgelt und zählt nicht.
 */
export async function reductionProblem(invoice: Invoice, original: Invoice, q: Db | Tx = db): Promise<string | null> {
  if (invoice.kind !== "korrektur") return null;
  const rest = await gesamtstand(invoice, q);
  if (rest.netto < 0) return "Die Korrekturen mindern die Rechnung unter 0";
  // Je Satz ebenso: Entgelt und Steuer eines Satzes, den die Korrektur mindert, höchstens bis auf 0 (§ 17 Abs. 1 UStG).
  // Nicht bei der Schlussrechnung: Ihre Sätze stehen nach dem Abzug der Abschläge, ein Satz kann schon negativ sein.
  const unterNull =
    original.variant === "schluss" ? undefined : [...rest.jeSatz].find(([rate, stand]) => rest.mindert.has(rate) && (stand.base < 0 || stand.tax < 0));
  if (unterNull) return `Die Korrekturen mindern die Rechnung zu ${formatRate(unterNull[0] as BasisPoints)} unter 0`;
  const ausgebucht = await invoiceEntgeltWrittenOff(original.id, q);
  // Alle Sätze aus Gesamtstand und Ausbuchung: Ein Satz ohne Anteil darf ebenfalls nicht unter 0 fallen
  const saetze = new Set([...rest.jeSatz.keys(), ...ausgebucht.shares.map((anteil) => anteil.rate)]);
  const unterAusgebucht = [...saetze].some((rate) => {
    const stand = rest.jeSatz.get(rate) ?? { base: 0, tax: 0 };
    const anteil = ausgebucht.shares.find((a) => a.rate === rate) ?? { base: 0, tax: 0 };
    return stand.base < anteil.base || stand.tax < anteil.tax;
  });
  if (ausgebucht.amount > 0 && unterAusgebucht) {
    return `${formatEuro(ausgebucht.amount)} sind als Skonto oder Forderungsausfall ausgebucht; die Korrekturen dürfen die Rechnung je Steuersatz höchstens bis auf den ausgebuchten Teil mindern. Hebe sonst zuerst die Ausbuchung auf, ein Skonto zu einer Zahlung im Bankabgleich mit deren Zuordnung, zu einer Bareinnahme mit deren Storno im Kassenbuch`;
  }
  return rest.netto === 0 ? aufgehobenProblem(original, q) : null;
}

/**
 * Eine Korrektur, die eine noch unbezahlte Rechnung genau aufhebt, ist ein Storno (#877, #2037). Das wird schon beim
 * Festschreiben abgewiesen, weil der Beleg danach versiegelt ist und nur noch ein Storno der Rechnung hilft.
 *
 * Aufgehoben ist die Rechnung, wenn das Netto von Rechnung und allen Korrekturen in der Währung der Rechnung 0 ergibt;
 * Steuer und Brutto in dieser Währung sind dann ebenfalls 0, weil die Korrektur ihre Steuer aus dem Gesamtstand rechnet
 * (#2079).
 * „Nichts bezahlt" heißt offener Rest gleich Rechnungsbetrag, gelesen auf der festgeschriebenen Rechnung (`invoiceOpen`
 * liefert für einen Entwurf 0); Verrechnungen zählen als Zahlung, ebenso eine als bereits bezahlt ausgestellte Rechnung,
 * deren Zahlung erst der Bankabgleich zuordnet. Skonto und Forderungsausfall kommen hier nicht an: Bei Netto 0 bliebe
 * weniger als der ausgebuchte Teil stehen, das weist reductionProblem vorher ab.
 * Eine Schlussrechnung zieht immer Abschläge ab: Die Korrektur ihres ganzen Rests lässt den Abschlag als Entgelt stehen,
 * erst ein Storno gibt ihn wieder frei. Sie ist deshalb keine Aufhebung der Leistung.
 */
async function aufgehobenProblem(original: Invoice, q: Db | Tx): Promise<string | null> {
  if (original.variant === "schluss" || original.paymentMethod === "bereits_bezahlt") return null;
  const [offen] = await listInvoices(today(), original.id, q);
  if (offen?.open !== original.gross) return null;
  return "Diese Korrektur hebt die ganze Rechnung auf. Das ist ein Storno: storniere die Rechnung, statt die Korrektur festzuschreiben";
}

/**
 * Gesamtstand von Rechnung, festgeschriebenen Korrekturen und dieser Korrektur: Netto in der Währung der Rechnung,
 * Netto und Steuer je Satz in Euro, dazu die Sätze, die diese Korrektur mindert. Die Korrektur zählt mit den Steuerzeilen, die das Festschreiben jetzt rechnet, nicht mit den beim
 * Speichern gerechneten: Ist seither eine andere Korrektur festgeschrieben, weichen diese um Rundungscent ab (#2079).
 */
async function gesamtstand(invoice: Invoice, q: Db | Tx): Promise<{ netto: number; jeSatz: Map<number, { base: number; tax: number }>; mindert: Set<number> }> {
  const { basis, taxes } = await korrekturAusGesamtstand(q, invoice);
  const jeSatz = new Map<number, { base: number; tax: number }>();
  for (const t of [...basis.euro, ...taxes]) {
    const bisher = jeSatz.get(t.rate) ?? { base: 0, tax: 0 };
    jeSatz.set(t.rate, { base: bisher.base + t.base, tax: bisher.tax + t.tax });
  }
  const netto = [...basis.document.map((t) => t.base), ...taxes.map((t) => t.originalBase ?? t.base)].reduce((s, n) => s + n, 0);
  const mindert = new Set(taxes.filter((t) => t.base < 0 || t.tax < 0).map((t) => t.rate));
  return { netto, jeSatz, mindert };
}
