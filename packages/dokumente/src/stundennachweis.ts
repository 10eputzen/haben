import { formatDuration, minutesToMillis, type Cents, type Millis } from "@haben/core";
import { texts, type Language } from "./i18n.ts";
import { footerData, renderStundennachweisPdf, templateLabels } from "./pdf.ts";
import type { Buyer, Letterhead, Seller } from "./types.ts";

/*
 * Stundennachweis zu einer Rechnung (#417): die Zeiteinträge, aus denen „Abrechnen“ die Positionen gemacht hat, je
 * Arbeitstag mit Projekt, Tätigkeit und abrechenbarer Dauer, als PDF. Haben hängt ihn beim Festschreiben als Anhang an
 * die Rechnung; die E-Rechnung bleibt unverändert (Anhänge als BG-24 in #1279). Ohne Beträge je Zeile: Die Positionen
 * runden die Menge einmal je Stundensatz (billingPreview in @haben/core), Beträge je Eintrag ergäben in der Summe nicht
 * immer den Rechnungsbetrag. Den Stundensatz zeigt der Nachweis nur, wenn die Einträge verschiedene haben, sonst steht er
 * auf der Rechnung.
 */

export interface TimesheetEntry {
  /** ISO-Datum des Arbeitstags */
  workedOn: string;
  /** Abrechenbare Minuten */
  minutes: number;
  description: string;
  project: string;
  hourlyRateCents: Cents | null;
}

export interface TimesheetDocument extends Letterhead {
  /** Nummer der Rechnung */
  number: string;
  /** Rechnungsdatum (ISO) */
  issueDate: string;
  currency: string;
  language?: Language;
  seller: Seller;
  buyer: Buyer;
  /** Nach Arbeitstag sortiert */
  entries: TimesheetEntry[];
}

const LABELS = {
  de: {
    title: "Stundennachweis",
    invoice: "Zur Rechnung",
    invoiceOf: (number: string, date: string) => `${number} vom ${date}`,
    customer: "Kunde",
    date: "Datum",
    project: "Projekt",
    activity: "Tätigkeit",
    rate: "Stundensatz",
    duration: "Dauer",
    // „Stunden“, nicht „Summe“: neben einem Eurobetrag läse man sonst Geld
    total: "Stunden gesamt",
    totalAt: (rate: string) => `Stunden zu ${rate}`,
    durationWithHours: (duration: string, hours: string) => `${duration} (${hours} Std.)`,
  },
  en: {
    title: "Timesheet",
    invoice: "Relating to invoice",
    invoiceOf: (number: string, date: string) => `${number} of ${date}`,
    customer: "Customer",
    date: "Date",
    project: "Project",
    activity: "Activity",
    rate: "Hourly rate",
    duration: "Duration",
    total: "Total hours",
    totalAt: (rate: string) => `Hours at ${rate}`,
    durationWithHours: (duration: string, hours: string) => `${duration} (${hours} hrs)`,
  },
} as const;

/** Tausendstel Stunden mit höchstens drei Nachkommastellen, wie die Menge der Position: 1667 → "1,667" bzw. "1.667" */
function decimalHours(millis: Millis, language: Language): string {
  return new Intl.NumberFormat(language === "en" ? "en-GB" : "de-DE", { maximumFractionDigits: 3 }).format(millis / 1000);
}

/** Verschiedene Stundensätze der Einträge, aufsteigend; ein Eintrag ohne Satz zählt nicht mit */
function distinctRates(entries: readonly TimesheetEntry[]): Cents[] {
  return [...new Set(entries.flatMap((e) => (e.hourlyRateCents === null ? [] : [e.hourlyRateCents])))].sort((a, b) => a - b);
}

const sum = (entries: readonly TimesheetEntry[]) => entries.reduce((total, e) => total + e.minutes, 0);

/**
 * Menge in Std. wie auf der Rechnung: je Stundensatz einmal gerundet (billingPreview), die Summe aus diesen Mengen. Über
 * alle Minuten gerundet wiche sie bei mehreren Sätzen von der Summe der Positionen ab (2 × 20 Minuten: 0,666 statt 0,667).
 */
