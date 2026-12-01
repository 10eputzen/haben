import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../test-db.ts";

/*
 * Probe zur Datenmigration der Dauerbelege (#1975): Vorlagen aus der Zeit vor den Positionen, mit Privatanteil in Prozent
 * und Zeilen ohne Kategorie. Nach der Umstellung legt der Lauf denselben Beleg an wie vorher, mit gleichen Positionen,
 * gleicher Buchung und gleicher Kz 66. Die erwarteten Werte hat der Lauf vor der Umstellung für genau diese Vorlagen
 * angelegt und gebucht (main 30a61f8, je SKR03 und SKR04, Ist und Soll gleich).
 */

const VORLAGEN = [
  {
    name: "A Telefon 40 %",
    category: "telefon",
    share: 40,
    kleinbetrag: false,
    amounts: [
      { taxRate: 1900, net: 4_213, tax: 800 },
      { taxRate: 700, net: 1_000, tax: 70 },
    ],
  },
  { name: "B Internet 25 %", category: "internet", share: 25, kleinbetrag: false, amounts: [{ taxRate: 1900, net: 4_000, tax: 760 }] },
  { name: "C ganz privat", category: "telefon", share: 100, kleinbetrag: false, amounts: [{ taxRate: 1900, net: 1_000, tax: 190 }] },
  { name: "D ein Cent", category: "telefon", share: 99, kleinbetrag: false, amounts: [{ taxRate: 1900, net: 1, tax: 0 }] },
  {
    name: "E leerer Satz",
    category: "sonstiges",
    share: 33,
    kleinbetrag: false,
    amounts: [
      { taxRate: 1900, net: 5_001, tax: 950 },
      { taxRate: 700, net: 0, tax: 0 },
    ],
  },
  {
    name: "F ohne Anteil",
    category: "telefon",
    share: 0,
    kleinbetrag: false,
    amounts: [
      { taxRate: 700, net: 1_000, tax: 70 },
      { taxRate: 1900, net: 2_000, tax: 380 },
    ],
  },
  { name: "G Kleinbetrag", category: "telefon", share: 40, kleinbetrag: true, amounts: [{ taxRate: 1900, net: 10_000, tax: 1_900 }] },
  { name: "H ohne Satz", category: "telefon", share: 0, kleinbetrag: false, amounts: [{ taxRate: 0, net: 2_500, tax: 0 }] },
] as const;

/**
 * Was der Lauf vor der Umstellung anlegte: Positionen [Kategorie, Satz, Netto, Steuer] und den Saldo je Konto nach dem
 * Buchen. Gegenrechnung A: Aufwand 25,28 € + 6,00 €, Vorsteuer 4,80 € + 0,42 €, Entnahme brutto 24,33 €, zusammen 60,83 € =
 * Brutto. C und D: die betriebliche Position bleibt ohne Betrag stehen, alles ist Entnahme.
 */
const VORHER: Record<
  (typeof VORLAGEN)[number]["name"],
  { positionen: [string, number, number, number][]; SKR03: Record<string, number>; SKR04: Record<string, number> }
> = {
  "A Telefon 40 %": {
    positionen: [
      ["telefon", 1900, 2528, 480],
      ["privatentnahme", 1900, 1685, 320],
      ["telefon", 700, 600, 42],
      ["privatentnahme", 700, 400, 28],
    ],
    SKR03: { "1571": 42, "1576": 480, "1600": -6083, "1800": 2433, "4920": 3128 },
    SKR04: { "1401": 42, "1406": 480, "2100": 2433, "3300": -6083, "6805": 3128 },
  },
  "B Internet 25 %": {
    positionen: [
      ["internet", 1900, 3000, 570],
      ["privatentnahme", 1900, 1000, 190],
    ],
    SKR03: { "1576": 570, "1600": -4760, "1800": 1190, "4925": 3000 },
    SKR04: { "1406": 570, "2100": 1190, "3300": -4760, "6810": 3000 },
  },
  "C ganz privat": {
    positionen: [
      ["telefon", 1900, 0, 0],
      ["privatentnahme", 1900, 1000, 190],
    ],
    SKR03: { "1600": -1190, "1800": 1190 },
    SKR04: { "2100": 1190, "3300": -1190 },
  },
  "D ein Cent": {
    positionen: [
      ["telefon", 1900, 0, 0],
      ["privatentnahme", 1900, 1, 0],
    ],
    SKR03: { "1600": -1, "1800": 1 },
    SKR04: { "2100": 1, "3300": -1 },
  },
  "E leerer Satz": {
    positionen: [
      ["sonstiges", 1900, 3351, 636],
      ["privatentnahme", 1900, 1650, 314],
    ],
    SKR03: { "1576": 636, "1600": -5951, "1800": 1964, "4900": 3351 },
    SKR04: { "1406": 636, "2100": 1964, "3300": -5951, "6300": 3351 },
  },
  "F ohne Anteil": {
    positionen: [
      ["telefon", 1900, 2000, 380],
      ["telefon", 700, 1000, 70],
    ],
    SKR03: { "1571": 70, "1576": 380, "1600": -3450, "4920": 3000 },
    SKR04: { "1401": 70, "1406": 380, "3300": -3450, "6805": 3000 },
  },
  "G Kleinbetrag": {
    positionen: [
      ["telefon", 1900, 6000, 1140],
      ["privatentnahme", 1900, 4000, 760],
    ],
    SKR03: { "1576": 1140, "1600": -11900, "1800": 4760, "4920": 6000 },
    SKR04: { "1406": 1140, "2100": 4760, "3300": -11900, "6805": 6000 },
  },
  "H ohne Satz": {
    positionen: [["telefon", 0, 2500, 0]],
    SKR03: { "1600": -2500, "4920": 2500 },
    SKR04: { "3300": -2500, "6805": 2500 },
  },
};

