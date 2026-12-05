---
title: "Belege aus sevDesk: Abbildung, Steuerarten, Zahlungen"
description: >-
  Wie Haben Rechnungen, Gutschriften und Belege aus sevDesk abbildet: Kategorien, Steuerarten im
  Abgleich, Einzelzahlungen, Stornos und Dateistand.
---

# Belege aus sevDesk

So bildet Haben die Rechnungen, Gutschriften und Belege ab, die der [Abruf aus sevDesk](sevdesk.md#schritt-2-kontakte-rechnungen-und-belege-abrufen) holt.

## Wie sevDesk-Belege abgebildet werden

| sevDesk | Haben-Archiv |
| --- | --- |
| Rechnung (RE, TR, ER) | Rechnung |
| Abschlagsrechnung (AR) | Abschlagsrechnung |
| Stornorechnung (SR) | Gutschrift, negativ; hebt die Rechnung aus `origin` auf, siehe [Stornierte Rechnungen](#stornierte-rechnungen) |
| Gutschrift | Gutschrift, negativ; Honorar, Provision und Buchungskonto auf einem Aufwandskonto als Ausgabe-Gutschrift, positiv (siehe unten) |
| Beleg „Einnahme“ (`creditDebit` D) | Einnahmebeleg, bei negativer Summe Einnahme-Gutschrift |
| Beleg „Ausgabe“ (`creditDebit` C) | Ausgabebeleg, bei negativer Summe Ausgabe-Gutschrift |

Die Richtung `creditDebit` beschreibt die OpenAPI nur als „credit (C) or debit (D)“; dass C die Ausgabe ist, ist mit echten Antworten der Buchhaltungsversionen 1.0 und 2.0 belegt ([#472](https://github.com/Speicherstadt/haben/issues/472)). Frühere Abrufe hatten beide vertauscht. Die Archivkopie bleibt unverändert, Haben liest Richtung und Belegart von sevDesk-Belegen aus der gespeicherten API-Antwort; ein neuer Abruf ist nicht nötig. Wurde vor der Korrektur eine Einnahme als offener Ausgabebeleg übernommen, bleibt sie versiegelt und erscheint weiter als übernommen; prüfe sie und korrigiere sie in Haben.

**Gutschriften** folgen der Buchung von sevDesk, zur Laufzeit aus der gespeicherten Antwort ([#472](https://github.com/Speicherstadt/haben/issues/472)). Honorar und Provision (`bookingCategory` `ROYALTY_ASSIGNED`, `ROYALTY_UNASSIGNED`, `PROVISION`) bucht sevDesk auf ein Aufwandskonto mit Vorsteuer; sie erscheinen als „Ausgabe-Gutschrift“ auf der Ausgabenseite und in Kz 66. Minderleistung (`UNDERACHIEVEMENT`) mindert die Einnahmen. Belegt ist das am DATEV-Export von sevDesk mit je einer Gutschrift in Buchhaltungsversion 1.0 und 2.0 für `PROVISION`, `ROYALTY_ASSIGNED` und `ROYALTY_UNASSIGNED`; Minderleistung bucht 2.0 auf Erlösschmälerungen (8720 in SKR03), 1.0 auf das Erlöskonto. In 2.0 nennt der Kopf der Gutschrift 0 % und die Steuerregel 9, der Steuersatz steht nur an den Positionen; Haben nimmt ihn wie in 1.0 aus den Positionen. Steuerlich ist das nicht geprüft. Offene Gutschriften aus Honorar und Provision übernimmt Haben als Eingangsbeleg (Gutschriftverfahren, [§ 14 Abs. 2 Satz 5 UStG](https://www.gesetze-im-internet.de/ustg_1980/__14.html)), mit der Vorsteuer schon in sevDesk angemeldet.

**Gutschriften auf ein Buchungskonto** (`ACCOUNTING_TYPE`, nur Buchhaltungsversion 1.0) bucht sevDesk nach dem gewählten Konto: auf einem Erlöskonto als Minderung der Einnahmen (DATEV: Soll 8200, BU 3, belegt am DATEV-Export von sevDesk), auf einem Aufwandskonto als Ausgabe mit Vorsteuer wie Honorar (DATEV: Soll auf dem gewählten Aufwandskonto, etwa 4930 in SKR03, gegen das Personenkonto, BU 9, belegt am DATEV-Export von sevDesk, [#472](https://github.com/Speicherstadt/haben/issues/472)). Die Gutschrift nennt nur die ID des Kontos. Seine Nummern holt Haben deshalb nach den Belegen über `GET /AccountingType/{id}`, auch für früher abgerufene Gutschriften; der Endpunkt steht in der OpenAPI nur im Abschnitt „Accounting type“, nicht unter den Pfaden. Die Antwort wird unverändert gespeichert. Die Nummer für SKR03 zählt nach SKR03, die für SKR04 nach SKR04, gleich welcher Kontenrahmen in Haben eingerichtet ist; nennen beide dieselbe Art oder fehlt eine, gilt diese Art. Mit Aufwandskonto erscheint die Gutschrift als „Ausgabe-Gutschrift“ in Kz 66 und als offener Posten wie Honorar.

In allen anderen Fällen bleibt die Gutschrift, wie gespeichert, eine Minderung der Einnahmen und gilt als **unklar**: ohne Antwort von sevDesk, ohne Kontonummer, bei einem Widerspruch zwischen beiden Nummern, bei einer Nummer außerhalb von Erlös- und Aufwandskonten und bei mehreren Ständen eines Kontos mit verschiedener Art. Die Belegansicht nennt dann „Buchungskonto nicht erkannt“, die Liste markiert die Zeile, und der Abgleich zeigt den Punkt „Buchungskonto jeder Gutschrift erkannt“ als offen und sperrt den Monatsabgleich der Umsatzsteuer für das Jahr der Gutschrift, bei Ist-Versteuerung auch für das Jahr ihrer Zahlung. Bestand aus einem Abruf vor dieser Erweiterung bleibt unklar, bis du **Erneut abrufen** startest; rufe deshalb vor dem Kündigen von sevDesk noch einmal ab.

Ist sevDesk schon gekündigt oder klärt auch ein neuer Abruf das Konto nicht, legst du die Kontoart in der Belegansicht der Gutschrift **von Hand** fest: **Als Erlöskonto festlegen** oder **Als Aufwandskonto festlegen**, nachdem du in sevDesk oder im DATEV-Export nachgesehen hast, auf welches Konto gebucht ist ([#888](https://github.com/Speicherstadt/haben/issues/888)). Danach rechnet Haben wie mit einem erkannten Konto, der Punkt im Abgleich und die Sperre fallen weg, und die Belegansicht nennt das Buchungskonto „von Hand festgelegt“. Die Archivkopie bleibt unverändert; die Entscheidung ist ein eigener Nachtrag im Änderungsprotokoll, und eine spätere ersetzt sie. Ein Kontostamm mit erkannter Art, den ein späterer Abruf bringt, geht vor: Nennt er dieselbe Art, gilt sie; nennt er eine andere, bleibt die Gutschrift unklar, bis du seine Art festlegst, und die Belegansicht nennt beide.

**Kategorien** folgen dem Buchungskonto je Position ([#472](https://github.com/Speicherstadt/haben/issues/472)). In Buchhaltungsversion 1.0 nennt die Position nur die ID des Kontos; seine Nummern holt Haben wie bei den Gutschriften über `GET /AccountingType/{id}`, je Konto einmal. In 2.0 steht das Konto mit seinen Nummern in der Position (`accountDatev`: `number03` nach SKR03, `number` nach SKR04); fehlt es, zählen die Nummern, die die Position unter `accountingType` mitbringt. Die Nummern zählen wie oben nach SKR03 bzw. SKR04, so wie sie im [DATEV-Kontenrahmen SKR 03](https://www.datev.de/content/dam/markenassets/themen-und-produktgruppen/zielgruppen/mandant/unternehmer/branche/bau/11174%20SKR03%20BilrUg.pdf) bzw. [SKR 04](https://www.datev.de/content/dam/markenassets/themen-und-produktgruppen/zielgruppen/mandant/unternehmer/branche/bau/11175%20SKR04%20BilrUg.pdf) 2026 stehen; beide müssen dasselbe ergeben, nicht dasselbe Konto nennen. Ein Standardkonto von sevDesk nennt etwa nach SKR03 ein aufgenommenes Darlehen (0640) und nach SKR04 ein gewährtes (1365); beides gilt als Darlehen.

| Nummer des Kontos | Kategorie in Haben |
| --- | --- |
| Konto einer Ausgabenkategorie außer Anlagegut und Einfuhrumsatzsteuer, etwa SKR03 4930 / SKR04 6815 | diese Kategorie, hier Bürobedarf |
| Abschluss- und Prüfungskosten (4957 / 6827), Werkzeuge und Kleingeräte (4985 / 6845), Roh-, Hilfs- und Betriebsstoffe (3000 / 5100), Garagenmiete (4550 / 6550) | die Kategorie mit derselben Zeile der Anlage EÜR: Buchführung und Steuerberatung, Sonstiger Betriebsbedarf, Wareneinkauf (Handelsware), Kfz: sonstige Kosten |
| Zinsaufwendungen (2110 / 7310, 2120 / 7320), Löhne für Minijobs (4195 / 6035), Pauschale Steuer für Minijobber (4194 / 6036), Ausgangsfrachten (4730 / 6740), Sonstige Abgaben (4390 / 6430) | Sonstiger Aufwand unter dem Namen des DATEV-Kontos; Haben hat dafür keine Kategorie |
| Anlagekonto Pkw (0320 / 0520), Sonstige Transportmittel (0380 / 0560), Büroeinrichtung (0420 / 0650), Sonstige Betriebs- und Geschäftsausstattung (0490 / 0690) | Name des Kontos, keine Ausgabenkategorie: Anlagen übernimmst du in [Schritt 4](sevdesk.md#schritt-4-anlagen-übernehmen) |
| Verbindlichkeiten gegenüber Gesellschaftern, Gezeichnetes Kapital, Darlehen (aufgenommen wie gewährt), Körperschaft-, Gewerbesteuer und Soli, Privatentnahmen, -einlagen und -steuern, Geldtransit | Name des DATEV-Kontos; im Abgleich je nach Rechtsform [weder Einnahme noch Ausgabe](#weder-einnahme-noch-ausgabe) |
| Spenden (1840 / 2250), Sonderausgaben (1820, 1830 / 2200, 2230), Außergewöhnliche Belastungen (1850 / 2280), Umsatzsteuer-Vorauszahlungen (1780 / 3820), Sondervorauszahlung (1781 / 3830), Umsatzsteuer Vorjahr und frühere Jahre (1790, 1791 / 3841, 3845) | Name des DATEV-Kontos; im Abgleich [weder Einnahme noch Ausgabe](#weder-einnahme-noch-ausgabe) |
| Erlöskonto | Erlöse |
| anderes Konto, auch ein freies wie 2309 / 6969, keine Nummer, Widerspruch, keine Antwort | „Sonstiges“, in der Belegansicht mit dem Konto |

### Weder Einnahme noch Ausgabe

sevDesk kennzeichnet Privates nicht. Der Abgleich lässt deshalb Belege ohne Umsatzsteuer weg, deren Positionen alle auf Privat- ([§ 4 Abs. 1](https://www.gesetze-im-internet.de/estg/__4.html), [§ 12 EStG](https://www.gesetze-im-internet.de/estg/__12.html)), Geldtransit-, Darlehens- oder Umsatzsteuerkonten wie SKR03 1780 bzw. SKR04 3820 stehen, bei GmbH und UG auch die [dort neutralen](lexoffice.md#einordnung-bei-gmbh-und-ug); sie stehen unter **Weder Einnahme noch Ausgabe**. In der [EÜR](auswertungen.md#was-zählt) zählt die Umsatzsteuer erst mit der Zahlung im Bankabgleich.

Ein übernommener offener Ausgabebeleg bekommt die Kategorie der Position mit dem größten Nettobetrag, wenn sie eine Ausgabenkategorie ist, sonst „Sonstiges“. Die Archivkopie bleibt unverändert; Bestand aus einem früheren Abruf bekommt seine Kategorien mit **Erneut abrufen**.

sevDesk lässt bei vielen Belegen den Namen des Lieferanten leer (`supplierName`). Haben zeigt dann den Namen, den der Beleg beim Speichern trug (`supplierNameAtSave`), und erst ohne ihn den Namen des verknüpften Kontakts. So bleibt ein alter Beleg richtig, wenn der Kontakt später umbenannt wird. Die Archivkopie bleibt unverändert.

Maßgeblich sind Brutto und Steuer aus dem Kopf des Belegs; Netto ergibt sich daraus. Die Aufteilung nach Steuersatz kommt aus den Positionen, Rundungsdifferenzen zum Kopf landen beim größten Satz, die der Steuer beim größten Satz mit Steuer. Fehlen die Positionen, leitet Haben den Satz aus Netto und Steuer im Kopf ab (19 oder 7 %, die Sätze 16 und 5 % aus 2020 nur, wenn beide nicht passen); auch das gilt für schon abgerufene Belege. Die Kennung eines Belegs ist Art und ID in sevDesk, etwa `invoice/123` oder `voucher/678`.

## Steuerarten im Abgleich

Für die Umsatzsteuer je Monat übersetzt Haben die Steuerregel von sevDesk in die Kennzahlen. Die Regeln nennt die [OpenAPI](https://api.sevdesk.de/openapi.yaml) unter „VAT rules“, mit Kennzahl nur bei Regel 5 (Kz 60) und 21 (Kz 21); die übrigen ordnet Haben nach der Anleitung zur Voranmeldung zu (siehe „Kennzahlen selbst prüfen“). Die ältere taxType steht dort als Vorgänger.

**Einnahmen:**

| sevDesk | Abgleich |
| --- | --- |
| Regel 1 „Umsatzsteuerpflichtige Umsätze“ bzw. taxType `default` | Kz 81, Kz 86 |
| Regel 2 „Ausfuhren“ | Kz 43 |
| Regel 3 „Innergemeinschaftliche Lieferungen“ bzw. taxType `eu` | Kz 41 |
| Regel 4 „Steuerfreie Umsätze § 4 UStG“, Regel 11 „§ 19 UStG“ bzw. taxType `ss` | Steuerfrei |
| Regel 5 „Reverse Charge gem. § 13b UStG“ | Kz 60 |
| Regel 17 „Nicht im Inland steuerbare Leistung“ bzw. taxType `noteu` | Kz 45 |
| Regel 18 bis 20 „One Stop Shop“ | OSS, nicht in der Voranmeldung |
| Regel 21 „Reverse Charge gem. § 18b UStG“ | Kz 21 |
| eigene Steuerart (taxType `custom`) | Kennzahlen der Steuerart |
| alles andere | Andere Sätze |

Regel 17 bucht sevDesk im DATEV-Export auf 8338 (SKR03), das Konto für nicht steuerbare Leistungen im Drittland ([#472](https://github.com/Speicherstadt/haben/issues/472)). Ob eine Rechnung mit `noteu` eine Leistung oder eine Lieferung ins Drittland war, sagt sevDesk nicht; die OpenAPI ordnet `noteu` der Regel 17 zu. War es eine Ausfuhrlieferung, gehört sie in Kz 43: vergleiche solche Rechnungen mit der übermittelten Voranmeldung. Kz 21, 41, 45 und 60 zählen bei Ist-Versteuerung wie in [Lexware Office](lexoffice.md#umsatzsteuer-je-monat) im Monat der Rechnung.

Im [Gesamtumsatz nach § 19 UStG](auswertungen.md#gesamtumsatz-nach--19-ustg) zählen Rechnungen mit Regel 5 als Umsatz im Inland. Regel 17, 21 und taxType `noteu` bleiben dort ungeklärt, weil der Leistungsort im Ausland nicht bestätigt ist, Regel 18 bis 20 ebenso.

**Ausgaben:** Vorsteuer Kz 66 wie im Beleg. Bei Reverse Charge rechnet Haben wie sevDesk 19 % auf das Netto:

| sevDesk | Abgleich |
| --- | --- |
| Regel 12 „Reverse Charge gem. § 13b Abs. 2 UStG mit Vorsteuerabzug“ | Kz 84, 85 und 67 |
| Regel 14 „Reverse Charge gem. § 13b Abs. 1 EU Umsätze“ | Kz 46, 47 und 67 |
| Regel 8 „Innergemeinschaftliche Erwerbe“, Regel 13 „Reverse Charge gem. § 13b UStG ohne Vorsteuerabzug“ | noch keine eigenen Kennzahlen |

Regel 12 trennt Umsätze nach § 13b Abs. 2 Nr. 3 UStG (Kz 73/74) nicht ab; Haben zählt sie in Kz 84/85.

**Eigene Steuerarten:** Ein Beleg mit taxType `custom` verweist per `taxSet` auf eine Steuerart, die in sevDesk die Kennzahlen der Voranmeldung nennt: `vatReportFieldNet` für die Bemessungsgrundlage, `vatReportFieldTax` für die Steuer, mehrere durch Komma. Die [OpenAPI](https://api.sevdesk.de/openapi.yaml) nennt nur taxType `custom` („Using custom tax set“), den Endpunkt `GET /TaxSet` beschreibt sie nicht; das Verhalten ist mit echten Antworten der Buchhaltungsversion 1.0 und 2.0 belegt ([#472](https://github.com/Speicherstadt/haben/issues/472)). Haben ruft die Steuerarten bei jedem Abruf ab (`GET /TaxSet`), speichert sie unverändert und nimmt im Abgleich die des jüngsten Abrufs, auch für früher abgerufene Belege.

- **Ausgaben:** Das Netto zählt in die genannte Kennzahl der Bemessungsgrundlage (Kz 46, 84, 89 oder 93). Die Steuer rechnet Haben wie sevDesk je Beleg aus Netto und Satz der Steuerart und zählt sie in jede genannte Steuerkennzahl (Kz 47, 85, 67, 61 oder 66), bei Reverse Charge also als Steuer (Kz 47) und Vorsteuer (Kz 67); als Vorsteuer Kz 66 zählt die Steuer im Beleg dann nicht.
- **Einnahmen:** Die Kennzahl der Bemessungsgrundlage ordnet den Umsatz zu wie die Regeln oben, etwa Kz 41 oder 60.

Bei einer Steuerart ohne Kennzahlen, etwa für Bezüge von Kleinunternehmern (§ 19 UStG), zählen Einnahmen unter „Steuerfrei“, und bei Ausgaben zählt die Steuer im Beleg als Vorsteuer Kz 66. Fehlt die Steuerart, weil ihr Abruf scheiterte, oder nennt sie eine Kennzahl, die Haben nicht kennt (bei Einnahmen jede Steuerkennzahl), stehen Einnahmen unter „Andere Sätze“ und Ausgaben netto unter „Andere Bezüge“, ihre Steuer im Beleg als Kz 66; ein neuer Abruf holt die Steuerarten nach. Rechnungen und Gutschriften trugen im geprüften Konto keine eigene Steuerart; trügen sie eine, gilt dasselbe.

**Kennzahlen selbst prüfen:** Haben übernimmt die Kennzahlen so, wie die Steuerart in sevDesk sie nennt, und prüft nicht, ob sie stimmen. Stimmt der Abgleich mit der übermittelten Voranmeldung, heißt das nur, dass beide dieselbe Steuerart verwendet haben. Vergleiche deshalb die Kennzahlen jeder eigenen Steuerart mit der Anleitung zur Umsatzsteuer-Voranmeldung 2026 (Vordruck USt 1 E, Zeilen 30 bis 32, im [BMF-Schreiben vom 29. Dezember 2025](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/2025-12-29-vordruckmuster-USt-voranmeldung-2026.html)), vor allem bei [§ 13b UStG](https://www.gesetze-im-internet.de/ustg_1980/__13b.html):

- Kz 46/47: nur sonstige Leistungen nach § 3a Abs. 2 UStG von Unternehmern aus dem übrigen EU-Gebiet (§ 13b Abs. 1).
- Kz 84/85: Werklieferungen und die übrigen sonstigen Leistungen im Ausland ansässiger Unternehmer, also auch aus dem Drittland (§ 13b Abs. 2 Nr. 1), und die Fälle aus § 13b Abs. 2 Nr. 2 und 4 bis 12, etwa Bauleistungen und Gebäudereinigung.
- Kz 73/74: Umsätze, die unter das Grunderwerbsteuergesetz fallen (§ 13b Abs. 2 Nr. 3); eine eigene Steuerart mit dieser Kennzahl steht unter „Andere Bezüge“.

Meldet eine Steuerart etwa Leistungen aus dem Drittland in Kz 46/47, hat sevDesk die Voranmeldungen mit dieser Steuerart ebenso gefüllt, und der Abgleich zeigt dieselben Werte. Ob und wie die Voranmeldungen zu berichtigen sind, klärst du mit deiner Steuerberatung oder dem Finanzamt.

## Zahlungen

Haben übernimmt den Zahlungsstand (`paidAmount`) als Quellsaldo und dazu die **Einzelzahlungen**: sevDesk ordnet einen Bankumsatz über `CheckAccountTransactionLog` einem Vorgang zu, mit dem zugeordneten Betrag, dem Buchungsdatum und dem Zahlungskonto. Ein geteilter Umsatz, etwa eine Überweisung für zwei Rechnungen, erscheint je Vorgang mit seinem Anteil. Haben liest diese Zuordnungen nur; der Endpunkt ist in der OpenAPI nicht beschrieben, das Verhalten ist mit echten Antworten der Buchhaltungsversion 1.0 belegt ([#343](https://github.com/Speicherstadt/haben/issues/343)). Bei vollständig bezahlten Vorgängen bleibt das Zahldatum (`payDate`) „bezahlt am“.

Die Einzelzahlungen gelten nur, wenn sie den Zahlungsstand genau ergeben und alle in dieselbe Richtung gehen. Eine Zuordnung über 0 € (`amountPaid` 0), wie sevDesk sie etwa beim Stornieren anlegt, zählt dabei nicht als Zahlung und erscheint nicht im Monat ([#472](https://github.com/Speicherstadt/haben/issues/472)). Dann rechnet Haben mit ihnen: Bei **Ist-Versteuerung** fällt die Steuer in den Monat der jeweiligen Zahlung, zum [Stichtag](lexoffice.md#stichtag) ist offen, was danach bezahlt wurde, und die Belegansicht zeigt jede Zahlung mit Datum, Betrag und Konto. Der Jahresexport enthält sie unter `lexoffice/zahlungen.csv`.

Fehlen Einzelzahlungen, ergeben sie nicht den Zahlungsstand (etwa bei Skonto, Verrechnung mit einer Gutschrift oder Barzahlung ohne Umsatz) oder enthalten sie eine Rückbuchung, bleibt der Stand **unklar**, und die Belegansicht nennt den Grund:

- **Vor dem Stichtag vollständig bezahlt:** Der Vorgang war am Stichtag sicher bezahlt und erscheint nicht unter den offenen Posten.
- **Erst nach dem Stichtag vollständig bezahlt, teilweise bezahlt oder ohne Zahldatum:** Der Stand am Stichtag ist **unklar**, die aktive Übernahme gesperrt. In der Stichtagsliste steht statt eines vermeintlich genauen offenen Betrags „Unklar“.

Bei **Ist-Versteuerung** sperrt Haben dann den monatlichen Altbestandsabgleich für jedes Jahr, in das eine solche Zahlung fallen kann: bei vollständig bezahlten Vorgängen alle Jahre bis zum Zahldatum, bei Teilzahlungen und ohne Zahldatum alle Jahre. Spätere Jahre, etwa nach einem Wechsel von sevDesk zu Lexoffice, bleiben im Abgleich. Ebenso lehnt die zahlungsbezogene Zeitraumabfrage für KI-Assistenten nur Zeiträume ab, in die eine solche Zahlung fallen kann. Bei **Soll-Versteuerung** bleibt der Abgleich nach Belegdatum verfügbar; der Stichtagsschutz gilt unabhängig davon.

**Aufgehobene Zuordnungen:** Hebt man in sevDesk die Zuordnung eines Umsatzes auf, löscht sevDesk den Eintrag im `CheckAccountTransactionLog`; eine Gegenbuchung gibt es nicht. Der Zahlungsstand sinkt entsprechend, `payDate` bleibt dabei auf dem Tag der aufgehobenen Zahlung stehen (in Version 1.0 beobachtet). Haben wertet `payDate` deshalb nur bei vollständig bezahlten Vorgängen aus. Eine schon archivierte Kopie bleibt auf dem Stand ihres Abrufs, mit den damals belegten Zahlungen.

**Reparatur früherer Abrufe:** Ein neuer Abruf ergänzt die Einzelzahlungen auch für schon archivierte Vorgänge, deren Zahlungen bisher zu einer verdichtet oder gar nicht belegt waren. Die Archivkopie bleibt unverändert; die Zahlungen sind eigene, unveränderliche Nachträge, und jede sevDesk-Zuordnung kommt nur einmal an. Weil die Kopie den Zahlungsstand vom Tag ihres Abrufs zeigt, rechnet Haben dafür nur Zuordnungen, die sevDesk bis dahin angelegt hatte; spätere Zuordnungen stehen im Jahresexport, erklären den Stand der Kopie aber nicht. Schlägt der Abruf der Zahlungen fehl, bleibt die Sperre bestehen und der Fortschritt nennt den Fehler. Bereits aktiv übernommene Posten korrigiert Haben nicht rückwirkend; ihre Buchungen sind versiegelt.

### Stornierte Rechnungen

sevDesk führt eine stornierte Rechnung und ihre Stornorechnung beide als „bezahlt“, ohne Zahlung. Erkennbar ist das Paar an `invoiceType` `SR` und dem Verweis `origin` auf die Rechnung. Haben wertet beide dann als storniert: nichts offen, keine Sperre wegen fehlender Einzelzahlungen, und im Umsatz heben sie sich auf. Das gilt nur für den vollen Betrag, wenn zu beiden keine Zahlung besteht und genau eine Stornorechnung auf dieselbe Rechnung verweist. Bei mehreren Belegen mit Typ `SR` zum selben Ursprung bleibt der Stand auch dann unklar, wenn einer davon unvollständige Stornodaten hat. Einen Zahlungstag (`payDate`) an der Stornorechnung zählt Haben nicht als Zahlung, wenn sie `paidAmount` 0 nennt: sevDesk setzt ihn beim Stornieren teils, ohne dass Geld floss ([#472](https://github.com/Speicherstadt/haben/issues/472)). Ebenso keine Zahlung ist eine Zuordnung über 0 € im Zahlungsverlauf (`amountPaid` 0), wie sevDesk sie beim Stornieren teils anlegt. An der stornierten Rechnung bleibt ein Zahlungstag ein Grund für „unklar“. Liegt das Storno nach dem [Stichtag](lexoffice.md#stichtag), war die Rechnung am Stichtag noch offen; sie erscheint dann gesperrt mit dem Grund „Storno nach dem Stichtag“. Auch das wertet Haben zur Laufzeit aus, frühere Abrufe sind damit abgedeckt. Die Aufteilung nach Steuersatz steht dagegen im Abruf: Hat eine früher abgerufene Stornorechnung mehrere Steuersätze und eine Rabattzeile, heben sich die Beträge nur in der Summe auf, nicht je Satz.

## Bankumsätze

Haben archiviert alle Bankumsätze aus sevDesk (`GET /CheckAccountTransaction`), aller Zahlungskonten und auch die, die keinem Vorgang zugeordnet sind: offene, private und Umbuchungen zwischen eigenen Konten ([#472](https://github.com/Speicherstadt/haben/issues/472)). Die Bankhistorie vor dem Wechsel ist damit vollständig, und offene Zahlungen am [Stichtag](lexoffice.md#stichtag) lassen sich gegen die Umsätze prüfen, etwa ein Zahlungseingang, den in sevDesk niemand zugeordnet hat. Haben bucht sie nicht und nimmt sie nicht in den Bankabgleich, wie den übrigen Altbestand. Jeder Umsatz kommt einmal an; ein neuer Abruf ergänzt nur neue, die Antwort von sevDesk bleibt unverändert gespeichert. Schlägt der Abruf der Umsätze fehl, nennt der Fortschritt den Fehler, und der übrige Umzug läuft weiter.

Der Jahresexport enthält sie unter `lexoffice/bankumsaetze.csv`, nach Buchungstag, mit Wertstellung und Gebühr, ohne die Tage, die Haben selbst führt: Deckt der Zeitraum eines Kontoauszugs oder Abrufs in Haben für das Konto mit derselben IBAN einen Tag ab, steht dieser Tag nur unter `bank/` aus Haben. Den letzten Tag eines Abrufs zählt Haben nur, wenn der Abruf nach diesem Tag lief. Ein einzelner Umsatz ohne Zeitraum reicht dafür nicht; im Zweifel bleibt der Umsatz aus sevDesk im Archiv, denn ein fehlender wiegt schwerer als ein doppelter. PayPal hat keine IBAN; dort gilt das nur, wenn es in sevDesk und in Haben genau ein PayPal-Konto gibt. Kasse und Konten ohne IBAN bleiben ganz aus sevDesk. Den Buchungstag liest Haben aus `entryDate`, die Wertstellung aus `valueDate`; die OpenAPI beschreibt beide Felder widersprüchlich, im Konto lag `entryDate` ein bis vier Tage nach `valueDate`.

### Anfangsbestand der Bankkonten

Zu jedem Bankkonto in Haben, das zu einem Zahlungskonto in sevDesk passt (gleiche IBAN, bei PayPal das PayPal-Konto), zeigt der Abgleich unter **Anfangsbestand der Bankkonten** den Stand in sevDesk am [Stichtag](lexoffice.md#stichtag) und vergleicht ihn mit dem Stand, mit dem Haben das Konto führt: Anfangssaldo des ersten Kontoauszugs oder Abrufs plus die Umsätze bis zum Stichtag, ohne bestätigte Dubletten ([#472](https://github.com/Speicherstadt/haben/issues/472)). Gebucht wird nichts.

Den Stand in sevDesk rechnet Haben aus den archivierten [Bankumsätzen](#bankumsätze). sevDesk rechnet ihn ebenso (`GET /CheckAccount/{id}/getBalanceAtDate` ist die Summe aller Umsätze, die sevDesk kennt, auch privater und offener); Haben ruft ihn je Konto am Tag des Abrufs ab und prüft daran das Archiv. Ein Kontostand der Bank ist das nur, wenn sevDesk alle Umsätze seit der Eröffnung des Kontos kennt.

- **Passt:** Beide Stände sind gleich.
- **Weicht ab:** Haben nennt den Unterschied. Prüfe den Kontoauszug zum Stichtag.
- **Unsicher:** Haben nennt den Grund, etwa wenn der Kontostand der Bank in sevDesk von der Summe der Umsätze abweicht (sevDesk kennt frühe Umsätze nicht), dem Archiv Umsätze fehlen, das Konto in Fremdwährung geführt ist, Haben zum Stichtag keinen Anfangssaldo hat oder den Kontoauszügen in Haben bis zum Stichtag Zeit fehlt.

**Bestätigen** übernimmt den Stand aus sevDesk, **Betrag festlegen** den vom Kontoauszug. Ein Konto in Fremdwährung lässt sich nur festlegen, in Euro zum Stichtag. Beides ist ein Nachtrag im Änderungsprotokoll; eine spätere Entscheidung ersetzt die frühere.

Bei GmbH und UG steht der bestätigte oder festgelegte Anfangsbestand danach in der [Eröffnungsbuchung](gmbh-abschluss.md#saldenvortrag-und-eröffnung-gmbh-und-ug) zum Tag nach dem Stichtag als Vorschlag: jedes Konto auf das Konto, auf das es bucht, also Banken auf die Bank (SKR03 1200, SKR04 1800) oder ihr eigenes [Sachkonto](bank.md#sachkonto), Zahlungsdienstleister auf ihr Verrechnungskonto oder Bank-Sachkonto, gegen 9000 Saldenvorträge; private Konten nicht, ihr Geld gehört nicht der Gesellschaft. **In die Buchung übernehmen** ergänzt das Formular, schon getippte Zeilen bleiben; steht ein vorgeschlagenes Bankkonto schon von Hand darin, übernimmt Haben nichts und nennt das Konto. Heben sich die Bestände auf, fehlt die Zeile auf 9000; gebucht wird erst mit **Buchen**. Konten ohne Entscheidung nennt der Vorschlag, statt sie zu übernehmen; ebenso Konten, deren Bestand zu einem anderen Stichtag bestätigt ist als dem der Eröffnung (bestätigt zum X, Eröffnung zum Y). Steht zu dem Tag schon eine Eröffnung, etwa aus dem DATEV-Stapel, entfällt der Vorschlag.

## Tags, Kontaktfelder und Verlauf

Haben hat noch keine Tags, keine eigenen Kontaktfelder und keine Notizen am Kontakt ([#2377](https://github.com/Speicherstadt/haben/issues/2377), [#2378](https://github.com/Speicherstadt/haben/issues/2378)). Damit nichts verloren geht, archiviert der Abruf sie unverändert, ohne Wirkung auf Buchung und Steuer; eine spätere Funktion kann sie über die Kennung in sevDesk nachziehen.

- **Tags** (`GET /Tag`, `GET /TagRelation`) an Rechnungen, Gutschriften, Belegen, Aufträgen und Kontakten. Die Belegansicht im Archiv nennt sie unter der Kategorie, der Jahresexport in der Spalte „Tags“ von `lexoffice/belege.csv` und `sevdesk/auftraege.csv`.
- **Eigene Kontaktfelder** (`GET /ContactCustomField` mit dem Namen aus `GET /ContactCustomFieldSetting`). Der Jahresexport enthält den Stand des letzten Abrufs in `sevdesk/kontaktfelder.csv`. Gebaut nach der [OpenAPI](https://api.sevdesk.de/openapi.yaml), an einem Konto mit eigenen Feldern nicht geprüft.
- **Verlauf** (Reiter „Verlauf“ in sevDesk, `GET /Feed`, in der OpenAPI nicht beschrieben): Notizen mit Zeit und Text und die Einträge, die sevDesk selbst schreibt, etwa „als neue Organisation hinzugefügt“ oder Statuswechsel eines Belegs. Notizen von Personen tragen den Typ 1; die übrigen Typen haben einen festen Text, eine Statusnummer oder einen Betrag. Eine nach dem Abruf bearbeitete Notiz kommt beim nächsten Abruf als weitere Fassung dazu, die frühere bleibt; eine gelöschte bleibt im Archiv. Der Jahresexport enthält den Verlauf des Jahres in `sevdesk/verlauf.csv` und die Notizen an Kontakten je Kontakt als Text in `sevdesk/kontaktnotizen.txt`.

Ein Abruf speichert eine Liste nur, wenn sie sich seit dem letzten geändert hat; gelesen wird je Liste der jüngste Stand, so bleiben die Tags auch dann lesbar, wenn später nur der Abruf der Tag-Namen scheitert. Kennt sevDesk einen der Endpunkte nicht, fehlt der Teil still; scheitert ein Abruf oder das Speichern, nennt ihn der Fortschritt, und der Umzug läuft weiter. Ein ungültiger Token (401, 403) beendet den Umzug wie in den übrigen Schritten.

## Dateistand

Fehlt einem Beleg eine Datei, hält Haben fest, warum. Fortschritt, Belegliste, Belegansicht, Abgleich und Jahresexport zeigen den Stand ([#345](https://github.com/Speicherstadt/haben/issues/345)):

| Stand | Wann | Im Abgleich |
| --- | --- | --- |
| Abruf fehlgeschlagen | sevDesk nennt eine Datei (`document`), gibt sie aber nicht heraus, oder eine Rechnung bzw. Gutschrift kommt ohne PDF | offen; ein neuer Abruf versucht es noch einmal. Nennt sevDesk die Datei dann nicht mehr, ist nichts mehr offen, wenn der Beleg eine andere Datei hat; sonst gilt „Ohne Datei, zu prüfen“, auch nach einer früheren Bestätigung |
| Ohne Datei, zu prüfen | Ein Beleg nennt keine Datei | offen, bis du es bestätigst |
| Ohne Datei, bestätigt | Du hast in der Quelle nachgesehen und es in der Belegansicht bestätigt | zählt getrennt, blockiert nicht |
| Ohne Beleg | Die Buchung nennt keinen Einzelbeleg oder ihre Datei fehlt im Export: der Accountable-Stapel, die Lexoffice-Sicherung bei einer Buchung ohne Beleg, oder WISO, das das Merkmal ohne GUID setzt | zählt nicht als fehlende Datei; im Accountable-Stapel ohne Beleg-GUID und ohne „Dokument Vorhanden“ und bei einer Ausgabe aus der Lexoffice-Sicherung mit dem Merkmal `ohneBeleg` bestätigst du es auf Wunsch, sonst bleibt es ein Merkmal der Buchung |
| Anhang fehlt | Das PDF ist da, das XML der E-Rechnung kam mit einem Fehler | offen; ein neuer Abruf versucht es noch einmal, meldet sevDesk dann ohne Fehler kein XML, ist nichts mehr offen |

Ein Beleg ohne Verweis auf eine Datei hat nicht sicher nie eine gehabt: In der API unterscheidet ihn kein Feld von einem Beleg, dessen Datei entfernt wurde. Deshalb bestätigst du „ohne Datei“ selbst; Haben speichert dazu deinen Namen, die Uhrzeit und deine Notiz. Eine Rechnung oder Gutschrift lässt sich nicht als „ohne Datei“ bestätigen: Jede fertige hat in sevDesk ein PDF. Die Bestätigung ändert nichts an der Steuer; für den Vorsteuerabzug braucht es weiter die Rechnung ([§ 15 Abs. 1 Nr. 1 UStG](https://www.gesetze-im-internet.de/ustg_1980/__15.html)).

Weitere Anhänge eines Belegs nennt die API nicht, nur die eine Datei unter `document`. Ob einem Beleg in sevDesk mehr Dateien gehören, sieht Haben deshalb nicht. Eine dort später hochgeladene Datei erkennt Haben am neuen `document` in der Belegliste ([Schritt 2, Punkt 10](sevdesk.md#schritt-2-kontakte-rechnungen-und-belege-abrufen)); Archivkopie und frühere Dateien bleiben. Ein Stand wird nie überschrieben: Jede Feststellung, Bestätigung und nachgeladene Datei ist eine neue Zeile, der Jahresexport führt sie in `lexoffice/dateistand.csv`. Ein Beleg aus einer Vorlage ohne eigene Datei steht beim Übernehmen erst als „laut sevDesk ohne Datei“ im Verlauf, die Meldung nennt die Vorlage; hängt Haben danach die Datei der Vorlage an ([Schritt 2, Punkt 9](sevdesk.md#schritt-2-kontakte-rechnungen-und-belege-abrufen)), folgt eine Zeile „Datei nachgeladen“ mit der Vorlage in der Meldung. Nach einem fehlgeschlagenen Abruf oder einer Bestätigung „ohne Datei“ bleibt der Stand: Die Datei der Vorlage ersetzt keine fehlende eigene Datei und keine Prüfung. Eine Bestätigung „ohne Datei“ lässt sich mit Grund zurücknehmen; sie steht danach als eigene Zeile „Bestätigung zurückgenommen“ im Verlauf. In sevDesk gilt der Beleg wieder als offen („Ohne Datei, zu prüfen“), im Accountable-Stapel und bei einer Ausgabe aus der Lexoffice-Sicherung steht er wieder als „Ohne Beleg“ und lässt sich erneut bestätigen. Belegansicht, Abgleich und die Spalte „Dateistand“ in `lexoffice/belege.csv` lesen die jüngste Zeile und zeigen denselben Stand. Offene Posten ohne Datei übernimmt Haben nicht, ebenso wenig einen mit Datei, solange der Abruf einer weiteren fehlschlug; die Liste nennt den Grund nach dem Stand.
