import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
import { schema, type Db, type Tx } from "../../db/index.ts";

/** Vor der Jahressperre muss jeder Beschäftigungsmonat abgerechnet sein; ein Storno ersetzt keine Abrechnung. */
export async function fehlendeLohnmonate(year: number, q: Db | Tx): Promise<string[]> {
  const e = schema.employees;
  const p = schema.payslips;
  const c = schema.payslipCancellations;
  const employees = await q
    .select({ id: e.id, vorname: e.vorname, nachname: e.nachname, eintritt: e.eintritt, austritt: e.austritt })
    .from(e)
    .where(and(lte(e.eintritt, `${year}-12-31`), or(isNull(e.austritt), gte(e.austritt, `${year}-01-01`))));
  if (!employees.length) return [];
  const slips = await q
    .select({ employeeId: p.employeeId, month: p.month, lockedAt: p.lockedAt, storno: c.id })
    .from(p)
    .leftJoin(c, eq(c.payslipId, p.id))
    .where(eq(p.year, year));
  return employees.flatMap((employee) => {
    const fehlend: string[] = [];
    for (let month = 1; month <= 12; month++) {
      const ym = `${year}-${String(month).padStart(2, "0")}`;
      if (ym < employee.eintritt.slice(0, 7) || (employee.austritt && ym > employee.austritt.slice(0, 7))) continue;
      const aktuell = slips.filter((p) => p.employeeId === employee.id && p.month === month && !p.storno);
      if (aktuell.length !== 1 || !aktuell[0]?.lockedAt) fehlend.push(String(month).padStart(2, "0"));
    }
    return fehlend.length
      ? [`${employee.vorname} ${employee.nachname}: Lohn ${year} fehlt oder ist noch nicht endgültig für Monat ${fehlend.join(", ")}.`]
      : [];
  });
}
