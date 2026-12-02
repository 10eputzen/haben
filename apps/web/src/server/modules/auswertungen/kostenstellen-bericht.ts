import {
  addDays,
  ASSET_ACCOUNTS,
  EXPENSE_CATEGORIES,
  istAnlagenabgangKonto,
  istRechnungsErloesKonto,
  postenOf,
  resolveOwnAccount,
  type Kontenrahmen,
} from "@haben/core";
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "../../db/index.ts";
import { listCostCenters, type CostCenterDimension } from "../kostenstellen/index.ts";
import { loadOwnAccountParents } from "../eigene-konten/index.ts";

const KOSTEN_POSTEN = new Set(["materialaufwand", "personalaufwand", "abschreibungen", "sonstigeAufwendungen"]);
const EINTRAEGE_JE_SEITE = 50;

export interface KostenstellenZeitraum {
  von: string;
  bis: string;
  kostenstelle?: string;
  dimension?: CostCenterDimension;
  seite: number;
}

function buchungsart(rahmen: Kontenrahmen, konto: string): "aufwand" | "erloes" | undefined {
  const posten = postenOf(rahmen, konto) ?? "";
  const anlagen = ASSET_ACCOUNTS[rahmen];
  if (posten === "umsatzerloese" || istRechnungsErloesKonto(rahmen, konto) || istAnlagenabgangKonto(rahmen, konto)) return "erloes";
  if (konto === anlagen.restbuchwert || konto === anlagen.restbuchwertGewinn || konto === EXPENSE_CATEGORIES.kfzSteuer[rahmen] || KOSTEN_POSTEN.has(posten)) {
    return "aufwand";
  }
}

/** Aufwendungen und Erlöse je Kostenstelle und Buchungstag, einschließlich Gegenbuchungen. */
export async function kostenstellenBericht({ von, bis, kostenstelle, dimension = "kost1", seite }: KostenstellenZeitraum, q: Db | Tx = db) {
  const l = schema.journalLines;
  const e = schema.journalEntries;
  const spalte = l[dimension];
  const zeitraum = and(gte(e.date, von), lt(e.date, addDays(bis, 1)), ne(e.sourceType, "eroeffnung"));
  const [roh, stammdaten, skr03, skr04] = await Promise.all([
    q
      .select({ kontenrahmen: e.kontenrahmen, konto: l.account, code: spalte, betrag: sql<number>`sum(${l.debit} - ${l.credit})`.mapWith(Number) })
      .from(l)
      .innerJoin(e, eq(e.id, l.entryId))
      .where(zeitraum)
      .groupBy(e.kontenrahmen, l.account, spalte),
    listCostCenters(q),
    loadOwnAccountParents("SKR03", q),
    loadOwnAccountParents("SKR04", q),
  ]);
  const eigeneKonten = { SKR03: skr03, SKR04: skr04 };
  const artVon = (rahmen: Kontenrahmen, konto: string) => buchungsart(rahmen, resolveOwnAccount(rahmen, konto, eigeneKonten[rahmen]));
  const relevante = roh.flatMap((zeile) => {
    const art = artVon(zeile.kontenrahmen, zeile.konto);
    return art ? [{ ...zeile, art }] : [];
  });
  const stamm = new Map(stammdaten.filter((k) => k.dimension === dimension).map((k) => [k.code, k.name]));
  const summen = new Map<string | null, { betrag: number; erloese: number }>([[null, { betrag: 0, erloese: 0 }]]);
  for (const k of stammdaten) if (k.dimension === dimension && !k.archivedAt) summen.set(k.code, { betrag: 0, erloese: 0 });
  for (const { code, betrag, art } of relevante) {
    const summe = summen.get(code) ?? { betrag: 0, erloese: 0 };
    if (art === "erloes") summe.erloese -= betrag;
    else summe.betrag += betrag;
    summen.set(code, summe);
  }
  const gruppen = [...summen]
    .map(([code, summen]) => ({ code, name: code === null ? "Ohne Kostenstelle" : (stamm.get(code) ?? code), ...summen }))
    .sort((a, b) => (a.code ?? "").localeCompare(b.code ?? "", "de"));
  if (kostenstelle === undefined) return { dimension, gruppen, buchungen: [], weitere: false };

  const code = kostenstelle === "" ? null : kostenstelle;
  const passende = relevante.filter((r) => r.code === code);
  const konten = (["SKR03", "SKR04"] as const).flatMap((rahmen) => {
    const nummern = passende.filter((r) => r.kontenrahmen === rahmen).map((r) => r.konto);
    return nummern.length ? [and(eq(e.kontenrahmen, rahmen), inArray(l.account, nummern))] : [];
  });
  if (konten.length === 0) return { dimension, gruppen, buchungen: [], weitere: false };
  const buchungen = await q
    .select({ id: l.id, buchungId: e.id, datum: e.date, text: e.description, rahmen: e.kontenrahmen, konto: l.account, soll: l.debit, haben: l.credit })
    .from(l)
    .innerJoin(e, eq(e.id, l.entryId))
    .where(and(zeitraum, code === null ? isNull(spalte) : eq(spalte, code), or(...konten)))
    .orderBy(desc(e.date), desc(e.createdAt), asc(l.id))
    .limit(EINTRAEGE_JE_SEITE + 1)
    .offset((seite - 1) * EINTRAEGE_JE_SEITE);
  const details = buchungen.slice(0, EINTRAEGE_JE_SEITE).map(({ rahmen, ...zeile }) => {
    const art = artVon(rahmen, zeile.konto)!;
    return { ...zeile, art, betrag: art === "erloes" ? zeile.haben - zeile.soll : zeile.soll - zeile.haben };
  });
  return { dimension, gruppen, buchungen: details, weitere: buchungen.length > EINTRAEGE_JE_SEITE };
}
