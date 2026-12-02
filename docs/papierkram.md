---
title: Umzug aus Papierkram
description: Kontakte, Belege, Angebote und Bankumsätze aus Papierkram in Haben sichern und abgleichen.
---

# Umzug aus Papierkram

1. Öffne in Haben **Archiv › Umzug** und wähle **Papierkram**.
2. Gib die Subdomain und den API-Schlüssel deines Papierkram-Kontos ein. Bei `firma.papierkram.de` ist die Subdomain `firma`. Prüfe und speichere den Zugang. Haben liest die Daten aus Papierkram. [API-Hilfe von Papierkram](https://www.papierkram.de/hilfe/api/)
3. Starte den Abruf. Der Fortschritt zeigt die Zahl der archivierten Angebote und Bankumsätze sowie offene Punkte. Ist das API-Monatskontingent ausgeschöpft, starte den Abruf erneut, sobald wieder Kontingent verfügbar ist. Haben erkennt bereits archivierte Einträge wieder.
4. Ergänze die Buchungs- und Steuerexporte sowie die Kontoauszüge und vergleiche die Daten je Jahr mit Papierkram.

Kontakte findest du unter **Kontakte**, Ausgangsrechnungen und Eingangsbelege im **Archiv**, Angebote unter **Auftragsdokumente**. Die Bankumsätze des Altbestands liegen im Jahresarchiv unter `lexoffice/bankumsaetze.csv`. Tage, für die Haben das Konto bereits selbst führt, stehen im Bankteil des Jahresarchivs.

Öffne unter **Archiv › Belege** einen Papierkram-Ausgabebeleg. Unter **Positionen aus Papierkram** siehst du die Bezeichnung, die Quellkategorie, den Steuersatz und den Bruttobetrag je Position, soweit sie vorliegen.

## Originaldateien und Zahlungen prüfen

Lade in Papierkram unter **Einstellungen › Export** die Jahres-ZIP herunter und prüfe fehlende Originaldateien und Anhänge daran. Für die Übernahme offener Posten braucht jede Zahlung einen Nachweis mit Datum, Betrag und Bezug zum Beleg. Prüfe dafür die Zahlungsbuchungen im Bank- oder Kassenkontenblatt. Fasst das Kontenblatt mehrere Zahlungen zusammen, prüfe die einzelnen Zahlungen anhand der Originalunterlagen. [Datenexport aus Papierkram](https://www.papierkram.de/hilfe/datenexport/) · [Kontenblätter aus Papierkram exportieren](https://www.papierkram.de/hilfe/summen-und-saldenliste/#kontenblatter-exportieren)

Wenn ein Abruf fehlgeschlagen ist oder Originalanhänge zu prüfen sind, öffne den Papierkram-Beleg unter **Archiv › Belege**. Entpacke die Jahres-ZIP und wähle unter **Dateistand** die passende **Originaldatei**. Mit **Dateistand speichern** ergänzt du jeweils eine Datei bis 20 MB. Der automatische PDF-Abruf hat dieselbe Grenze. Sichere größere Originaldateien aus der Jahres-ZIP in deinem eigenen Archiv.

Für den Abschluss braucht eine Ausgangsrechnung ihr Original-PDF. Bei einem Eingangsbeleg genügt als Original auch ein Bild oder eine lesbare E-Rechnungs-XML. Markiere **Alle Originaldateien mit Papierkram abgeglichen** nach der Sichtprüfung und speichere den Dateistand. Bereits vorhandene Dateien musst du dabei nicht erneut hochladen. Der Dateiverlauf hält die Bestätigung mit Namen und Zeitpunkt fest.

## Laufender Bankabgleich

Im **Abgleich je Jahr** siehst du die archivierten Bewegungen pro Quellkonto und Währung. Vergleiche Anzahl, Zuflüsse und Abflüsse mit deinen Unterlagen. Die Summen sind Bewegungen im Archiv und kein Kontostand oder Vollständigkeitsnachweis.

Für den laufenden Abgleich wählst du in Haben unter **Bank** das entsprechende Konto und importierst einen Originalauszug der Bank, möglichst CAMT.053. Prüfe, dass der Zeitraum zusammenhängend ist und sich mit bereits importierten Auszügen nicht überschneidet. Vor dem ersten automatischen Abruf wählst du unter **Umsätze abrufen ab** den Tag nach dem letzten Tag, den der importierte Auszug abdeckt. [Bankimport in Haben](bank.md#so-gehst-du-vor) · [Beginn des Bankabrufs](bank.md#welche-umsätze-abgerufen-werden)

Stelle Papierkram erst ab, wenn du die Originale, den Bankbestand und die weitere Bearbeitung der offenen Posten geprüft hast.
