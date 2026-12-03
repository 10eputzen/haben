import {
  formatDecimal,
  formatExchangeRate,
  parseEuro,
  taxOf,
  type AssetKind,
  type AssetMethod,
  type BasisPoints,
  type ExpenseCategory,
  type SelfAssessedTax,
} from "@haben/core";
import { useState } from "react";
import { splitRow, type SplitRowState } from "../../../components/DocumentSplits.tsx";
import { formatVorsteuerAnteil } from "../../../components/VorsteuerAnteil.tsx";
import { inWeitereAngaben } from "../../../components/WeitereAngaben.tsx";
import { betragszeileGespeichert } from "../../../lib/betragszeile.ts";
import { confirmedRateOnLoad, taxRateDate } from "../../../lib/tax-rate-field.ts";
import type { Detail } from "./-beleg-vorschau.tsx";
import { type AmountState, nextRowKey } from "./-beleg-zeile.ts";

// Eingabestand des Belegformulars: Felder, Betragszeilen und Aufteilung (useDocumentForm in -beleg-zustand.ts)

/** Lieferant, Daten, Kategorie, Zahlung, Notiz und Anlage, vorbelegt mit dem gespeicherten Stand */
function useBelegdatenFields(doc: Detail["document"]) {
  const [supplierName, setSupplierName] = useState(doc.supplierName);
  const [supplierUstId, setSupplierUstId] = useState(doc.supplierUstId);
  const [supplierContactId, setSupplierContactId] = useState<string | null>(doc.supplierContactId);
  /** Getippter Name, wenn der Dialog für einen neuen Lieferanten offen ist; null = geschlossen */
  const [newSupplierName, setNewSupplierName] = useState<string | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState(doc.invoiceNumber);
  const [documentDate, setDocumentDate] = useState(doc.documentDate ?? "");
  const [dueDate, setDueDate] = useState(doc.dueDate ?? "");
  // Leistungszeitraum (#693): worauf sich die Leistung bezieht, nicht wann die Rechnung kam
  const [serviceFrom, setServiceFrom] = useState(doc.serviceFrom ?? "");
  const [serviceTo, setServiceTo] = useState(doc.serviceTo ?? "");
  const [category, setCategory] = useState(doc.category ?? "");
  // Eigenes Sachkonto statt des Kontos der Kategorie (#270); leer = das Konto der Kategorie
  const [ownAccountId, setOwnAccountId] = useState(doc.ownAccountId ?? "");
  const [kost1Id, setKost1Id] = useState(doc.kost1Id ?? "");
  const [kost2Id, setKost2Id] = useState(doc.kost2Id ?? "");
  const [payment, setPayment] = useState(doc.payment);
  // Angaben zur Anlage bei Kategorie „anlage“; Vorschläge laut AfA-Tabelle
  const [assetName, setAssetName] = useState(doc.asset?.name ?? "");
  const [assetKind, setAssetKind] = useState<AssetKind>(doc.asset?.kind ?? "edv");
  const [assetMethod, setAssetMethod] = useState<AssetMethod>(doc.asset?.method ?? "digital");
  const [assetYears, setAssetYears] = useState(doc.asset?.usefulLifeMonths ? String(doc.asset.usefulLifeMonths / 12) : "");
  const [note, setNote] = useState(doc.note);
  return {
    supplierName,
    setSupplierName,
    supplierUstId,
    setSupplierUstId,
    supplierContactId,
    setSupplierContactId,
    newSupplierName,
    setNewSupplierName,
    invoiceNumber,
    setInvoiceNumber,
    documentDate,
    setDocumentDate,
    dueDate,
    setDueDate,
    serviceFrom,
    setServiceFrom,
    serviceTo,
    setServiceTo,
    category,
    setCategory,
    ownAccountId,
    setOwnAccountId,
    kost1Id,
    setKost1Id,
    kost2Id,
    setKost2Id,
    payment,
    setPayment,
    assetName,
    setAssetName,
    assetKind,
    setAssetKind,
    assetMethod,
    setAssetMethod,
    assetYears,
    setAssetYears,
    note,
    setNote,
  };
}

