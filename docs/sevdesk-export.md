---
title: "Umzug aus sevDesk ohne REST-API: Export übernehmen"
description: >-
  sevDesk-Export Buchungsdaten & Belegbilder in Haben übernehmen, Abgleich je Jahr aus dem Export und
  was der Export anders enthält als die REST-API.
---

# sevDesk ohne REST-API

Gehört die REST-API nicht zu deinem sevDesk-Tarif ([Voraussetzungen](sevdesk.md#ohne-rest-api)), läuft der [Umzug aus sevDesk](sevdesk.md) nur über die Exporte. Unter **Steuern › Mein Steuerberater** den Datei-Export **Buchungsdaten & Belegbilder** je Geschäftsjahr erstellen, mit Belegbildern und mit den Häkchen für festgeschriebene Daten und für offene Rechnungen und Belege; ohne sie fehlen diese im Export ([sevDesk-Hilfe: Export](https://hilfe.sevdesk.de/de/articles/9373838-export)). Die ZIP-Datei enthält den Buchungsstapel und die Stammdaten (Kontakte des Zeitraums) als DATEV-kompatible CSV sowie die Belegbilder der Ein- und Ausgangsrechnungen. Lade sie unter **Bisherige Buchhaltung** „sevDesk“ bei **DATEV-Export übernehmen** unter „Oder Export-ZIP hochladen“ hoch (höchstens 100 MB je Datei, sonst kürzere Zeiträume exportieren). Die Stammdaten (`EXTF_GP_Stamm_….csv`) übernimmst du mit Debitor und Kreditor über den [CSV-Import der Kontakte](csv-import.md#kontakte-aus-datev). Dazu kommt der GoBD-Export ([Schritt 4](lexoffice.md#schritt-4-exporte-ablegen)), wie beim [Weg ohne API bei Lexoffice](lexoffice.md#nur-über-die-exporte).

## Export übernehmen

„Hochladen und prüfen“ liest die ZIP-Datei und zeigt, was übernommen wird; angelegt ist dann noch nichts. Eine ZIP-Datei, die nicht der Export von sevDesk ist, lehnt Haben mit Grund ab. „Übernehmen“ legt danach unveränderlich ab:

- die ZIP-Datei als **Sonstiges** und den Buchungsstapel daraus als **DATEV-Buchungsstapel**,
- je Beleg einen Beleg im Archiv mit seinem Belegbild, zu finden unter **Belege** mit der Quelle „sevDesk-Export“. Ein Beleg ist eine Buchung mit Beleglink; Buchungen mit Netto oder Steuer in der Beleginfo, aber ohne Beleglink, werden ein Beleg ohne Belegbild.

Einnahme oder Ausgabe richtet sich nach der Buchung, nicht nach dem Ordner in sevDesk:

- **Erlöskonto:** Einnahme; im Soll gebucht, etwa eine Gutschrift, mindert sie die Einnahmen. Das gilt auch für einen Beleg aus dem Rechnungseingang auf einem Erlöskonto; der Hinweis „Richtung prüfen“ nennt ihn.
- **Aufwandskonto:** Ausgabe. Eine Gutschrift aus dem Rechnungsausgang im Soll mit Vorsteuer (BU 8 oder 9), etwa für Honorar oder Provision, ist eine Abrechnung im Gutschriftverfahren (§ 14 Abs. 2 Satz 5 UStG): Ausgabe-Gutschrift mit Vorsteuer wie beim Abruf über die API, ohne Hinweis.
- **Andere Konten** (Darlehen, Privat, Steuern, Zinsen, Anlagen): Einnahme, wenn das Konto im Haben steht (Geld kommt herein), sonst Ausgabe, immer mit positivem Betrag.

Ein Beleg in Fremdwährung ohne Netto und Steuer in der Beleginfo hat keinen Euro-Betrag. Haben legt ihn nicht an, nennt ihn im Fortschritt mit Grund und behält ihn nur in ZIP-Datei und Buchungsstapel; trage ihn bei Bedarf von Hand ein.

Einnahmen, Ausgaben und Umsatzsteuer eines Jahres nimmt der [Abgleich](sevdesk.md#schritt-3-5-und-6) aus dem Buchungsstapel nach Kontenbereich, nicht aus diesen Belegen; ein Darlehen zählt dort also weder als Einnahme noch als Ausgabe. Offene Posten legt der Export nicht an, weil er keinen Zahlungsstand je Beleg kennt; trage sie von Hand ein.

Doppelt angelegt wird nichts:

- Ein zweiter Upload derselben oder einer neueren ZIP-Datei überspringt Belege, die es schon gibt; ein fehlendes Belegbild hängt er an.
- Liegen ZIP-Datei oder Buchungsstapel schon im Archiv, etwa auf dem früheren Weg als **Sonstiges** und **DATEV-Buchungsstapel**, bleibt es bei der vorhandenen Datei. Belegt ein anderer Buchungsstapel den Zeitraum schon, legt Haben den aus der ZIP-Datei nicht an und sagt das.
- Buchungen eines Belegs, die in ein anderes Jahr fallen (etwa eine Zahlungsdifferenz am 2. Januar zu einer Rechnung vom November), legt sevDesk unter `abweichende Wirtschaftsjahre/<Jahr>/` in einen eigenen Stapel. Haben übernimmt ihn, zählt ihn im Abgleich aber nicht als Buchungsstapel jenes Jahres und lässt dessen eigenen Stapel danach noch zu. Liegt ein Stapel des Exports schon im Archiv, kommt sein Nebenstapel nicht noch einmal dazu.
- In einem Jahr mit Belegen aus der API ergänzt der Export nur fehlende Belegbilder an vorhandenen Belegen. Belegnummer und Belegdatum müssen genau einen API-Beleg ergeben. Einnahme oder Ausgabe muss ebenfalls übereinstimmen. Haben berücksichtigt die DATEV-Schreibweise der Nummer, damit auch wiederkehrende Nummern dem richtigen Datum zugeordnet werden. Mehrdeutige Zuordnungen sowie leere oder ungeeignete Dateien werden ausgelassen. Die Vorschau zählt die Hinweise und zeigt bis zu 50 davon. In der Belegansicht ist die Herkunft als „aus dem DATEV-Export von sevDesk“ sichtbar. Ein Bild wie JPG oder PNG macht die Datei im Archiv verfügbar. Für die Übernahme einer offenen Ausgangsrechnung ist weiterhin das Rechnungs-PDF erforderlich.

## Abgleich für Jahre aus dem Export

Statt „Belege und Rechnungen per API abgerufen“ zeigt der Abgleich „Belege aus dem sevDesk-Export übernommen“, mit Zahlen für die Zustände eines Belegs:

- **mit Datei:** Beleglink und Belegbild im Export;
- **Datei fehlt im Export:** Die in `document.xml` genannte Datei fehlt in der ZIP. Hier zählen auch offene Beleglinks, wenn Dateilisten fehlen oder Einträge daraus unlesbar sind. Die Vorschau nennt den Grund. Das hält „Jeder Beleg hat eine Datei“ offen. Ist eine ganze `document.xml` ungültig, weist Haben den Export ab.
- **ohne Belegbild im Export:** Der Beleg hat keinen Beleglink oder der Link steht in keiner der vollständig gelesenen Dateilisten (`document.xml`). Letzteres kommt in Buchhaltungsversion 2.0 auch bei Belegen ohne Bild vor.

Die Vorschau zählt „ohne Belegbild im Export“ und „Datei fehlt im Export“ getrennt. Der Link **Belege mit fehlender Datei ansehen** blendet Exportbelege ohne erwartetes Bild aus. In der vollständigen Archivliste bleiben sie sichtbar.

Für ältere Importe nutzt Haben den damals gespeicherten Dateinamen. Fehlende Dateilisten aus dem ursprünglichen Export lassen sich daraus nicht rekonstruieren.

Bei „Jede Buchung mit Belegnummer findet ihren Beleg“ findet eine Buchung mit Beleglink ihren Beleg nur über dessen Kennung, auch die weiteren Zeilen desselben Belegs. Zwei Belege mit derselben Nummer zählen so getrennt; Zahlungen ohne Beleglink finden ihren Beleg weiter über die Nummer.

Ein Jahr aus dem Export wird bei **Soll-Versteuerung** vollständig, wenn alle Prüfungen aufgehen. Bei **Ist-Versteuerung** bleibt „Zahlungshistorie vollständig“ offen: Der Export ordnet Zahlungen keinem Beleg zu, die Umsatzsteuer je Monat lässt sich daraus nicht ableiten. Vergleiche sie mit den Voranmeldungen in sevDesk.

## Was der Export anders enthält als die API

Verglichen an einem Konto mit Buchhaltungsversion 1.0 und SKR03, Jahr 2024: 210 Belege aus dem Export gegen 218 Rechnungen, Belege und Gutschriften aus der API ([#472](https://github.com/Speicherstadt/haben/issues/472)). Version 2.0 ist nicht verglichen.

- **Vollständigkeit:**
    - Jeder Beleg aus dem Export hat seine Entsprechung in der API, mit gleichem Datum.
    - Umgekehrt fehlen nur Vorlagen wiederkehrender Belege (in der API `voucherType` RV); sie sind keine Belege.
    - Belege auf Darlehens-, Privat- und Zinskonten stehen mit Netto und Steuer in der Beleginfo im Stapel, aber ohne Belegbild (19 von 218).
- **Belegbilder:** Der Export hat auch Bilder, wo die API keine Datei meldet (8 Belege, alle zu einem wiederkehrenden Beleg).
- **Belegnummern:** Wiederkehrende Belege teilen ihre Nummer (bis zu 9 Belege je Nummer); erst das Datum unterscheidet sie. Zeichen außerhalb des DATEV-Zeichensatzes fehlen (siehe [Schritt 3, 5 und 6](sevdesk.md#schritt-3-5-und-6)).
- **Fremdwährung:** Im Umsatz steht der Betrag in der Fremdwährung, Netto und Steuer in der Beleginfo stehen in Euro. `Kurs` und `Basis-Umsatz` sind leer.
- **Gutschriften für Honorar und Provision** liegen im Ordner Rechnungsausgang, sind aber auf einem Aufwandskonto im Soll mit BU 9 gebucht (Konten 31xx, 47xx, 49xx; Exporte vom November 2026), siehe [Export übernehmen](#export-übernehmen).
- **Was nur die API hat:** Positionen, Steuerregel, Zahlungsstand und die Zuordnung der Zahlungen zu Belegen, Angebote und Aufträge.
- **Kopf des Stapels:** Der Kontenrahmen steht nicht darin; Haben nimmt den aus den Firmendaten. Ein Export umfasst höchstens ein Wirtschaftsjahr.
