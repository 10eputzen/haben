// Saldo eines Zahlungsdienstleisters: Anfangsbestand plus importierte Umsätze danach (#2503)

import type { Cents } from "@haben/core";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { bankDuplicateConfirmedSql } from "../../db/bank-open.ts";
import { db, schema, type Tx } from "../../db/index.ts";
import { today } from "../../today.ts";
import { BankError } from "./bank-error.ts";

export interface DienstleisterSaldo {
  saldo: Cents;
  /** Jüngster Anfangsbestand des Kontos, aus dem Umzug (sevDesk) oder von Hand; null ohne */
  anfangsbestand: { betrag: Cents; stichtag: string } | null;
  /** Ohne Anfangsbestand: Tag des ersten gezählten Umsatzes, denn der Saldo ist nur die Summe seitdem; sonst null */
  seit: string | null;
}

/**
 * Dienstleister nennen beim Import keinen Kontostand. Haben zählt die Umsätze ohne bestätigte Dubletten, mit Anfangsbestand
 * erst die nach dem Stichtag: Der Bestand gilt wie beim Umzug aus sevDesk am Ende des Stichtags (archiv/bank-anfangsbestand.ts).
 */
export async function dienstleisterSaldo(bankAccountId: string): Promise<DienstleisterSaldo> {
  const o = schema.bankOpeningBalances;
  const t = schema.bankTransactions;
  const [anfang] = await db
    .select({ betrag: o.amount, stichtag: o.cutoff })
    .from(o)
    .where(eq(o.bankAccountId, bankAccountId))
    .orderBy(desc(o.createdAt))
    .limit(1);
  const [umsaetze] = await db
    .select({ summe: sql<string>`coalesce(sum(${t.amount}), 0)`, seit: sql<string | null>`min(${t.bookingDate})::text` })
    .from(t)
    .where(and(eq(t.bankAccountId, bankAccountId), sql`not ${bankDuplicateConfirmedSql}`, anfang ? sql`${t.bookingDate} > ${anfang.stichtag}` : undefined));
  return {
    saldo: (anfang?.betrag ?? 0) + Number(umsaetze?.summe ?? 0),
    anfangsbestand: anfang ?? null,
    seit: anfang ? null : (umsaetze?.seit ?? null),
  };
}

export const anfangsbestandSchema = z.object({
  stichtag: z.iso.date("Stichtag ungültig"),
  /** Cent, auch negativ */
  betrag: z.number().int().refine(Number.isSafeInteger, "Betrag ungültig"),
});

/**
 * Anfangsbestand eines Dienstleisters von Hand, in der Transaktion von „Name und Zweck“. Die Tabelle nimmt nur Nachträge
 * an, der jüngste gilt; ein unveränderter Stand legt keine Zeile an. Keine Buchung: Bei GmbH und UG bleibt die Eröffnung
 * eine eigene Buchung.
 */
export async function anfangsbestandEintragen(tx: Tx, actor: string, bankAccountId: string, data: z.output<typeof anfangsbestandSchema>): Promise<void> {
  if (data.stichtag > today()) throw new BankError("Der Stichtag liegt in der Zukunft.");
  const o = schema.bankOpeningBalances;
  const [bisher] = await tx
    .select({ betrag: o.amount, stichtag: o.cutoff })
    .from(o)
    .where(eq(o.bankAccountId, bankAccountId))
    .orderBy(desc(o.createdAt))
    .limit(1);
  if (bisher?.betrag === data.betrag && bisher.stichtag === data.stichtag) return;
  await tx.insert(o).values({ bankAccountId, cutoff: data.stichtag, amount: data.betrag, kind: "set", source: "eingabe", decidedBy: actor });
}