/** Privatanteil, Vorsteuer, § 13b und Währung; dazu, ob „Weitere Angaben“ offen stehen */
function useSteuerFields(doc: Detail["document"], issues: Detail["issues"], rates: readonly BasisPoints[]) {
  const [privateShare, setPrivateShare] = useState(doc.privateShare ? String(doc.privateShare) : "");
  // Leer = Firmenvorgabe, sonst wirtschaftlich zugeordneter Anteil mit bis zu zwei Nachkommastellen.
  const [vorsteuerAnteil, setVorsteuerAnteil] = useState(formatVorsteuerAnteil(doc.vorsteuerAnteil));
  // Gutschrift erstattet bereits Bezahltes (#786): die Vorsteuerminderung wartet auf den Ausgleich
  const [erstattetBezahltes, setErstattetBezahltes] = useState(doc.erstattetBezahltes);
  // Der eigene Satz, für den der Haken „Durchschnittssatz eines Land- oder Forstwirts“ (§ 24 UStG, #696) gesetzt ist; ein
  // anderer eigener Satz danach braucht einen neuen (averageRateConfirmed)
  const [confirmedRate, setConfirmedRate] = useState<BasisPoints | null>(() =>
    confirmedRateOnLoad(
      doc.averageTaxRateApplies,
      rates,
      taxRateDate({ documentDate: doc.documentDate ?? "", serviceFrom: doc.serviceFrom ?? "", serviceTo: doc.serviceTo ?? "" }),
    ),
  );
  const [reverseCharge, setReverseCharge] = useState<SelfAssessedTax | null>(doc.reverseCharge ?? null);
  // Teilleistungen je Monat bei § 13b mit EU-Leistung (#2182); geschickt wird es nur, wo es gilt (teilleistungenWaehlbar)
  const [teilleistungen13b, setTeilleistungen13b] = useState(doc.teilleistungen13b);
  const [currency, setCurrency] = useState(doc.currency);
  const [exchangeRate, setExchangeRate] = useState(doc.exchangeRate ? formatExchangeRate(doc.exchangeRate) : "");
  const [exchangeRateDate, setExchangeRateDate] = useState(doc.exchangeRateSource === "ust" ? "" : (doc.exchangeRateDate ?? ""));
  // Der übernommene USt-Kurs beim Öffnen: steht er unverändert im Feld, schickt das Formular keinen Kurs (#2138)
  const [exchangeRateGeladen] = useState(doc.exchangeRateSource === "ust" ? doc.exchangeRate : null);
  // „Weitere Angaben“ stehen offen, wo sie gebraucht werden: bei Fremdwährung (Kurs) und wenn ein Hinweis „Vor dem Buchen“ an
  // einem Feld darin liegt, etwa an der USt-IdNr. beim Erwerb
  const [weitereOffen, setWeitereOffen] = useState(() => doc.currency !== "EUR" || issues.some((issue) => inWeitereAngaben(issue.feld)));
  return {
    privateShare,
    setPrivateShare,
    vorsteuerAnteil,
    setVorsteuerAnteil,
    erstattetBezahltes,
    setErstattetBezahltes,
    confirmedRate,
    setConfirmedRate,
    reverseCharge,
    setReverseCharge,
    teilleistungen13b,
    setTeilleistungen13b,
    currency,
    setCurrency,
    exchangeRate,
    setExchangeRate,
    exchangeRateDate,
    setExchangeRateDate,
    exchangeRateGeladen,
    weitereOffen,
    setWeitereOffen,
  };
}

/** Die Felder des Belegs außer Beträgen und Aufteilung */
export function useDocumentFields(doc: Detail["document"], issues: Detail["issues"], rates: readonly BasisPoints[]) {
  return { ...useBelegdatenFields(doc), ...useSteuerFields(doc, issues, rates) };
}

export type DocumentFields = ReturnType<typeof useDocumentFields>;

/**
 * Die Zeilen der Aufteilung, wie der Beleg sie gespeichert hat. Eine Entnahme trägt ihre Steuer und die Steuer ihres Satzes
 * mit: Sie behält ihre Steuer beim Speichern nur, solange die Steuer des Satzes im Formular dieselbe bleibt
 * (gespeicherteSteuer in DocumentSplits.tsx, #1975); rechnet calculateInitialTax sie neu, verteilt Haben wieder nach Netto.
 * In Fremdwährung geht keine Steuer mit.
 */
export function aufteilungAusDetail({ document: doc, amounts, splits }: Pick<Detail, "document" | "amounts" | "splits">): SplitRowState[] {
  const satzSteuer = (taxRate: number) => (doc.currency === "EUR" ? (amounts.find((a) => a.taxRate === taxRate)?.tax ?? null) : null);
  return splits.map((s) => ({
    ...splitRow(s.category as ExpenseCategory, s.taxRate, formatDecimal(s.net), s.ownAccountId ?? "", s.description ?? "", s.tax, satzSteuer(s.taxRate)),
    ...(s.kost1Id ? { kost1Id: s.kost1Id } : {}),
    ...(s.kost2Id ? { kost2Id: s.kost2Id } : {}),
  }));
}

/** Betragszeilen, Aufteilung und ob etwas ungespeichert ist */
export function useDocumentRows(data: Detail, calculateInitialTax: boolean) {
  const { document: doc, amounts } = data;
  // Bei Fremdwährung stehen in den Zeilen die Beträge laut Beleg; Euro rechnet Haben mit dem Kurs aus
  const [rows, setRows] = useState<AmountState[]>(() =>
    (amounts.length > 0 ? amounts : [{ taxRate: 1900, net: 0, tax: 0, originalNet: null, originalTax: null, vorsteuerAnteil: null }]).map((a) => {
      const net = doc.currency === "EUR" ? a.net : (a.originalNet ?? 0);
      const tax = calculateInitialTax ? taxOf(net, a.taxRate) : doc.currency === "EUR" ? a.tax : (a.originalTax ?? 0);
      return {
        ...betragszeileGespeichert(nextRowKey(), a.taxRate, net, tax, amounts.length === 0),
        vorsteuerAnteil: formatVorsteuerAnteil(a.vorsteuerAnteil),
      };
    }),
  );
  // Aufteilung auf mehrere Kategorien (#271); leer = die Kategorie gilt für den ganzen Beleg
  const [splitRows, setSplitRows] = useState<SplitRowState[]>(() => aufteilungAusDetail(data));
  const splitting = splitRows.length > 0;
  const [dirty, setDirty] = useState(
    () => calculateInitialTax && amounts.some((a, index) => parseEuro(rows[index]!.tax) !== (doc.currency === "EUR" ? a.tax : (a.originalTax ?? 0))),
  );
  return { rows, setRows, splitRows, setSplitRows, splitting, dirty, setDirty };
}
