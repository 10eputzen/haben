import { type Bundesland, monatsgrenzen } from "@haben/core";
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { schema, type Db, type Tx } from "../../db/index.ts";
import { berechne, gebuchteAbrechnungen, type Employee } from "../lohn/index.ts";
import type { AbschlussHinweis } from "./abschluss.ts";

type Abrechnung = { year: number; month: number; lockedAt: Date | null; storno: string | null; gebucht: boolean };
const zeitraum = (p: { year: number; month: number }) => p.year * 12 + p.month;

/**
 * Kann „Monat abrechnen“ den Monat rechnen? Derselbe Rechenweg, einschließlich Statusfeststellung und fehlender
 * Jahreswerte; dazu muss die Person im Monat beschäftigt sein.
 */
function rechenbar(e: Employee, year: number, month: number, land: Bundesland | null): { ok: true } | { ok: false; meldung: string } {
  const { erster, letzter } = monatsgrenzen(year, month);
  if (e.eintritt > letzter || (e.austritt && e.austritt < erster)) return { ok: false, meldung: "Im Monat nicht beschäftigt." };
  if (!land) return { ok: false, meldung: "In den Firmendaten fehlt das Bundesland." };
  const r = berechne(e, year, month, land);
  return r.ok ? { ok: true } : { ok: false, meldung: r.meldung };
}

/** Entscheidung in #2120: https://github.com/Speicherstadt/haben/issues/2120#issuecomment-7258177268 */
function hinweiseProPerson(e: Employee, year: number, land: Bundesland | null, slips: Abrechnung[]): AbschlussHinweis[] {
  // Auch stornierte Festschreibungen markieren den Beginn; ein Storno macht frühere Haben-Monate nicht extern.
  const beginn = Math.min(...slips.filter((p) => p.lockedAt).map(zeitraum));
  const fehlend: string[] = [];
  const ungebucht: string[] = [];
  const extern: string[] = [];
  const issues: AbschlussHinweis[] = [];
  const name = `${e.vorname} ${e.nachname}: Lohn ${year}`;
  for (let month = 1; month <= 12; month++) {
    const mm = String(month).padStart(2, "0");
    const vorhanden = slips.filter((p) => p.year === year && p.month === month);
    if (vorhanden.length) {
      const aktuell = vorhanden.filter((p) => !p.storno);
      if (aktuell.length === 0) {
        // Storno ohne Ersatz: sperrt nur, solange Haben den Monat rechnen kann (Entscheidung des Maintainers zu #2100)
        const r = rechenbar(e, year, month, land);
        if (r.ok) fehlend.push(mm);
        else issues.push({ tone: "hinweis", text: `${name}, Monat ${mm}: storniert ohne Ersatz. ${r.meldung} Externe Abrechnung prüfen.` });
      } else if (aktuell.length !== 1 || !aktuell[0]?.lockedAt) fehlend.push(mm);
      else if (!aktuell[0].gebucht) ungebucht.push(mm);
      continue;
    }
    const { erster, letzter } = monatsgrenzen(year, month);
    if (e.eintritt > letzter || (e.austritt && e.austritt < erster)) continue;
    if (zeitraum({ year, month }) < beginn) {
      extern.push(mm);
      continue;
    }
    const r = rechenbar(e, year, month, land);
    if (r.ok) fehlend.push(mm);
    else issues.push({ tone: "hinweis", text: `${name}, Monat ${mm}: ${r.meldung} Externe Abrechnung prüfen.` });
  }
  if (extern.length) {
    issues.unshift({ tone: "hinweis", text: `${name} für Monat ${extern.join(", ")} gilt als extern; die externe Abrechnung ist hier nicht geprüft.` });
  }
  if (fehlend.length) issues.unshift({ tone: "fehler", text: `${name} fehlt oder ist noch nicht endgültig für Monat ${fehlend.join(", ")}.` });
  if (ungebucht.length) {
    issues.unshift({
      tone: "fehler",
      text: `${name} für Monat ${ungebucht.join(", ")} ist festgeschrieben, aber noch nicht gebucht. Lohnabrechnung nachbuchen.`,
    });
  }
  return issues;
}

/** Offene Haben-Abrechnungen sperren; externe und nicht abrechenbare Beschäftigungsmonate bleiben Hinweise. */
export async function lohnAbschlussHinweise(year: number, land: Bundesland | null, q: Db | Tx): Promise<AbschlussHinweis[]> {
  const e = schema.employees;
  const p = schema.payslips;
  const c = schema.payslipCancellations;
  const employees = await q
    .select()
    .from(e)
    .where(
      or(
        and(lte(e.eintritt, `${year}-12-31`), or(isNull(e.austritt), gte(e.austritt, `${year}-01-01`))),
        // Bestehende Entwürfe und Stornos dürfen durch nachträglich geänderte Beschäftigungsdaten nicht verschwinden.
        inArray(e.id, q.select({ id: p.employeeId }).from(p).where(eq(p.year, year))),
      ),
    );
  if (!employees.length) return [];
  const slips = await q
    .select({ id: p.id, employeeId: p.employeeId, year: p.year, month: p.month, lockedAt: p.lockedAt, storno: c.id })
    .from(p)
    .leftJoin(c, eq(c.payslipId, p.id))
    .where(
      and(
        lte(p.year, year),
        inArray(
          p.employeeId,
          employees.map((e) => e.id),
        ),
      ),
    );
  // Altbestand vor der automatischen Lohnbuchung ist festgeschrieben, muss aber vor der Jahressperre nachgebucht werden.
  const gebucht = await gebuchteAbrechnungen(
    slips.map((p) => p.id),
    q,
  );
  return employees.flatMap((e) =>
    hinweiseProPerson(
      e,
      year,
      land,
      slips.filter((p) => p.employeeId === e.id).map((p) => ({ ...p, gebucht: gebucht.has(p.id) })),
    ),
  );
}
