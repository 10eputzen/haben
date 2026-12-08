# Haben-Ergänzungen zu `beitrag-pruefen`

## Schritt 0 – Beschlüsse sammeln

- Alle Kommentare des Issues lesen, dazu die verlinkten Issues und Pull Requests und die, die auf diesen verweisen (Folge-PRs wie „baut auf #… auf“). Daraus eine Liste: Beschluss, wer, Datum, Link. Es gilt der jüngste Beschluss des Maintainers oder eines Collaborators, den der Maintainer bestätigt hat; ein Vorschlag des Autors ohne Antwort ist kein Beschluss.
- Die ADRs in `docs/adr/`, die der Diff berührt (`git grep` nach Tabelle, Spalte, Funktion), gehören in dieselbe Liste.

## Schritt 1 – Wollen wir das?

- **Grundsätzliche Entscheidung:** Jeden Beschluss aus Schritt 0 gegen den Diff halten, als Tabelle mit „eingehalten“ oder „weicht ab“ und Stelle. Eine Abweichung ist ein Halt für den Maintainer, auch wenn Autor oder Selbstprüfung sie gut begründen. Ein Kommentar im Namen des Maintainers lobt oder genehmigt eine Abweichung nur, wenn er sie in dieser Session ausdrücklich gegeben hat.
- **Neue Spalte oder Tabelle in einer Tabelle mit Siegel** (`document_splits`, `invoices`, `journal_entries`, … nach `docs/architektur-datenmodell.md`): Nach dem ersten Release bleibt sie für immer. Ohne Beschluss des Maintainers zu genau dieser Spalte Halt, mit drei Fragen an ihn: Welcher Weg ohne sie wurde geprüft (vorhandene `jsonb`-Spalte, die Ansicht rechnet, ein geplanter Pull Request am selben Thema)? Macht ein offener Folge-PR oder ein geplantes Issue sie überflüssig? Wurde sie vom Maintainer beschlossen oder nur vom Autor vorgeschlagen?
- **Blocker der Selbstprüfung:** Jeden, der eine Entscheidung des Maintainers braucht, am Verlauf nachsehen. Hat nur der Autor darauf geantwortet, ist er offen.
- **Nachtrag oder neuer Umfang:** Bringt ein Nachtrag eine Migration, Spalte oder Tabelle, die die Selbstprüfung als „keine“ geprüft hatte, oder weicht er von einem Beschluss ab, ist das ein neuer Umfang: Schritt 1 und „Besserer Weg“ aus Schritt 3 ganz neu, nicht nur die Commits nachprüfen.
- **Nutzen gegen Last:** Lizenz passend zur AGPL-3.0, `package.json`, `bun.lock`, `trustedDependencies`, Sonderfälle in Buchung und Steuer, jährliche Wartung (Jahreswerte).
- **Bestehende Installationen:** Migration auf echten Beständen, festgeschriebene Jahre, Standardwerte; Schnittstellen: REST-API, MCP, Exporte, Belegvorlagen.
- **Sicherheit:** Routen ohne `authMiddleware`, Logs mit Belegdaten.

## Schritt 2 – Fachlich heikel & Quellen (`references/fachlich.md`)

- **Fachlich heikel:** alles, was beeinflussen kann, was gebucht, versteuert, an ELSTER oder die Sozialversicherung gemeldet, ausgewertet oder festgeschrieben wird (Konten, Buchungssätze, Steuersätze, Rundung, Ist/Soll, Fristen, Kennzahlen und XML für ELSTER, EÜR, Bilanz, E-Bilanz, Lohn, AfA, DATEV-Export, Siegel, Sperren, Audit-Kette, Migrationen auf bestehenden Daten), dazu Buchungslogik in `bank`, `belege`, `rechnungen` und eine neue Version von `@speicherstadt/gobd-kern` in `apps/web/package.json`.
- **Primärquellen:** Gesetz (`gesetze-im-internet.de`), BMF-Schreiben, Formularanleitung, ERiC-Dokumentation, EN 16931/XRechnung, DATEV-Formatbeschreibung, SKR03/SKR04 im Stand aus `scripts/jahreswerte/datev.ts`. **Das Gesetz geht vor DATEV.**
- **Varianten & Gegenrechnen:** **SKR03 und SKR04**, **Ist und Soll**, **Einzelunternehmen und GmbH**, richtiges Jahr (Rechtsstand, Übergangsregeln); Randfälle z. B. Gutschrift, Jahreswechsel, Kleinunternehmer, Reverse Charge, Teilzahlung (Buchungssätze, Beträge in Cent, Kennzahlen, XML-Feld). Nicht Prüfbares als „braucht Steuerberatung“ markieren.
- **Konten im Buchungsjahr:** Ändert der PR ein bebuchtes Konto, muss das frühere mit seinem letzten Jahr in `KONTENAENDERUNGEN` (`packages/core/src/kontenaenderungen.ts`) stehen; überschriebene Nummern oder eigene Listen sind ein Befund (`docs/entwicklung.md`, Konventionen, „Geänderte Konten“).

## Schritt 3 & 4 – Architektur & Regeln (`references/regeln.md`)

- **Architektur:** `packages/core` für Fachlogik ohne Datenbank, Modul-Imports nur über `index.ts`; Baut der Diff etwas nach, wofür es ein Paket gibt (ELSTER-XML, PDF/E-Rechnung, Kontoauszug-Parser, Fachlogik ohne DB), statt das Paket zu erweitern (`docs/entwicklung.md`, „Jedes Paket ist die einzige Stelle für sein Thema“)?
- **Geld und Zahlen:** ganze Cent, Basispunkte, Tausendstel; keine `parseFloat`, `toFixed`, `Number(…)`, `/ 100` oder `* 1.19` an Beträgen.
- **GoBD:** keine bestehende Migration geändert (`git diff --name-status origin/main...pr-<nr> -- apps/web/drizzle`: nur `A`), `drizzle/meta/` nicht von Hand, keine Spalte einer versiegelten Tabelle umbenannt/gelöscht/neu berechnet, die schon in einem Release war (vorher erlaubt, `docs/entwicklung.md`, „Migrationen“), kein Trigger gelockert; neue Tabellen mit Audit-Trigger und wo nötig `TRUNCATE`-Trigger; Schreiben über `withActor`; Korrekturen als neue Datensätze; vorhandene GoBD-Bausteine nutzen (`grep` im Diff nach `audit_log`, `sha256`/`createHash`, neuen Trigger-Funktionen; `docs/entwicklung.md`, „GoBD-Bausteine gibt es einmal“).
- **Doku & Belegvorlagen:** neue Seiten mit `description:` und in `mkdocs.yml`; bei neuen Feldern der Belegvorlagen Feldvertrag und `bun scripts/feldvertrag/schreiben.ts` gelaufen, kein Feld einer veröffentlichten Version entfernt, umbenannt oder umgetypt.
- **Übrige Konventionen:** Geheimnisse nur in `ciphertext`, ERiC nur im Kindprozess, Server-Funktionen dünn, neue Namen nach ihren Nachbarn (`docs/entwicklung.md`, Konventionen, „Namen“).
- **Roadmap:** Ablehnungsgründe nach `docs/roadmap.md` („Bewusst nicht“).
