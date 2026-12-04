---
title: "Gehostet oder mit Partner"
description: >-
  Haben ohne eigenen Server: eigene Instanz für 12,90 € im Monat, mit Updates, Backups, ELSTER und
  FinTS; Partnerprogramm für IT-Dienstleister und Steuerberatungen.
---

# Gehostet oder mit Partner

## Haben gehostet

Haben ist Open Source und kostenlos [selbst zu betreiben](installation.md). Wer keinen Server pflegen will, bucht bei
uns eine eigene Instanz, mit allen Funktionen und ohne Tarife. Anbieter ist Teufel-IT, die Firma des Maintainers
([Impressum](https://teufel-it.de/de/impressum/)); das Hosting finanziert die Entwicklung von Haben mit.

**12,90 € im Monat** oder **129 € im Jahr**, zuzüglich Umsatzsteuer, für Unternehmer, nicht für Verbraucher. Du zahlst
über Stripe per SEPA-Lastschrift, Karte, Apple Pay oder Google Pay.

[Monatlich buchen](https://buy.stripe.com/bJe3cu9oU8lW3Q3ghc7wA00){ .md-button .md-button--primary } [Jährlich buchen](https://buy.stripe.com/3cI8wO0SodGg72f2qm7wA01){ .md-button }

Erst ausprobieren? Eine kostenlose Demo-Instanz bekommst du auf Anfrage an [info@teufel-it.de](mailto:info@teufel-it.de).

### Was dabei ist

- **Eigene Instanz** unter `dein-name.haben.app` mit eigener Datenbank, bei netcup in Nürnberg. Die verschlüsselten
  Backups liegen zusätzlich bei Cloudflare R2.
- **Updates und tägliche Backups** übernehmen wir.
- **ELSTER mit unserer [Hersteller-ID](einrichtung-elster.md#hersteller-id-wer-ist-hersteller):** Du beantragst
  keine eigene und lädst nur dein ELSTER-Zertifikat hoch.
- **[FinTS](bank-fints.md) mit unserer Registrierungsnummer:** Du verbindest dein Konto mit PIN und TAN, etwa bei
  Sparkassen, Volks- und Raiffeisenbanken.
- **Hilfe per E-Mail** bei Störungen, Zugang, Updates und Backups. Steuerberatung ist das nicht.

Für die [KI-Auslesung von Belegen](einrichtung.md#ki-auslesung-von-belegen) brauchst du einen eigenen API-Schlüssel von
Anthropic.

### Selbst betreiben oder gehostet

Die Software ist in beiden Fällen dieselbe, mit allen Funktionen. Der Unterschied ist, wer sich kümmert:

- **Selbst betrieben:** kostenlos auf deinem Server. Updates und Backups machst du, die Hersteller-ID für ELSTER (Tage
  bis Wochen) und die Registrierungsnummer für FinTS beantragst du selbst.
- **Gehostet:** 12,90 € im Monat, und das alles übernehmen wir.

### Kein Lock-in

Haben ist Open Source unter der AGPL. Du kündigst zum Ende des bezahlten Zeitraums im
[Kundenportal](https://billing.stripe.com/p/login/bJe3cu9oU8lW3Q3ghc7wA00), wo du auch Zahlungsart und Rechnungen
findest, oder mit einer Nachricht an uns. Deine Daten nimmst du mit: das [Jahresarchiv](auswertungen.md#jahresexport)
und den [DATEV-Export](auswertungen.md#datev-export-für-die-steuerberatung) jederzeit selbst, auf Wunsch ein vollständiges
Backup, mit dem du Haben auf einem eigenen Server [weiterbetreibst](installation-backup.md#wiederherstellen).

Nach dem Vertragsende kannst du dich noch 30 Tage anmelden, dann löschen wir Instanz und Backups. Die
Aufbewahrungspflicht für deine Unterlagen bleibt bei dir.

### So läuft es ab

1. Du buchst, nennst den Wunschnamen deiner Instanz und bestätigst die [AGB](gehostet-agb.md) mit dem
   [Vertrag zur Auftragsverarbeitung](gehostet-avv.md).
2. Wir richten die Instanz ein, in der Regel innerhalb eines Werktags.
3. Mit der Adresse und dem Einrichtungscode aus unserer E-Mail legst du dein Konto an
   ([Erste Schritte](einrichtung.md#konto-anlegen)). Dein Passwort kennst nur du.

### Häufige Fragen

**Wer kommt an meine Daten?** Du und die Zugänge, die du selbst anlegst, etwa einen
[Lesezugang für die Steuerberatung](steuerberatung.md). Auf den Server kommt nur der Inhaber von Teufel-IT. Er sieht
Inhalte nur, wenn es für Betrieb und Störungen nötig ist oder du um Hilfe bittest. Dein ELSTER-Zertifikat und
Zugangsdaten zu angebundenen Diensten liegen verschlüsselt in der Datenbank. Die Einzelheiten regelt der
[Vertrag zur Auftragsverarbeitung](gehostet-avv.md).

**Was, wenn ihr aufhört?** Dann kündigen wir mindestens drei Monate vorher und erstatten im Voraus Gezahltes anteilig.
Mit dem Backup betreibst du Haben selbst weiter; der Code bleibt offen.

**Mehrere Firmen, Single Sign-on, eigene Domain oder Betreuung vor Ort?** Schreib an
[info@teufel-it.de](mailto:info@teufel-it.de).

## Partnerprogramm

IT-Dienstleister, Hoster und Steuerberatungen, die Haben für ihre Kunden einrichten und betreuen, werden Partner über das
[Partnerprogramm](https://speicherstadt.org/partner/): 30 % Rabatt auf gehostete Instanzen, den Preis für ihre Kunden
legen sie selbst fest. Zum Ausprobieren gibt es eine kostenlose Demo-Instanz; wer jetzt Partner wird, zahlt im ersten
Jahr keine Partnergebühr.

## Fragen

Fragen zur Bedienung beantworten wir öffentlich in den [Discussions](https://github.com/Speicherstadt/haben/discussions),
im [Discord](https://discord.gg/CT2GQytSYH) oder in den [Issues](https://github.com/Speicherstadt/haben/issues), damit
alle etwas davon haben. Größere Einführungen übernehmen wir als bezahltes Projekt.
