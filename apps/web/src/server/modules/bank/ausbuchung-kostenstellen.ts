import {
  ACCOUNTS,
  heutigesKonto,
  istAnlagenabgangKonto,
  istRechnungsErloesKonto,
  paidTaxShares,
  revenueTaxCode,
  verteileErloesabzug,
  type Kontenrahmen,
  type KostenstellenBetrag,
  type TaxCode,
  type TaxTreatment,
} from "@haben/core";
import { and, asc, eq, inArray } from "drizzle-orm";
import { schema, type Tx } from "../../db/index.ts";
import { invoiceTotalsById, kostenstellenAusBelegstand, verrechnetJeGegenrechnung, verrechnungsZeilen } from "../rechnungen/index.ts";
import { offenerTeil } from "./offene-posten.ts";

type Grundlagen = Map<TaxCode | null, Map<string, KostenstellenBetrag>>;

function add(grundlagen: Grundlagen, code: TaxCode | null, { betrag, kost1, kost2 }: KostenstellenBetrag) {
  const teile = grundlagen.get(code) ?? new Map<string, KostenstellenBetrag>();
  const key = JSON.stringify([kost1 ?? null, kost2 ?? null]);
  teile.set(key, { betrag: (teile.get(key)?.betrag ?? 0) + betrag, kost1, kost2 });
  grundlagen.set(code, teile);
}

function anteil(grundlagen: Grundlagen, code: string | null, line: typeof schema.journalLines.$inferSelect) {
  const { credit, debit, kost1, kost2 } = line;
  add(grundlagen, code as TaxCode | null, { betrag: credit - debit, kost1, kost2 });
}

async function erloese(tx: Tx, ids: string[]): Promise<Map<string, Grundlagen>> {
  const { journalEntries: e, journalLines: l } = schema;
  const zeilen = await tx
    .select({ id: e.sourceId, line: l, rahmen: e.kontenrahmen })
    .from(e)
    .innerJoin(l, eq(l.entryId, e.id))
    .where(and(eq(e.sourceType, "invoice"), inArray(e.sourceId, ids)))
    .orderBy(asc(l.taxCode), asc(l.kost1), asc(l.kost2));
  const basis = new Map<string, Grundlagen>();
  for (const { id, line, rahmen } of zeilen) {
    const frame = rahmen as Kontenrahmen;
    const { account } = line;
    if (!(istRechnungsErloesKonto(frame, account) || istAnlagenabgangKonto(frame, account) || account === ACCOUNTS[frame].schadenersatz)) continue;
    const grundlagen = basis.get(id) ?? new Map();
    anteil(grundlagen, line.taxCode, line);
    basis.set(id, grundlagen);
  }
  return basis;
}

async function erloeseMitAbgrenzung(tx: Tx, ids: string[], treatment: TaxTreatment): Promise<Map<string, Grundlagen>> {
  const belege = await kostenstellenAusBelegstand(tx, ids);
  return new Map(
    Array.from(belege, ([id, anteile]) => {
      const grundlagen: Grundlagen = new Map();
      for (const [rate, teile] of anteile) for (const teil of teile) add(grundlagen, revenueTaxCode(rate, treatment), teil);
      return [id, grundlagen];
    }),
  );
}

/** Offene und verrechnete Teile derselben Korrektur pro Satz zusammennehmen, dann den Nettoanteil einmal aufteilen. */
async function zieheKorrekturenAb(
  tx: Tx,
  basis: Grundlagen,
  buchungen: Map<string, Grundlagen>,
  offene: ReadonlyMap<string, number>,
  verrechnete: ReadonlyMap<string, number>,
  treatment: TaxTreatment,
) {
  const ids = [...new Set([...offene.keys(), ...verrechnete.keys()])];
  if (!ids.length) return;
  const summen = await invoiceTotalsById(ids, tx);
  for (const id of ids) {
    const totals = summen.get(id);
    if (!totals) continue;
    const verrechnet = verrechnete.get(id) ?? 0;
    const offen = offene.get(id);
    const offeneAnteile = offen === undefined ? [] : offenerTeil(totals, offen, verrechnet).taxes;
    const verrechneteAnteile = verrechnet ? paidTaxShares(totals, -verrechnet) : [];
    for (const { rate } of totals.taxes) {
      const base = (offeneAnteile.find((a) => a.rate === rate)?.base ?? 0) + (verrechneteAnteile.find((a) => a.rate === rate)?.base ?? 0);
      if (base === 0) continue;
      const code = revenueTaxCode(rate, treatment);
      const teile = [...(buchungen.get(id)?.get(code)?.values() ?? [])];
      const gewichte = teile.map(({ betrag }) => betrag);
      if (gewichte.reduce((a, b) => a + b, 0) === 0) add(basis, code, { betrag: base });
      else {
        const verteilt = verteileErloesabzug(base, gewichte);
        for (const [i, teil] of teile.entries()) add(basis, code, { ...teil, betrag: verteilt[i]! });
      }
    }
  }
}

/** Interne Gewichte für den Nettoabzug. Die Beträge je Steuersatz kommen weiterhin aus dem Steuerweg. */
export async function kostenstellenAusErlosbuchung(
  tx: Tx,
  invoiceId: string,
  treatment: TaxTreatment,
  korrekturen: readonly { id: string; open: number }[],
  abgegrenzt: boolean,
): Promise<Map<TaxCode | null, KostenstellenBetrag[]> | undefined> {
  const offen = new Map(korrekturen.map(({ id, open }) => [id, open]));
  const verrechnet = verrechnetJeGegenrechnung(await verrechnungsZeilen([invoiceId], tx));
  const ids = [...new Set([invoiceId, ...offen.keys(), ...verrechnet.keys()])];
  const buchungen = abgegrenzt ? await erloeseMitAbgrenzung(tx, ids, treatment) : await erloese(tx, ids);
  const basis = buchungen.get(invoiceId);
  if (!basis || ![...buchungen.values()].some((gruppen) => [...gruppen.values()].some((teile) => [...teile.values()].some((t) => t.kost1 || t.kost2)))) return;
  await zieheKorrekturenAb(tx, basis, buchungen, offen, verrechnet, treatment);

  const { journalEntries: e, journalLines: l, writeOffs } = schema;
  const ausbuchungen = await tx
    .select({ line: l, rahmen: e.kontenrahmen })
    .from(writeOffs)
    .innerJoin(e, and(eq(e.sourceType, "ausbuchung"), eq(e.sourceId, writeOffs.id)))
    .innerJoin(l, eq(l.entryId, e.id))
    .where(and(eq(writeOffs.invoiceId, invoiceId), inArray(writeOffs.kind, ["skonto", "forderungsausfall"])));
  for (const { line, rahmen } of ausbuchungen) {
    const frame = rahmen as Kontenrahmen;
    const konten = ACCOUNTS[frame];
    const konto = heutigesKonto(frame, line.account);
    if (konto === konten.skontiGewaehrt || konto === konten.forderungsverluste) anteil(basis, line.taxCode, line);
  }
  return new Map(Array.from(basis, ([code, teile]) => [code, [...teile.values()]]));
}
