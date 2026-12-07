---
title: "Finanzamt: Bescheide aus dem ELSTER-Postfach abrufen"
description: >-
  Steuerbescheide und Mitteilungen aus dem ELSTER-Postfach abholen und dem Finanzamt über ELSTER
  schreiben, ohne Mein ELSTER zu öffnen.
---

# Finanzamt

Unter **Finanzamt** holst du Bescheide aus deinem ELSTER-Postfach und schreibst dem Finanzamt über ELSTER, ohne Mein ELSTER zu öffnen. Lohnsteuer-Anmeldung und Lohnsteuerbescheinigung stehen unter [Lohn](lohn.md#lohnsteuer-anmeldung). Die Nachricht geht an das Finanzamt der Steuernummer aus den Einstellungen; für Einzelunternehmer ist das meist dieselbe Steuernummer wie für die Einkommensteuer. Gesendet wird mit Zertifikat und PIN wie unter [Abgabe an ELSTER](elster-abgabe.md#direkt-aus-haben).

## Bescheide aus dem ELSTER-Postfach

**Postfach abrufen** holt alles Neue aus deinem ELSTER-Postfach: Steuerbescheide (Einkommensteuer, Umsatzsteuer, Gewerbesteuer-Messbescheid und andere), Mitteilungen des Finanzamts und die Daten zum Steuerbescheid. Die Dokumente landen im Dokumentenspeicher und stehen in der Liste mit Art, Jahr und Bescheiddatum; ein Klick öffnet das PDF.

Damit Bescheide dort ankommen, musst du in Mein ELSTER einmal der elektronischen Bekanntgabe zustimmen. Bescheide, die nur per Brief kommen, kann Haben nicht abholen.

Haben bestätigt ELSTER die Abholung dessen, was vollständig gespeichert ist. ELSTER erwartet die Bestätigung innerhalb von 24 Stunden, sonst droht die Sperre der Hersteller-ID. Scheitert sie, zeigt die Seite einen Hinweis; der nächste Abruf holt sie nach. Abgeholte Dokumente legt Haben nicht doppelt ab; jeder Abruf wird mit dem XML unveränderlich gespeichert.

Mit dem Haken **Nur Testübermittlung** unter dem PIN-Feld liest der Abruf nur die Test-Datenbank; im [simulierten Modus](elster-abgabe.md#simulierter-modus) liefert er einen erfundenen Testbescheid. Ohne eigene Hersteller-ID nimmt ERiC keinen Abruf an; dann steht statt PIN-Feld und Knopf ein Link auf [Hersteller-ID beantragen](einrichtung-elster.md#hersteller-id-beantragen).

### Automatisch abrufen

Mit Hersteller-ID und eingerichtetem ERiC kannst du beim Abruf „PIN verschlüsselt speichern und täglich automatisch abrufen“ wählen. Haben ruft dann sofort echt ab und speichert die PIN erst, wenn das klappt. Danach holt der Hintergrundjob das Postfach höchstens alle 20 Stunden selbst ab und bestätigt die Abholung; die 24-Stunden-Frist für die Bestätigung ist damit automatisch eingehalten. Ohne eigene Hersteller-ID ruht der automatische Abruf; die Seite sagt das, und „Ausschalten“ löscht die PIN wie sonst.

Die PIN liegt wie das Zertifikat verschlüsselt in der Datenbank; im Audit-Log steht nur, wann sie gespeichert wurde. Wer Datenbank und Schlüssel hat, kann damit in deinem Namen über ELSTER senden. Lässt du beim Belegabruf oder bei Anträgen auf Abrufberechtigung (Jahreserklärung) das PIN-Feld leer, nutzt Haben ebenfalls die gespeicherte PIN. „Ausschalten“ löscht die PIN; ein neues Zertifikat schaltet den automatischen Abruf ebenfalls aus.

### Einspruchsfrist

Zu jedem Bescheid zeigt Haben unter „Einspruch bis“, bis wann du Einspruch einlegen kannst (§ 355 AO): ein Monat ab Bekanntgabe. Die Bekanntgabe gilt am vierten Tag nach dem Bescheiddatum, für Bescheide bis 2024 am dritten. Fällt die Bekanntgabe oder das Fristende auf ein Wochenende oder einen Feiertag im Bundesland, gilt der nächste Werktag. Solange die Frist läuft und du den Bescheid nicht abgehakt hast, steht er in der Übersicht unter den Aufgaben, in der letzten Woche hervorgehoben. Mitteilungen haben keine Frist.

### Als geprüft abhaken

Hast du einen Bescheid durchgesehen, kannst du ihn unter **Finanzamt** in der Spalte „Geprüft“ als geprüft markieren; bei der Aufgabe in der Übersicht steht dafür ein eigener Knopf. Damit verschwindet die Aufgabe des Bescheids aus den Aufgaben und aus dem Fristenkalender, ohne dass du bis zum Ablauf der Einspruchsfrist warten musst. „Wieder offen“ holt die Aufgabe zurück, etwa wenn du doch noch Einspruch einlegen willst.

Der Vermerk ändert den Bescheid nicht. Er steht als eigenes Ereignis daneben, mit Zeitpunkt, und im Audit-Log mit dem Konto, das abgehakt hat. Ein abgehakter Bescheid bleibt deshalb unter Finanzamt in der Liste, und die Frist selbst läuft weiter: abgehakt heißt geprüft, nicht unanfechtbar.

Ein Änderungsbescheid (§§ 164, 165, 172 ff. AO) tritt an die Stelle des Bescheids, den er ändert ([§ 124 Abs. 2 AO](https://www.gesetze-im-internet.de/ao_1977/__124.html)); ergeht er, solange die Frist des alten läuft, kannst du ihn in vollem Umfang anfechten ([§ 351 Abs. 1 AO](https://www.gesetze-im-internet.de/ao_1977/__351.html)). Deshalb steht von Bescheiden mit gleicher Art, gleichem Zeitraum, gleicher Steuernummer und gleicher Bezeichnung nur der jüngste unter den Aufgaben und Fristen; im Zweifel legt Haben nichts zusammen.

Bei Bescheiden, die nur im Postfach zum Abruf bereitgestellt werden, gilt der Bescheid am vierten Tag nach der Bereitstellung als bekannt gegeben ([§ 122a Abs. 4 Satz 1 AO](https://www.gesetze-im-internet.de/ao_1977/__122a.html)). Haben rechnet mit dem Bescheiddatum statt dem Tag der Bereitstellung; meist ist es derselbe Tag. Im Zweifel muss das Finanzamt den Zeitpunkt der Bereitstellung nachweisen (Satz 2).

## Vorauszahlungen herabsetzen

Das Finanzamt setzt Einkommensteuer-Vorauszahlungen (fällig 10.3., 10.6., 10.9. und 10.12.) nach dem letzten Bescheid fest. Verdienst du in diesem Jahr weniger, kannst du die Herabsetzung beantragen (§ 37 Abs. 3 EStG). Haben schickt den Antrag über ELSTER.

Hast du unter [Einstellungen › Persönliche Angaben](einrichtung.md#persönliche-angaben) angegeben, dass keine Einkommensteuer-Vorauszahlungen festgesetzt sind, steht unter dieser Art ein Hinweis: Ein Herabsetzungsantrag ist dann gegenstandslos, es sei denn, das Finanzamt hat inzwischen wieder etwas festgesetzt. Der Antrag bleibt trotzdem ausfüllbar, weil der Haken eine Angabe von dir ist und kein Bescheid.

Nur im Einzelunternehmen: Eine GbR, GmbH oder UG zahlt keine Einkommensteuer-Vorauszahlungen; bei ihr fehlt diese Art unter **Art der Nachricht**, und Haben lehnt einen solchen Antrag ab. Eine Herabsetzung der Körperschaftsteuer-Vorauszahlungen schreibst du als [freie Nachricht](#freie-nachricht).

Haben füllt den Antrag mit den Zahlen aus deiner Buchhaltung und schätzt die Steuer des Jahres:

| Angabe | Woher |
| --- | --- |
| Gewinn bis heute | EÜR des laufenden Jahres, wie unter [Auswertungen](auswertungen.md) |
| Hochrechnung | Gewinn bis heute taggenau auf das ganze Jahr hochgerechnet |
| Vorjahr | EÜR des Vorjahres |
| Voraussichtliche Steuer | Einkommensteuer, Solidaritätszuschlag und Kirchensteuer aus der Hochrechnung, siehe unten |
| Gewünschte Vorauszahlung je Quartal | vorbelegt mit einem Viertel der voraussichtlichen Steuer, änderbar |
| Bisherige Vorauszahlung je Quartal | trägst du ein |

Gewinn bis heute, Hochrechnung, Vorjahr und die Rechnung zur voraussichtlichen Steuer stehen zugeklappt unter **Schätzrechnung**; der Kopf nennt darunter die Vorauszahlung je Termin.

Im Antrag wählst du, **ab welchem Quartal** er gilt, vorbelegt mit dem Quartal des nächsten Fälligkeitstermins, oder die **nachträgliche Vorauszahlung**, dazu das **Jahr**: ELSTER nimmt das laufende, das nächste und die drei vorigen. Nach dem 10.12. ist das 1. Quartal des nächsten Jahres vorbelegt. Felder für Beträge hat der Antrag nicht; der Brief mit den Zahlen oben geht als **Begründung** mit (bis 15.000 Zeichen) und folgt Quartal, Jahr und Zahlen, bis du ihn selbst änderst. Die Zahlen sind die des laufenden Jahres, der Brief nennt es; wählst du ein anderes Jahr, weist das Feld darauf hin.

### Steuerprognose

Haben rechnet mit dem Tarif nach § 32a EStG (für Jahre nach 2026 mit dem jüngsten Tarif), bei Zusammenveranlagung mit dem Splittingtarif. Die Prognose ist eine Schätzung, keine Steuerberechnung des Finanzamts; Vermietung, Renten und Kapitalerträge fehlen. Zum hochgerechneten Gewinn kommen Arbeitslohn nach Werbungskosten bzw. Pauschbetrag und ein Erstattungsüberhang hinzu; abgezogen werden:

- Vorsorgeaufwand: Rentenversicherung, Basis-Kranken- und Pflegeversicherung, weitere Vorsorge bis zum Höchstbetrag,
- Sonderausgaben: Kirchensteuer und Spenden, mindestens der Pauschbetrag,
- Kinderbetreuungskosten,
- Krankheitskosten über der zumutbaren Belastung.

Für Kinder vergleicht Haben Kindergeld und Kinderfreibeträge, haushaltsnahe Aufwendungen mindern die Steuer nach § 35a EStG. Dazu kommen Solidaritätszuschlag mit Freigrenze und Kirchensteuer mit 8 % in Baden-Württemberg und Bayern, sonst 9 %. Einbehaltene Lohnsteuer samt Soli und Kirchensteuer wird angerechnet.

Die Angaben stammen aus den [Angaben zur Einkommensteuererklärung](jahreserklaerung.md#einkommensteuererklärung) des laufenden Jahres, sonst des Vorjahres; die übernommenen Zeilen nennen dann dessen Jahr. Wie ein [Erstattungsüberhang](jahreserklaerung.md#was-die-vorsorgezeilen-bedeuten) ([§ 10 Abs. 4b Satz 3 EStG](https://www.gesetze-im-internet.de/estg/__10.html)) und [Einkommensersatzleistungen](jahreserklaerung.md#einkommensersatzleistungen) ([§ 32b EStG](https://www.gesetze-im-internet.de/estg/__32b.html)) zählen, steht dort. Einkommensersatzleistungen aus Vorjahresangaben lässt die Prognose weg; erwartest du im laufenden Jahr welche, trage sie in dessen Angaben ein. Die Nennung im Antrag lässt sich abschalten.

Die Antwort kommt als geänderter Vorauszahlungsbescheid, per Brief oder in dein ELSTER-Postfach.

## Freie Nachricht

Betreff (bis 99 Zeichen) und Text (bis 15.000 Zeichen) für alles andere, etwa eine Fristverlängerung oder eine Rückfrage. Anhänge sind über diesen Weg nicht möglich.

## Bankverbindung ändern

Teilt dem Finanzamt ein neues Konto für Erstattungen und, falls du eine Lastschrift erteilt hast, für den Einzug mit. Die Änderung gilt für alle Steuerarten zur Steuernummer, Kontoinhaber bist du selbst (Person A).

Das Konto wählst du aus deinen Bankkonten mit IBAN, angezeigt mit Name und Zweck (siehe [Bank](bank.md#name-und-zweck)); vorbelegt ist das Konto mit dem Zweck „Steuerkonto“, sonst die IBAN aus den Firmendaten. Ist ein Konto gewählt, geht genau dessen IBAN an das Finanzamt, ein Eingabefeld gibt es dann nicht. Für ein Konto, das nicht in Haben steht, wählst du **Anderes Konto** und tippst die IBAN ein. Haben prüft die IBAN-Prüfsumme vor dem Senden. ELSTER braucht dazu deine persönlichen Angaben, also Steuer-ID, Name und Geburtsdatum, aus [Einstellungen › Persönliche Angaben](einrichtung.md#persönliche-angaben).

## Verlauf

Jede Prüfung und Übermittlung speichert Haben mit Text, Transfer-Ticket und dem gesendeten XML; ändern oder löschen lässt sich das nicht. Ein Übertragungsprotokoll als PDF gibt es für Nachrichten nicht, das Transfer-Ticket ist der Nachweis.

Für die Anschrift im Absender braucht ELSTER Straße und Hausnummer getrennt; Haben trennt die Hausnummer am Ende der Straße ab. Fehlt sie, meldet die Seite das. Die Telefonnummer aus den Firmendaten geht beim Antrag für Rückfragen mit, wenn sie ohne Leerzeichen, Klammern und „(0)“ höchstens 20 Zeichen aus Ziffern, `+`, `-` und `/` hat. Sind [persönliche Angaben](einrichtung.md#persönliche-angaben) hinterlegt, geht die Nachricht unter deinem Namen und deiner Steuer-ID als natürliche Person; sonst unter dem Firmennamen.

Text, Betreff, Namen und Anschrift nimmt ELSTER nur in einem eingeschränkten Zeichensatz: Gedankenstriche, typografische Anführungszeichen und Auslassungspunkte wandelt Haben um, unsichtbare Zeichen fallen weg, jedes andere Zeichen außerhalb, etwa ein Emoji, meldet die Seite vor dem Senden.