/** Abziehbare Vorsteuer aller Belege im Monat: nur die betrieblichen Positionen (480 + 42 + 570 + 636 + 380 + 70 + 1.140) */
const KZ66 = 3_318;

describe.skipIf(!testDatabaseUrl)("Datenmigration: Dauerbelege auf Positionen (Postgres, #1975)", () => {
  let sql: postgres.Sql;
  let umstellung: typeof import("./dauerbelege-positionen.ts");
  let lauf: typeof import("../modules/belege/dauerbelege-lauf.ts");
  let documents: typeof import("../modules/belege/documents.ts");
  let vat: typeof import("../modules/umsatzsteuer/vat-figures.ts");

  beforeAll(async () => {
    sql = await setupTestDb();
    umstellung = await import("./dauerbelege-positionen.ts");
    lauf = await import("../modules/belege/dauerbelege-lauf.ts");
    documents = await import("../modules/belege/documents.ts");
    vat = await import("../modules/umsatzsteuer/vat-figures.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  async function altbestand(kontenrahmen: "SKR03" | "SKR04", versteuerung: "ist" | "soll") {
    await leeren(sql)`truncate journal_lines, journal_entries, document_splits, document_amounts, documents, recurring_documents, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, versteuerung, kontenrahmen)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'BY', ${versteuerung}, ${kontenrahmen})`;
    // So liegen sie aus der Zeit vor den Positionen in der Datenbank: Zeilen ohne Kategorie, Prozentwert an der Vorlage
    for (const v of VORLAGEN) {
      await sql`insert into recurring_documents
        (name, supplier_name, category, payment, private_share, amounts, tax_shown, kleinbetrag, recurrence, anchor_day, start_date, next_date,
         due_days, sha256, filename, mime_type, size)
        values (${v.name}, 'Telekom Deutschland', ${v.category}, 'bank', ${v.share}, ${JSON.stringify(v.amounts)}::jsonb, ${!v.kleinbetrag}, ${v.kleinbetrag},
          'P1M', 1, '2026-09-01', '2026-09-01', 0, ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    }
  }

  for (const kontenrahmen of ["SKR03", "SKR04"] as const) {
    for (const versteuerung of ["ist", "soll"] as const) {
      it(`${kontenrahmen}, ${versteuerung}: der Lauf legt nach der Umstellung denselben Beleg an, mit gleicher Buchung und Kz 66`, async () => {
        await altbestand(kontenrahmen, versteuerung);
        expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(VORLAGEN.length);

        // Kein Prozentwert mehr, jede Zeile eine Position mit Kategorie und Schlüssel, die Entnahme verweist auf die Zeile
        // davor; jede Änderung im Audit-Log mit dem Akteur der Migration
        const vorlagen = await sql<{ private_share: number; amounts: { category?: string; key?: string; parentKey?: string }[] }[]>`
          select private_share, amounts from recurring_documents`;
        expect(vorlagen.every((v) => v.private_share === 0 && v.amounts.every((a) => typeof a.category === "string" && typeof a.key === "string"))).toBe(true);
        expect(
          vorlagen.every((v) =>
            v.amounts.every((a, i) => (a.category === "privatentnahme" ? a.parentKey === v.amounts[i - 1]!.key : a.parentKey === undefined)),
          ),
        ).toBe(true);
        expect(
          await sql`select actor, count(*)::int as n from audit_log
          where table_name = 'recurring_documents' and action = 'UPDATE' and row_id::text in (select id::text from recurring_documents) group by actor`,
        ).toEqual([{ actor: "system:migration", n: VORLAGEN.length }]);
        // Ein weiterer Start findet nichts mehr
        expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(0);

        expect(await lauf.runDueDauerbelege("2026-09-05")).toEqual({ created: VORLAGEN.length, errors: [] });
        for (const v of VORLAGEN) {
          const [beleg] = await sql<{ id: string; net: number; tax: number; gross: number; private_share: number }[]>`
            select d.id, d.net, d.tax, d.gross, d.private_share from documents d join recurring_documents r on r.id = d.recurring_document_id where r.name = ${v.name}`;
          const net = v.amounts.reduce((s, a) => s + a.net, 0);
          const tax = v.amounts.reduce((s, a) => s + a.tax, 0);
          expect(beleg, v.name).toMatchObject({ net, tax, gross: net + tax, private_share: 0 });
          const positionen =
            await sql`select id, parent_id, category, description, tax_rate, net, tax from document_splits where document_id = ${beleg!.id} order by position`;
          expect(
            positionen.map((p) => [p.category, p.tax_rate, p.net, p.tax]),
            v.name,
          ).toEqual(VORHER[v.name].positionen);
          expect(positionen.every((p) => p.description === "")).toBe(true);
          // Jede Entnahme gehört zu der Position direkt davor, aus der sie abgeteilt ist (parent_id), wie vorher
          expect(
            positionen.map((p, i) => (p.category === "privatentnahme" ? p.parent_id === positionen[i - 1]?.id : p.parent_id === null)),
            v.name,
          ).toEqual(positionen.map(() => true));
          // `document_amounts` bleibt die Summe je Satz mit Betrag
          expect(await sql`select tax_rate, net, tax from document_amounts where document_id = ${beleg!.id} order by tax_rate`, v.name).toEqual(
            v.amounts
              .filter((a) => a.net !== 0 || a.tax !== 0)
              .map((a) => ({ tax_rate: a.taxRate, net: a.net, tax: a.tax }))
              .sort((a, b) => a.tax_rate - b.tax_rate),
          );

          await documents.bookDocument("test-user", beleg!.id);
          const salden = await sql<{ account: string; saldo: number }[]>`select l.account, sum(l.debit - l.credit)::int as saldo
            from journal_lines l join journal_entries e on e.id = l.entry_id where e.source_id = ${beleg!.id} group by l.account`;
          expect(Object.fromEntries(salden.map((s) => [s.account, s.saldo])), v.name).toEqual(VORHER[v.name][kontenrahmen]);
        }
        expect((await vat.computeVatFigures({ year: 2026, month: 9 })).kz66).toBe(KZ66);
      }, 30_000);
    }
  }

  it("eine Vorlage mit Positionen bleibt unberührt; ein Prozentwert neben Positionen galt schon nicht mehr und wird 0", async () => {
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    const positionen = [
      { taxRate: 1900, net: 3_000, tax: 570, category: "telefon", description: "Telefon" },
      { taxRate: 1900, net: 1_000, tax: 190, category: "privatentnahme", description: "25 % privat" },
    ];
    for (const [name, share] of [
      ["mit Positionen", 0],
      ["Positionen und Prozentwert", 30],
    ] as const) {
      await sql`insert into recurring_documents
        (name, supplier_name, category, payment, private_share, amounts, tax_shown, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
        values (${name}, 'Telekom Deutschland', 'telefon', 'bank', ${share}, ${JSON.stringify(positionen)}::jsonb, true,
          'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    }
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    const nachher = await sql`select name, private_share, amounts from recurring_documents order by name`;
    expect(nachher.map((v) => ({ ...v }))).toEqual([
      { name: "mit Positionen", private_share: 0, amounts: positionen },
      { name: "Positionen und Prozentwert", private_share: 0, amounts: positionen },
    ]);
  });

  it("unbekannte Kategorie der Vorlage: Positionen ohne Kategorie wie bisher, ein zweiter Start schreibt nichts", async () => {
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    await sql`insert into recurring_documents
      (name, supplier_name, category, payment, private_share, amounts, tax_shown, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
      values ('Altkategorie', 'Telekom Deutschland', 'gibt-es-nicht', 'bank', 50, ${JSON.stringify([{ taxRate: 1900, net: 1_000, tax: 190 }])}::jsonb, true,
        'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(0);
    expect(await lauf.runDueDauerbelege("2026-09-05")).toEqual({ created: 1, errors: [] });
    expect(await sql`select category, net, tax from document_splits order by position`).toEqual([
      { category: null, net: 500, tax: 95 },
      { category: "privatentnahme", net: 500, tax: 95 },
    ]);
  });

  it("unbekannte Kategorie ohne Privatanteil: ein zweiter Start schreibt nichts", async () => {
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    await sql`insert into recurring_documents
      (name, supplier_name, category, payment, private_share, amounts, tax_shown, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
      values ('Altkategorie ohne Anteil', 'Telekom Deutschland', 'gibt-es-nicht', 'bank', 0, ${JSON.stringify([{ taxRate: 1900, net: 1_000, tax: 190 }])}::jsonb, true,
        'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(0);
  });

  it("unbekannte Kategorie ohne jeden Betrag: die Zeilen bleiben, der Prozentwert wird 0, ein zweiter Start schreibt nichts", async () => {
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    const amounts = [
      { taxRate: 1900, net: 0, tax: 0 },
      { taxRate: 700, net: 0, tax: 0 },
    ];
    await sql`insert into recurring_documents
      (name, supplier_name, category, payment, private_share, amounts, tax_shown, status, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
      values ('Altkategorie ohne Betrag', 'Telekom Deutschland', 'gibt-es-nicht', 'bank', 50, ${JSON.stringify(amounts)}::jsonb, true, 'pausiert',
        'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    expect(await sql`select private_share, amounts from recurring_documents`).toEqual([{ private_share: 0, amounts }]);
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(0);
  });

  it("eine umgestellte Kleinbetragsrechnung (39,99 €, 20 % privat) lässt sich fortsetzen; die Aufteilung gilt je Satz", async () => {
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    const [v] = await sql<{ id: string }[]>`insert into recurring_documents
      (name, supplier_name, category, payment, private_share, amounts, tax_shown, kleinbetrag, status, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
      values ('Handy', 'Telekom Deutschland', 'telefon', 'bank', 20, ${JSON.stringify([{ taxRate: 1900, net: 3_361, tax: 638 }])}::jsonb, false, true, 'pausiert',
        'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1) returning id`;
    const dauerbelege = await import("../modules/belege/dauerbelege.ts");
    // Vor der Umstellung ließ sie sich fortsetzen
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    await expect(dauerbelege.setDauerbelegStatus("test-user", v!.id, "fortsetzen", "2026-09-05")).resolves.toMatchObject({ status: "aktiv" });
    // Betrieblich 26,89 € + 5,10 €, privat 6,72 € + 1,28 €: zusammen 33,61 € + 6,38 € wie die Aufteilung von 39,99 €
    const [vorlage] = await sql<{ amounts: { net: number; tax: number }[] }[]>`select amounts from recurring_documents where id = ${v!.id}`;
    expect(vorlage!.amounts.map((a) => [a.net, a.tax])).toEqual([
      [2_689, 510],
      [672, 128],
    ]);
  });

  it("Nullzeile mit Kategorie neben einer Zeile ohne Kategorie: der Prozentwert galt und wird zur Entnahme", async () => {
    // So las der Lauf bisher: Zeilen ohne Betrag fielen vorher weg, die übrige Zeile ohne Kategorie teilte der Prozentwert
    await altbestand("SKR03", "ist");
    await sql`delete from recurring_documents`;
    const amounts = [
      { taxRate: 1900, net: 10_000, tax: 1_900 },
      { taxRate: 700, net: 0, tax: 0, category: "telefon" },
    ];
    await sql`insert into recurring_documents
      (name, supplier_name, category, payment, private_share, amounts, tax_shown, recurrence, anchor_day, start_date, next_date, sha256, filename, mime_type, size)
      values ('Gemischt', 'Telekom Deutschland', 'telefon', 'bank', 40, ${JSON.stringify(amounts)}::jsonb, true,
        'P1M', 1, '2026-09-01', '2026-09-01', ${"a".repeat(64)}, 'vertrag.pdf', 'application/pdf', 1)`;
    expect(await umstellung.dauerbelegeAufPositionen(sql)).toBe(1);
    expect(await lauf.runDueDauerbelege("2026-09-05")).toEqual({ created: 1, errors: [] });
    expect(await sql`select category, tax_rate, net, tax from document_splits order by position`).toEqual([
      { category: "telefon", tax_rate: 1900, net: 6_000, tax: 1_140 },
      { category: "privatentnahme", tax_rate: 1900, net: 4_000, tax: 760 },
    ]);
  });
});
