# Umzug aus WISO

Liest den CSV-Export der Buchungen aus WISO EÜR & Kasse oder WISO Steuer (Modul EÜR) und übernimmt jede Buchung als Archivbeleg mit Zahlung. Wie man umzieht, steht für Nutzer in [`docs/wiso.md`](../../../../../docs/wiso.md).

## Voraussetzungen

- In WISO `Daten Export › Buchungen als CSV-Datei`, die 18 Spalten wie geliefert (Semikolon, deutsche Beträge).
- Kontenrahmen in Haben wie in WISO (SKR03 oder SKR04); er kommt aus den Firmendaten.
- Kein Zugang über eine API: WISO bietet keine.

## Pflege

Wer das Plugin pflegt, sein Stand und der Tag der letzten Prüfung stehen in `plugin.ts` im Feld `pflege`; die Oberfläche zeigt sie unter **Archiv › Umzug**.

| Geprüft | Womit |
| --- | --- |
| Buchungs-CSV | Beispielzeilen in den Tests (`packages/import/src/wiso/parse.test.ts`, `apps/web/src/server/modules/archiv/wiso.test.ts`); ein echter Export ist nicht im Repository |

Die Kontakt- und Anlagenlisten (PDF) und der GoBD-Abgleich gehören noch nicht zum Plugin, sie laufen wie bisher über `packages/import/src/wiso`.