function invoicedMillis(entries: readonly TimesheetEntry[]): Millis {
  const byRate = new Map<Cents | null, number>();
  for (const e of entries) byRate.set(e.hourlyRateCents, (byRate.get(e.hourlyRateCents) ?? 0) + e.minutes);
  return [...byRate.values()].reduce((total, minutes) => total + minutesToMillis(minutes), 0);
}

/** Druckfertige Texte für templates/stundennachweis.typ */
export function timesheetPdfData(doc: TimesheetDocument) {
  const language = doc.language ?? "de";
  const t = texts(language, doc.currency);
  const l = LABELS[language];
  const rates = distinctRates(doc.entries);
  const withRate = rates.length > 1;
  const withProject = doc.entries.some((e) => e.project.trim() !== "");
  const first = doc.entries[0]?.workedOn;
  const last = doc.entries.at(-1)?.workedOn;
  // fr: Anteil an der freien Breite, sonst so breit wie der Inhalt. Projekt und Tätigkeit teilen sich die Breite 1 : 2;
  // als auto-Spalte nähme sich ein langes Projekt (bis 200 Zeichen) die Breite und die Tätigkeit liefe über den Satz
  const columns = [
    { label: l.date, fr: null, right: false },
    ...(withProject ? [{ label: l.project, fr: 1, right: false }] : []),
    { label: l.activity, fr: 2, right: false },
    ...(withRate ? [{ label: l.rate, fr: null, right: true }] : []),
    { label: l.duration, fr: null, right: true },
  ];
  const rows = doc.entries.map((e) => [
    t.date(e.workedOn),
    ...(withProject ? [e.project.trim()] : []),
    e.description.trim(),
    ...(withRate ? [e.hourlyRateCents === null ? "–" : t.money(e.hourlyRateCents)] : []),
    formatDuration(e.minutes),
  ]);
  const total = (entries: readonly TimesheetEntry[]) => l.durationWithHours(formatDuration(sum(entries)), decimalHours(invoicedMillis(entries), language));
  const totals = [
    ...(withRate ? rates.map((rate) => ({ label: l.totalAt(t.money(rate)), value: total(doc.entries.filter((e) => e.hourlyRateCents === rate)) })) : []),
    { label: l.total, value: total(doc.entries) },
  ];
  // Ohne Briefpapier gesetzt: Den Fuß blendet footerData nur mit Briefpapier aus, hier muss er also immer stehen
  const { footer, legal, ...eigeneSpalten } = footerData(doc.seller, t, { ...(doc.options ? { options: doc.options } : {}) });
  return {
    docTitle: `${l.title} ${doc.number}`,
    author: doc.seller.name,
    lang: language,
    title: l.title,
    meta: [
      { label: l.invoice, value: l.invoiceOf(doc.number, t.date(doc.issueDate)) },
      { label: l.customer, value: doc.buyer.name },
      ...(first && last ? [{ label: t.servicePeriod, value: first === last ? t.date(first) : t.period(first, last) }] : []),
    ],
    columns,
    rows,
    totals,
    labels: { page: templateLabels(t).page },
    footer,
    // Eigene Fußspalten aus der Beleggestaltung, mit Auszeichnungen und bündigen Werten wie auf der Rechnung
    ...eigeneSpalten,
    legal,
  };
}

/** Zeichen, die in Dateinamen auf einem der üblichen Systeme nicht gehen, etwa „/“ aus einem Nummernformat */
const fileSafe = (value: string) => value.replace(/[\\/:*?"<>|\s]+/g, "-");

/** Stundennachweis als PDF/A-3b mit Dateinamen für den Anhang; ohne Einträge keiner */
export function timesheetPdf(doc: TimesheetDocument): { filename: string; pdf: Uint8Array } | null {
  if (doc.entries.length === 0) return null;
  const l = LABELS[doc.language ?? "de"];
  return {
    filename: `${fileSafe(l.title)}-${fileSafe(doc.number)}.pdf`,
    pdf: renderStundennachweisPdf(timesheetPdfData(doc), doc.issueDate, doc),
  };
}
