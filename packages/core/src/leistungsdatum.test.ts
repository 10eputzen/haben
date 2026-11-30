import { describe, expect, it } from "vitest";
import {
  ausfuehrungstag13b,
  buchungstagBeleg,
  kursdatumBeleg,
  leistungNichtAusgefuehrt,
  leistungsdatum,
  steuerWartetAufAusfuehrung,
  vorsteuerWartetAufAusfuehrung,
  type WarteAngabe,
} from "./leistungsdatum.ts";

describe("Leistungsdatum (#693, #694, #622)", () => {
  it("Leistungszeitraum: der letzte Tag ist „ausgeführt am“", () => {
    expect(leistungsdatum({ belegdatum: "2026-03-05", leistungVon: "2026-02-01", leistungBis: "2026-02-28" })).toBe("2026-02-28");
  });

  it("nur „Leistung von“: dieser Tag", () => {
    expect(leistungsdatum({ belegdatum: "2026-03-05", leistungVon: "2026-02-01" })).toBe("2026-02-01");
  });

  it("ohne Angabe: das Belegdatum", () => {
    expect(leistungsdatum({ belegdatum: "2026-03-05" })).toBe("2026-03-05");
  });

  it("leere Angaben zählen wie keine Angabe", () => {
    expect(leistungsdatum({ belegdatum: "2026-03-05", leistungVon: null, leistungBis: null })).toBe("2026-03-05");
  });

  it("einpunktiger Zeitraum: von und bis gleich", () => {
    expect(leistungsdatum({ belegdatum: "2026-03-05", leistungVon: "2026-02-10", leistungBis: "2026-02-10" })).toBe("2026-02-10");
  });
});

describe("Leistung beim Buchen noch nicht ausgeführt (#693)", () => {
  it("Leistungszeitraum nach dem Belegdatum: noch nicht ausgeführt", () => {
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20", leistungVon: "2026-12-01", leistungBis: "2026-12-31" })).toBe(true);
  });

  it("nur „Leistung von“ nach dem Belegdatum: noch nicht ausgeführt", () => {
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20", leistungVon: "2026-12-01" })).toBe(true);
  });

  it("Leistung vor oder am Belegdatum: ausgeführt", () => {
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20", leistungVon: "2026-11-01", leistungBis: "2026-11-20" })).toBe(false);
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20", leistungVon: "2026-10-01", leistungBis: "2026-11-19" })).toBe(false);
  });

  it("ohne Angabe: ausgeführt, wie ohne Leistungsdatum", () => {
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20" })).toBe(false);
    expect(leistungNichtAusgefuehrt({ belegdatum: "2026-11-20", leistungVon: null, leistungBis: null })).toBe(false);
  });
});

describe("Vorsteuer wartet auf die Ausführung (#693)", () => {
  /** Rechnung vom 20.11. über die Bank, Leistung im Dezember */
  const rechnung: WarteAngabe = {
    belegdatum: "2026-11-20",
    leistungVon: "2026-12-01",
    leistungBis: "2026-12-31",
    reverseCharge: null,
    category: "edv",
    gross: 3_856,
    erstattetBezahltes: false,
  };

  it("Leistung nach dem Belegdatum: wartet", () => {
    expect(vorsteuerWartetAufAusfuehrung(rechnung)).toBe(true);
  });

  it("Leistung vor oder am Belegdatum und ohne Leistungsdatum: wartet nicht", () => {
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, leistungVon: "2026-11-01", leistungBis: "2026-11-19" })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, leistungVon: "2026-11-01", leistungBis: "2026-11-20" })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, leistungVon: null, leistungBis: null })).toBe(false);
  });

  it("ohne Belegdatum: wartet nicht", () => {
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, belegdatum: null })).toBe(false);
  });

  it("§ 13b, innergemeinschaftlicher Erwerb und Einfuhrumsatzsteuer haben ihren eigenen Zeitpunkt", () => {
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, reverseCharge: "eu" })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, reverseCharge: "drittland" })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, reverseCharge: "ig_erwerb" })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, category: "einfuhrumsatzsteuer" })).toBe(false);
  });

  it("Gutschrift (Brutto unter 0) und „erstattet bereits Bezahltes“ berichtigen nach § 17 UStG: wartet nicht", () => {
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, gross: -3_856 })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, gross: -3_856, erstattetBezahltes: true })).toBe(false);
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, erstattetBezahltes: true })).toBe(false);
  });

  it("Brutto 0 ist keine Gutschrift: wartet", () => {
    expect(vorsteuerWartetAufAusfuehrung({ ...rechnung, gross: 0 })).toBe(true);
  });
});

