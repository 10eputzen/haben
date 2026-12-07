---
title: "Ohne eigenen Server"
description: >-
  Haben ohne eigenen Server: von den Maintainern gehostet oder über einen IT-Dienstleister aus dem
  Partnerprogramm. Was in der Doku dann für dich gilt und wie du auf den eigenen Server wechselst.
---

# Ohne eigenen Server

Haben ist Open Source und kostenlos selbst zu betreiben. Ohne eigenen Server buchst du das Hosting der Maintainer oder
lässt dir Haben von einem IT-Dienstleister einrichten. Die Software ist in jedem Fall dieselbe, mit allen Funktionen.

<a id="haben-gehostet"></a>

## Hosting der Maintainer

Die Maintainer hosten Haben als [Haben Cloud](https://haben.cloud/): deine eigene Instanz, Updates und tägliche
Backups übernehmen sie. Anbieter ist Teufel-IT ([Impressum](https://haben.cloud/impressum/)), nicht das Projekt. Das
Hosting finanziert die Entwicklung von Haben mit.

<a id="so-läuft-es-ab"></a><a id="häufige-fragen"></a>Was dabei ist, Preis, Buchung, Kündigung, AGB und den Vertrag
zur Auftragsverarbeitung findest du auf haben.cloud, dort auch eine Demo-Instanz auf Anfrage.

[Zum Hosting](https://haben.cloud/){ .md-button .md-button--primary } [Selbst betreiben](installation.md){ .md-button }

<a id="was-dabei-ist"></a><a id="selbst-betreiben-oder-gehostet"></a>

### Was in dieser Doku für dich gilt

- **Betrieb entfällt:** [Installation](installation.md) sowie [Backup und Updates](installation-backup.md) übernimmt
  das Hosting. Die [Anbindung](installation-anbindungen.md) für ELSTER ist eingerichtet.
- **ELSTER:** Du bestätigst die Datenschutzhinweise der Finanzverwaltung und lädst deine Zertifikatsdatei hoch. Eine
  eigene [Hersteller-ID](einrichtung-elster.md#hersteller-id-wer-ist-hersteller) brauchst du nicht.
- **Bank:** FinTS gibt es im Hosting nicht. Dabei liefen PIN und TAN über den Server der Maintainer; dafür braucht
  man eine Registrierung bei der BaFin als Kontoinformationsdienst, und die haben sie nicht
  ([§ 34 ZAG](https://www.gesetze-im-internet.de/zag_2018/__34.html),
  [Merkblatt ZAG der BaFin, B.VII](https://www.bafin.de/SharedDocs/Veroeffentlichungen/DE/Merkblatt/mb_111222_zag.html)).
  Die Umsätze holst du über [Enable Banking](bank.md#automatischer-abruf) mit deinem eigenen Zugang dort oder
  importierst sie als Datei. Den Schlüssel von Enable Banking lädst du unter **Einstellungen › Bank** hoch, als
  Redirect URL gibst du `https://<name>.haben.cloud/api/bank/callback` an ([einrichten](installation-anbindungen.md#kontoabruf-enable-banking)).
- **KI-Auslesung:** Optional, mit Claude. Deinen Anthropic-Schlüssel trägst du in den
  [Einstellungen](einrichtung.md#ki-auslesung-von-belegen) ein.
- **Alles andere**, von den [ersten Schritten](einrichtung.md) bis zur E-Bilanz, gilt wie beschrieben.

<a id="partnerprogramm"></a>

## Mit einem IT-Partner

IT-Dienstleister und Hoster richten Haben für ihre Kunden ein und betreuen es, auf eigenen Servern oder beim
Hosting der Maintainer. Sie werden Partner über das
[Partnerprogramm der Speicherstadt](https://speicherstadt.org/partner/). Was sie beim Hosting bekommen, steht auf
[haben.cloud](https://haben.cloud/#partner). Für Steuerberatungen und ihre Mandanten gibt es dort
[eigene Konditionen](https://haben.cloud/#steuerberatung).

<a id="kein-lock-in"></a>

## Wechseln

Deine Daten binden dich nicht an das Hosting. Das [Jahresarchiv](auswertungen.md#jahresexport) und den
[DATEV-Export](auswertungen.md#datev-export-für-die-steuerberatung) lädst du jederzeit selbst herunter. Für den
eigenen Server bekommst du das vollständige Backup mit den Schlüsseln der Instanz und dem Passwort des Backups.
Festschreibungen, Änderungsprotokoll und Siegel kommen unverändert mit.

1. Umziehen, wie unter [Auf einen anderen Server umziehen](installation-backup.md#auf-einen-anderen-server-umziehen)
   beschrieben. Die Anmeldung mit Passwort lässt du in deiner gehosteten Instanz zu und notierst dort den Prüfwert.
   Dann forderst du das Backup an. Das Hosting hält deine Instanz an und macht das letzte Backup.
2. Für ELSTER [ERiC laden](einrichtung-elster.md#schritte) und die eigene
   [Hersteller-ID](einrichtung-elster.md#hersteller-id-beantragen) beantragen, bis dahin über
   [Mein ELSTER](elster-abgabe.md) abgeben. Auf dem eigenen Server geht auch [FinTS](bank-fints.md); die
   Registrierungsnummer bringt das offizielle Image mit.

Die Aufbewahrungspflicht für deine Unterlagen bleibt bei dir, auch nach dem Ende des Vertrags.

## Fragen

Fragen zur Bedienung beantworten wir öffentlich in den [Discussions](https://github.com/Speicherstadt/haben/discussions),
im [Discord](https://discord.gg/CT2GQytSYH) oder in den [Issues](https://github.com/Speicherstadt/haben/issues), damit
alle etwas davon haben. Fragen zum Hosting, zu einer Buchung oder zur Partnerschaft gehen über das
[Kontaktformular](https://haben.cloud/kontakt/).
