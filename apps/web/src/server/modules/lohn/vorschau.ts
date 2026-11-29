import { LOHN_KONTEN, monatsgrenzen, type Cents, type LohnAnteil, type LohnLauf, type LohnLuecke } from "@haben/core";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema } from "../../db/index.ts";
import { loadCompany } from "../stammdaten/index.ts";
import { gebuchteAbrechnungen, lohnverbindlichkeitSaldo } from "./buchung.ts";
import { hasEmployees } from "./employees.ts";
import { berechne } from "./payroll.ts";

/*
 * Lohn für die Liquiditätsvorschau (#1381): neutrale Daten ohne Namen, die `lohnPosten` in @haben/core zu Posten macht.
 * Bisher nur die Auszahlung an die Beschäftigten (Lohnverbindlichkeit); Lohnsteuer und Beiträge folgen als eigene Teile.
 */

/**
 * Für den Schalter „Lohn in der Liquiditätsvorschau“: `festgeschrieben`, wenn mindestens eine nicht stornierte Abrechnung
 * festgeschrieben ist (dann rechnet die Firma den Lohn in Haben ab); `mitarbeiter`, wenn es welche gibt
 */
export async function lohnStand(): Promise<{ festgeschrieben: boolean; mitarbeiter: boolean }> {
  const [[festgeschrieben], mitarbeiter] = await Promise.all([
    db
      .select({ id: schema.payslips.id })
      .from(schema.payslips)
      .leftJoin(schema.payslipCancellations, eq(schema.payslipCancellations.payslipId, schema.payslips.id))
      .where(and(isNotNull(schema.payslips.lockedAt), isNull(schema.payslipCancellations.id)))
      .limit(1),
    hasEmployees(),
  ]);
  return { festgeschrieben: festgeschrieben !== undefined, mitarbeiter };
}

export interface LohnVorschau {
  /** Saldo der Lohnverbindlichkeit (SKR03 1740, SKR04 3720), Haben − Soll */
  saldo: Cents;
  laeufe: LohnLauf[];
  anteile: LohnAnteil[];
  luecken: LohnLuecke[];
}

const nummer = (jahr: number, monat: number) => jahr * 12 + monat - 1;

/** Jahr und Monat vom Vormonat von `heute` bis zum Monat von `bis` */
function monate(heute: string, bis: string): { jahr: number; monat: number }[] {
  const liste: { jahr: number; monat: number }[] = [];
  const ende = nummer(Number(bis.slice(0, 4)), Number(bis.slice(5, 7)));
  for (let n = nummer(Number(heute.slice(0, 4)), Number(heute.slice(5, 7))) - 1; n <= ende; n++) liste.push({ jahr: Math.floor(n / 12), monat: (n % 12) + 1 });
  return liste;
}

/**
 * Was die Vorschau bis `bis` braucht: alle nicht stornierten Abrechnungen (gebuchte für die Zuordnung des Saldos), die Läufe
 * und für die Monate vom Vormonat bis zum Ende des Horizonts je Beschäftigtem ohne Abrechnung den Betrag aus den
 * Stammdaten. Lässt er sich nicht rechnen (etwa ohne Jahreswerte), gilt die letzte Abrechnung mit dem Monatsgehalt.
 * Welcher Monat in den Horizont fällt, entscheidet erst der Zahltag im Kern.
 */
export async function lohnVorschau(heute: string, bis: string): Promise<LohnVorschau> {
  const company = await loadCompany();
  const konto = LOHN_KONTEN[company.kontenrahmen].verbLohn;
  const saldo = await lohnverbindlichkeitSaldo(db, konto, company.kontenrahmen);
  const [laeufe, abrechnungen, employees] = await Promise.all([
    db.select({ jahr: schema.payrollRuns.year, monat: schema.payrollRuns.month, zahltag: schema.payrollRuns.zahltag }).from(schema.payrollRuns),
    db
      .select({
        id: schema.payslips.id,
        employeeId: schema.payslips.employeeId,
        jahr: schema.payslips.year,
        monat: schema.payslips.month,
        zahltag: schema.payslips.zahltag,
        auszahlung: schema.payslips.auszahlung,
        brutto: schema.payslips.brutto,
        monatsgehalt: sql<number>`(${schema.payslips.mitarbeiter} -> 'lohn' ->> 'monatsgehalt')::integer`.mapWith(Number),
        festgeschrieben: sql<boolean>`${schema.payslips.lockedAt} is not null`,
      })
      .from(schema.payslips)
      .leftJoin(schema.payslipCancellations, eq(schema.payslipCancellations.payslipId, schema.payslips.id))
      .where(isNull(schema.payslipCancellations.id)),
    db.select().from(schema.employees),
  ]);
  const gebucht = await gebuchteAbrechnungen(abrechnungen.filter((a) => a.festgeschrieben).map((a) => a.id));

  const anteile: LohnAnteil[] = abrechnungen.map((a) => ({
    jahr: a.jahr,
    monat: a.monat,
    betrag: a.auszahlung,
    herkunft: gebucht.has(a.id) ? "gebucht" : a.festgeschrieben ? "festgeschrieben" : "entwurf",
    zahltag: a.zahltag,
  }));
  const luecken: LohnLuecke[] = [];
  for (const { jahr, monat } of monate(heute, bis)) {
    const { erster, letzter } = monatsgrenzen(jahr, monat);
    for (const e of employees) {
      if (e.eintritt > letzter || (e.austritt !== null && e.austritt < erster)) continue;
      if (abrechnungen.some((a) => a.employeeId === e.id && a.jahr === jahr && a.monat === monat)) continue;
      if (e.eintritt > erster || (e.austritt !== null && e.austritt < letzter)) {
        luecken.push({ jahr, monat, grund: "teilmonat" });
        continue;
      }
      const r = company.bundesland ? berechne(e, jahr, monat, company.bundesland) : null;
      if (r?.ok) {
        anteile.push({ jahr, monat, betrag: r.auszahlung, herkunft: "gerechnet" });
        continue;
      }
      // Die letzte Abrechnung mit dem regulären Monatsgehalt; eine mit anderem Entgelt (etwa einer Einmalzahlung) nicht
      const letzte = abrechnungen
        .filter((a) => a.employeeId === e.id && a.brutto === a.monatsgehalt && nummer(a.jahr, a.monat) < nummer(jahr, monat))
        .sort((a, b) => nummer(b.jahr, b.monat) - nummer(a.jahr, a.monat))[0];
      if (letzte) anteile.push({ jahr, monat, betrag: letzte.auszahlung, herkunft: "fortgeschrieben" });
      else luecken.push({ jahr, monat, grund: "unbekannt" });
    }
  }
  // Eine Sonderzahlung (mehr als das Monatsgehalt) im selben Monat des Vorjahres kommt womöglich wieder; abgerechnet zählt sie schon
  const sonder = (jahr: number, monat: number) => abrechnungen.some((a) => a.jahr === jahr && a.monat === monat && a.brutto > a.monatsgehalt);
  for (const { jahr, monat } of monate(heute, bis)) {
    if (sonder(jahr - 1, monat) && !sonder(jahr, monat)) luecken.push({ jahr, monat, grund: "sonderzahlung" });
  }
  return { saldo, laeufe, anteile, luecken };
}