describe("Datum für den USt-Umrechnungskurs eines Belegs (§ 16 Abs. 6 Satz 1 UStG, #2093)", () => {
  it("Leistung vor dem Belegdatum: der Tag der Leistung, also deren Monat", () => {
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: "2026-10-07", leistungBis: "2026-10-19" })).toBe("2026-10-19");
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: "2026-10-07" })).toBe("2026-10-07");
  });

  it("Leistung am Belegdatum: dieser Tag", () => {
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: "2026-10-07", leistungBis: "2026-11-05" })).toBe("2026-11-05");
  });

  it("Leistung nach dem Belegdatum (Vorauszahlung, Jahresabo): das Belegdatum", () => {
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: "2026-11-01", leistungBis: "2027-10-31" })).toBe("2026-11-05");
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: "2026-12-01" })).toBe("2026-11-05");
  });

  it("ohne Leistungszeitraum: das Belegdatum", () => {
    expect(kursdatumBeleg({ belegdatum: "2026-11-05", leistungVon: null, leistungBis: null })).toBe("2026-11-05");
  });

  it("innergemeinschaftlicher Erwerb: Monat der Entstehung (#2139), § 13b nach der Leistung", () => {
    const angabe = { belegdatum: "2026-11-05", leistungVon: "2026-10-07", leistungBis: "2026-10-19" };
    expect(kursdatumBeleg({ ...angabe, reverseCharge: "ig_erwerb" })).toBe("2026-11-05");
    // Rechnung erst im Januar: die Erwerbsteuer entsteht mit Ablauf des Novembers, also Kurs 11/2026
    expect(kursdatumBeleg({ ...angabe, belegdatum: "2027-01-10", reverseCharge: "ig_erwerb" })).toBe("2026-11-30");
    expect(kursdatumBeleg({ ...angabe, reverseCharge: "drittland" })).toBe("2026-10-19");
    expect(kursdatumBeleg({ ...angabe, reverseCharge: "eu" })).toBe("2026-10-19");
  });
});

describe("Buchungstag eines Belegs: Monat, in dem die Steuer nach § 13b entsteht (#2137)", () => {
  const oktober = { leistungVon: "2026-10-07", leistungBis: "2026-10-19" };

  it("EU-Leistung (§ 13b Abs. 1): Ablauf des Monats der Leistung, auch wenn die Rechnung später kommt", () => {
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", ...oktober, reverseCharge: "eu" })).toBe("2026-10-31");
    expect(buchungstagBeleg({ belegdatum: "2027-02-10", ...oktober, reverseCharge: "eu" })).toBe("2026-10-31");
    // Rechnung im Monat der Leistung: das Belegdatum, nicht vordatiert ans Monatsende
    expect(buchungstagBeleg({ belegdatum: "2026-10-25", ...oktober, reverseCharge: "eu" })).toBe("2026-10-25");
  });

  it("Drittland (§ 13b Abs. 2): mit der Rechnung, spätestens mit Ablauf des Monats nach der Leistung", () => {
    expect(buchungstagBeleg({ belegdatum: "2026-11-05", ...oktober, reverseCharge: "drittland" })).toBe("2026-11-05");
    expect(buchungstagBeleg({ belegdatum: "2026-11-30", ...oktober, reverseCharge: "drittland" })).toBe("2026-11-30");
    expect(buchungstagBeleg({ belegdatum: "2027-01-15", ...oktober, reverseCharge: "drittland" })).toBe("2026-11-30");
    expect(buchungstagBeleg({ belegdatum: "2027-01-15", leistungVon: "2026-12-07", reverseCharge: "drittland" })).toBe("2027-01-15");
    expect(buchungstagBeleg({ belegdatum: "2027-03-01", leistungBis: "2026-12-20", reverseCharge: "drittland" })).toBe("2027-01-31");
  });

  it("ohne Leistungszeitraum oder mit Leistung nach dem Belegdatum: das Belegdatum", () => {
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", reverseCharge: "eu" })).toBe("2026-11-03");
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", leistungVon: "2026-11-01", leistungBis: "2027-10-31", reverseCharge: "eu" })).toBe("2026-11-03");
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", leistungVon: "2026-12-01", reverseCharge: "drittland" })).toBe("2026-11-03");
  });

  it("deutsche Umsatzsteuer: das Belegdatum", () => {
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", ...oktober, reverseCharge: null })).toBe("2026-11-03");
    expect(buchungstagBeleg({ belegdatum: "2026-11-03", ...oktober })).toBe("2026-11-03");
  });

  it("innergemeinschaftlicher Erwerb (§ 13 Abs. 1 Nr. 6): mit der Rechnung, spätestens mit Ablauf des Monats nach der Lieferung (#2139)", () => {
    const lieferung = { leistungVon: "2026-10-20", reverseCharge: "ig_erwerb" };
    expect(buchungstagBeleg({ belegdatum: "2026-11-05", ...lieferung })).toBe("2026-11-05");
    expect(buchungstagBeleg({ belegdatum: "2027-01-10", ...lieferung })).toBe("2026-11-30");
    expect(buchungstagBeleg({ belegdatum: "2027-01-10", reverseCharge: "ig_erwerb" })).toBe("2027-01-10");
    expect(buchungstagBeleg({ belegdatum: "2026-10-15", ...lieferung })).toBe("2026-10-15");
  });
});

describe("Steuer nach § 13b wartet auf die Ausführung (#2181)", () => {
  /** EU-Leistung (§ 13b Abs. 1), Rechnung vom 20.11. über die Bank, Leistung im Dezember */
  const eu: WarteAngabe = {
    belegdatum: "2026-11-20",
    leistungVon: "2026-12-01",
    leistungBis: "2026-12-31",
    reverseCharge: "eu",
    category: "software",
    gross: 100_000,
    erstattetBezahltes: false,
  };

  it("EU-Leistung in einem Monat nach dem Belegmonat: „13b“, die Steuer entsteht erst mit Ablauf dieses Monats", () => {
    expect(steuerWartetAufAusfuehrung(eu)).toBe("13b");
    expect(steuerWartetAufAusfuehrung({ ...eu, leistungVon: "2027-01-01", leistungBis: null })).toBe("13b");
  });

  it("Leistung nach dem Belegdatum, aber im Belegmonat: wartet nicht (Belegmonat wie bisher)", () => {
    expect(steuerWartetAufAusfuehrung({ ...eu, leistungVon: "2026-11-21", leistungBis: "2026-11-30" })).toBeNull();
  });

  it("Leistung vor oder am Belegdatum und ohne Leistungszeitraum: wartet nicht", () => {
    expect(steuerWartetAufAusfuehrung({ ...eu, leistungVon: "2026-11-01", leistungBis: "2026-11-20" })).toBeNull();
    expect(steuerWartetAufAusfuehrung({ ...eu, leistungVon: null, leistungBis: null })).toBeNull();
    expect(steuerWartetAufAusfuehrung({ ...eu, belegdatum: null })).toBeNull();
  });

  it("Drittland, Erwerb, Gutschrift und „erstattet bereits Bezahltes“: wartet nicht", () => {
    expect(steuerWartetAufAusfuehrung({ ...eu, reverseCharge: "drittland" })).toBeNull();
    expect(steuerWartetAufAusfuehrung({ ...eu, reverseCharge: "ig_erwerb" })).toBeNull();
    expect(steuerWartetAufAusfuehrung({ ...eu, gross: -100_000 })).toBeNull();
    expect(steuerWartetAufAusfuehrung({ ...eu, erstattetBezahltes: true })).toBeNull();
  });

  it("deutsche Umsatzsteuer mit Leistung nach dem Belegdatum: „vorsteuer“ wie bisher (#693); die Hülle bleibt", () => {
    expect(steuerWartetAufAusfuehrung({ ...eu, reverseCharge: null })).toBe("vorsteuer");
    // Im Belegmonat ausgeführt: die Vorsteuer wartet trotzdem bis zum Tag der Leistung
    expect(steuerWartetAufAusfuehrung({ ...eu, reverseCharge: null, leistungVon: "2026-11-21", leistungBis: "2026-11-30" })).toBe("vorsteuer");
    expect(steuerWartetAufAusfuehrung({ ...eu, reverseCharge: null, category: "einfuhrumsatzsteuer" })).toBeNull();
    expect(vorsteuerWartetAufAusfuehrung(eu)).toBe(false);
  });

  it("Tag der Ausführung nach § 13b Abs. 1: Ablauf des Monats der Leistung", () => {
    expect(ausfuehrungstag13b({ belegdatum: "2026-11-20", leistungVon: "2026-12-01", leistungBis: "2026-12-31" })).toBe("2026-12-31");
    expect(ausfuehrungstag13b({ belegdatum: "2026-11-20", leistungVon: "2026-12-10", leistungBis: null })).toBe("2026-12-31");
    expect(ausfuehrungstag13b({ belegdatum: "2026-12-10", leistungVon: "2027-01-01", leistungBis: "2027-02-15" })).toBe("2027-02-28");
  });

  it("der Buchungstag bleibt bei Leistung nach dem Belegdatum das Belegdatum: die Umbuchung bringt die Steuer in ihren Monat", () => {
    expect(buchungstagBeleg(eu as WarteAngabe & { belegdatum: string })).toBe("2026-11-20");
  });
});
