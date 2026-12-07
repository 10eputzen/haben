---
title: "Umzug aus sevDesk mit Abgleich je Jahr"
description: >-
  Von sevDesk zu Haben wechseln: Rechnungen, Belege und Kontakte übernehmen, im unveränderlichen
  Archiv aufbewahren und das Abo kündigen.
---

# Umzug aus sevDesk

Haben übernimmt deinen Bestand aus sevDesk, damit du das Abo kündigen kannst; der Abgleich je Jahr zeigt vorher, ob alles da ist. Der Umzug läuft auf der Seite **Archiv** unter „Umzug“: Wähle unter **Bisherige Buchhaltung** „sevDesk“. Die Schritte sind dieselben wie beim [Umzug aus Lexoffice](lexoffice.md), dazu kommt [Schritt 4](#schritt-4-anlagen-übernehmen) für die Anlagen.

Für eine GmbH oder UG gilt dasselbe wie beim [Umzug aus Lexoffice](lexoffice.md#umzug-einer-gmbh-oder-ug): Die Bestände über die offenen Posten hinaus übernimmst du mit einer Eröffnungsbuchung.

Abgerufene Belege landen im selben unveränderlichen Archiv wie die aus Lexoffice. Abgleich je Jahr, offene Posten, die Ansicht **Belege**, die [Kontaktseite](kontakte.md#rechnungen-und-belege-am-kontakt) und der Jahresexport behandeln beide Quellen gleich.

> [!WARNING]
> Der Abruf ist gegen die öffentliche OpenAPI-Beschreibung von sevDesk gebaut und mit nachgestellten Antworten getestet. Gezielt angelegte Auftragsdokumente wurden inzwischen mit sevDesk V1 geprüft, der PDF-Abruf auch an einem Entwurf in V2; ein vollständiger Umzug wurde damit noch nicht getestet. Die Datei eines Belegs holt Haben über `GET /Document/{id}/download`; dieser Endpunkt steht nicht in der aktuellen Beschreibung. Prüfe nach dem Abruf den Punkt „Jeder Beleg hat eine Datei“ im Abgleich und kündige erst, wenn er für jedes Jahr aufgeht.

## Voraussetzungen

- Einen **API-Token** von sevDesk. Du findest ihn unter **Erweiterungen › Integrationen** im Bereich „API-Token für Integrationen“ (je nach Tarif auch unter **Erweiterungen › API**): **Einblenden** und mit deinem Passwort bestätigen ([sevDesk-Hilfe](https://hilfe.sevdesk.de/de/articles/9374740-wo-finde-ich-meinen-api-token-in-sevdesk)). Die REST-API gehört laut sevDesk erst ab dem Tarif **Buchhaltung Pro** dazu ([Preisseite](https://sevdesk.de/preise/), [sevDesk-Hilfe zur API](https://hilfe.sevdesk.de/de/articles/9374668-sevdesk-api), Stand November 2026); in kleineren Tarifen ist sie womöglich nicht nutzbar, siehe [Ohne REST-API](#ohne-rest-api).
- Firmendaten, Kontenrahmen und Versteuerungsart (Ist oder Soll) sind in Haben eingerichtet, wie in sevDesk ([Einrichtung](einrichtung.md)).
- Der Server braucht Zugriff auf `https://my.sevdesk.de`; für den DATEV-Export über die API zusätzlich ausgehendes HTTPS zu AWS S3 (`*.s3.amazonaws.com` / `*.s3.<region>.amazonaws.com`).

> [!IMPORTANT]
> Mit dem API-Token lassen sich die Daten deines sevDesk-Kontos lesen und ändern. Entferne ihn nach dem Umzug in Haben (siehe [Vor der Kündigung](#vor-der-kündigung)); das löscht ihn nur in Haben, nicht in sevDesk.

### Ohne REST-API

<a id="export-übernehmen"></a><a id="abgleich-für-jahre-aus-dem-export"></a><a id="was-der-export-anders-enthält-als-die-api"></a>Ist die REST-API nicht Teil deines Tarifs, gibt es zwei Wege:

- **Vorübergehend auf Buchhaltung Pro wechseln**, für die Dauer des Abrufs, und danach kündigen oder zurückwechseln. Laufzeit und Kündigungsfrist des höheren Tarifs prüfst du vorher bei sevDesk.
- **Nur über die Exporte:** mit dem Datei-Export **Buchungsdaten & Belegbilder** je Geschäftsjahr, siehe [sevDesk ohne REST-API](sevdesk-export.md).

## Schritt 1: Verbindung zu sevDesk

Füge den Token ein und klicke „Prüfen und speichern“. Haben fragt damit die Version der Buchhaltung ab (`/Tools/bookkeepingSystemVersion`); klappt das, ist der Token gültig. Er wird wie der Lexoffice-Schlüssel mit AES-256-GCM verschlüsselt gespeichert und taucht weder im Änderungsprotokoll noch im Jahresexport auf. Auftrags-PDFs werden nur bei frisch ermittelter Buchhaltungsversion 1.0 oder 2.0 automatisch abgerufen, siehe unten. Nach dem Umzug entfernst du den Token mit „Token entfernen“.

## Schritt 2: Kontakte, Rechnungen und Belege abrufen

„Alles abrufen“ startet den Abruf im Hintergrund, mit Fortschritt, Abbrechen und Fortsetzen wie bei Lexoffice. Es läuft immer nur ein Abruf, gleich aus welcher Quelle.

Jede Liste holt Haben seitenweise und prüft sie gegen die Gesamtzahl, die sevDesk nennt: Bei gleichem Datum verschiebt sevDesk Einträge zwischen den Seiten. Fehlt danach etwas, blättert Haben die Liste mit anderen Seitengrößen noch einmal; kommt sie auch so nicht vollständig, bricht der Abruf mit „Liste … unvollständig“ ab, statt still Einträge auszulassen. Ein neuer Abruf setzt fort.

1. **Kontakte:** Organisationen und Personen mit Name, Rolle, erster Adresse samt Land, Haupt-E-Mail und USt-IdNr. Wer als Kunde angelegt wird, erhält auch seine Kundennummer. Ansprechpartner einer Organisation werden keine eigenen Kontakte. Gibt es in Haben schon einen Kontakt mit demselben Namen und ohne sevDesk-Herkunft, verknüpft Haben ihn.
2. **Artikel:** alle Artikel mit Nummer, Bezeichnung, Beschreibung, Einheit, Preis, Steuersatz und internem Kommentar; inaktive kommen archiviert an, siehe [Artikel](#artikel).
3. **Belegliste:** alle Rechnungen, Gutschriften und Belege. Draußen bleiben Entwürfe; Mahnungen, Voranmeldungen und die Vorlagen für wiederkehrende Belege und Rechnungen holen eigene Schritte.
4. **Positionen und Dateien:** je Beleg die Positionen (für die Aufteilung nach Steuersatz; bei vielen neuen Belegen einer Art, mindestens der Hälfte ihres Bestands, alle in einem Abruf; passt die Summe der Positionen nicht zum Beleg, holt Haben ihn einzeln, `GET /InvoicePos`, `/CreditNotePos`, `/VoucherPos` und `/OrderPos`, mit demselben Inhalt wie je Beleg), das PDF der Rechnung bzw. Gutschrift, bei E-Rechnungen das XML und bei Belegen die hochgeladene Datei.
5. **Mahnungen:** jede gespeicherte Mahnstufe mit PDF, siehe [Mahnungen](#mahnungen).
6. **Voranmeldungen:** jede übermittelte Umsatzsteuer-Voranmeldung mit Protokoll, nur zum Nachweis, siehe [Übermittelte Voranmeldungen](#übermittelte-voranmeldungen).
7. **Tags, eigene Kontaktfelder und Verlauf:** nur ins Archiv, siehe [Tags, Kontaktfelder und Verlauf](sevdesk-belege.md#tags-kontaktfelder-und-verlauf).
8. **Vorlagen für wiederkehrende Belege:** als angehaltene [Dauerbelege](belege.md#dauerbelege), siehe [unten](#vorlagen-für-wiederkehrende-belege).
9. **Dateien aus Vorlagen:** Belege, die sevDesk aus einer Vorlage für wiederkehrende Belege anlegt, tragen in der API keine eigene Datei, nur den Verweis auf die Vorlage (`origin`). Hat ein Beleg keine Datei und seine Vorlage eine, hängt Haben diese an, auch an Belege aus früheren Abrufen:
    - Nur, wenn sevDesk den Beleg nach dem Hochladen der Datei angelegt hat: Eine später an die Vorlage gehängte Datei, etwa ein Zahlplan, gehört nicht zu früheren Monaten. Ältere Belege bleiben ohne Datei und zählen im Abgleich „Jeder Beleg hat eine Datei“ weiter als Beleg ohne Datei.
    - Eine eigene Datei des Belegs ersetzt Haben nie, die Archivkopie bleibt unverändert, und ein weiterer Abruf hängt nichts doppelt an.
    - Hat der Beleg in sevDesk inzwischen eine eigene Datei, etwa nach dem ersten Abruf hochgeladen, bekommt er die Datei der Vorlage nicht. Hat er sie schon, kommt die eigene Datei dazu (Punkt 10); die Datei der Vorlage bleibt.
    - Die Belegansicht nennt die Datei „aus der Vorlage“.
10. **Fehlende und neue Dateien:** Zu früher übernommenen Belegen holt jeder Abruf die Dateien noch einmal, deren Abruf fehlgeschlagen war, und hängt sie an denselben Beleg. Nennt sevDesk an einem Beleg eine Datei, die Haben noch nicht hat, weil sie erst nach dem ersten Abruf hochgeladen wurde, hängt der Abruf sie zusätzlich an, auch an einen als „ohne Datei“ bestätigten Beleg. Die Belegansicht zeigt sie als nachgeladen, siehe [Dateistand](sevdesk-belege.md#dateistand).
11. **Bankumsätze:** alle Umsätze aller Zahlungskonten, nur ins Archiv, siehe [Bankumsätze](sevdesk-belege.md#bankumsätze).
12. **Wiederkehrende Rechnungen:** die Vorlagen mit ihren Positionen, als pausierte [wiederkehrende Rechnungen](rechnungen.md#wiederkehrende-rechnungen), siehe [unten](#wiederkehrende-rechnungen).

Haben ruft die PDFs mit `preventSendBy=true` ab; der Abruf markiert also keine Rechnung als versendet. Die Antwort der API wird je Beleg samt Positionen gespeichert, zum Nachweis.

### Artikel

Haben legt jeden Artikel aus sevDesk einmal an und merkt sich seine ID. Ein weiterer Abruf überspringt ihn, auch wenn du ihn in Haben geändert hast. Gibt es in Haben schon einen Artikel mit derselben Nummer (ohne Nummer: derselben Bezeichnung) und ohne sevDesk-Herkunft, verknüpft Haben ihn und lässt ihn, wie er ist.

- **Preis:** der Nettopreis; ist nur ein Bruttopreis gesetzt, ein Artikel mit Endpreis.
- **Einheit:** an der Bezeichnung wie beim [CSV-Import](csv-import.md#artikel), auch eigene Einheiten, sonst am Code nach UN/ECE, etwa „Tag(e)“ als „Tag“. Fehlt die Einheit in Haben, etwa „%“ oder „kg“, bleibt der Artikel draußen: unter **Einstellungen › Rechnungen › Einheiten** anlegen und erneut abrufen.
- **Steuersatz:** 19, 7 oder 0 %; einen Artikel mit anderem Satz übernimmt Haben nicht.
- **Nicht übernommen:** Einkaufspreis, Lagerbestand, Bild und Kategorie; Haben hat dafür keine Felder. Die offenen Punkte des Abrufs nennen, bei wie vielen Artikeln Einkaufspreis, Lagerbestand oder Bild gesetzt war, und jeden Artikel, der draußen blieb, mit Grund.

### Kontaktrollen und Nummern prüfen

Die [sevDesk-OpenAPI](https://api.sevdesk.de/openapi.yaml) nennt die Kontaktkategorien **Lieferant (2)**, **Kunde (3)**, **Partner (4)** und **Interessent (28)**. Haben legt neue Lieferanten ausschließlich als Lieferanten und neue Kunden ausschließlich als Kunden an. Haben kennt keine eigene Partner- oder Interessentenrolle: Diese sowie Kontakte mit fehlender oder unbekannter Kategorie erhalten bei der Neuanlage zunächst nur die Kundenrolle. Der Import zeigt dazu einen Hinweis. Prüfe diese Kontakte unter **Kontakte**. Rollen aus einzelnen Rechnungen oder Belegen werden nicht zusätzlich abgeleitet.

Bei gleichnamigen verknüpften Kontakten und bei **Erneut abrufen** ergänzt Haben eine eindeutige Kunden- oder Lieferantenrolle auch für schon importierte Kontakte. Bestehende Rollen und Nummern bleiben erhalten; bei unklarer Kategorie bleiben bestehende Rollen unverändert. Ein weiterer Abruf ohne neue Rolle erzeugt keine neue Kontaktversion.

**Ältere Importe werden damit nur teilweise berichtigt:** Ein Lieferant, der früher fälschlich als Kunde angelegt wurde, erhält beim nächsten Abruf die Lieferantenrolle und hat danach beide Rollen. Ob die Kundenrolle irrtümlich importiert oder später bewusst vergeben wurde, ist nicht verlässlich erkennbar. Entferne sie gegebenenfalls selbst unter **Kontakte**. Prüfe dort auch alte Nummernzuordnungen; der erneute Abruf löscht oder ersetzt sie nicht.

`Contact.customerNumber` wird bei neu angelegten Kontakten mit Kundenrolle zur **Kundennummer**, also auch bei Partnern, Interessenten und unklaren Kategorien. Es ist kein DATEV-Personenkonto. Die eigene Nummer eines Lieferanten in sevDesk wird weder als Kundennummer noch als **Lieferantennummer** übernommen: Letztere kann in Haben deine Nummer beim Lieferanten bezeichnen.

**Debitor und Kreditor** (DATEV-Personenkonten) holt Haben aus `GET /AccountingContact` und setzt sie an den übernommenen Kontakt, damit der DATEV-Export aus Haben mit [Personenkonten](auswertungen.md#personenkonten) dieselben Nummern nennt wie der alte Stand bei der Steuerberatung ([#472](https://github.com/Speicherstadt/haben/issues/472)). Die Bereiche stehen unter [Kontakte](kontakte.md) und gelten in SKR03 und SKR04 gleich. Haben setzt eine Nummer nur, wenn

- der Kontakt noch keine hat,
- sie im Bereich liegt und
- kein anderer Kontakt sie trägt, früher trug oder mit ihr exportiert wurde.

Sonst bleibt alles, wie es ist, und der Abruf nennt Kontakt und Grund:

- **Der Kontakt hat schon eine andere Nummer:** Entscheide unter **Kontakte**, welche gilt.
- **Die Nummer gehört in Haben einem anderen Kontakt oder liegt außerhalb des Bereichs:** Nummern außerhalb des Bereichs oder aktuell an einem anderen Kontakt nimmt Haben auch im Formular nicht an; eine nur früher vergebene Nummer übernimmt der Abruf nicht automatisch, sie lässt sich unter **Kontakte** aber noch von Hand eintragen. Kläre mit der Steuerberatung, welche Nummer der Kontakt bekommt.
- **Nummern gelöschter Kontakte:** sevDesk nennt sie ohne Kontakt, nur mit dem Namen. Bei der Steuerberatung stehen unter ihnen noch Buchungen des alten Partners, deshalb hält Haben sie frei: Kein Kontakt bekommt sie, weder bei der Vergabe im DATEV-Export noch im Formular oder aus einem Import. Der Abruf nennt sie mit Namen („in Haben freigehalten“). Trägt ein Kontakt in Haben eine davon schon oder trug sie, behält er sie, und Haben hält sie trotzdem frei, damit kein weiterer sie bekommt. Heißt er anders als der gelöschte Kontakt, nennt der Abruf ihn; kläre dann mit der Steuerberatung, ob unter der Nummer Buchungen zweier Partner stehen.

### Wie sevDesk-Belege abgebildet werden

<a id="weder-einnahme-noch-ausgabe"></a><a id="steuerarten-im-abgleich"></a><a id="zahlungen"></a><a id="stornierte-rechnungen"></a><a id="dateistand"></a>Belegarten, Gutschriften, Kategorien, Steuerarten im Abgleich, Zahlungen, Stornos und Dateistand stehen unter [Belege aus sevDesk](sevdesk-belege.md).

### Vorlagen für wiederkehrende Belege

Eine Vorlage für wiederkehrende Belege (`voucherType` RV) wird ein [Dauerbeleg](belege.md#dauerbelege), **angehalten**: Haben legt daraus keine Belege an, bis du ihn geprüft und fortgesetzt hast. Die Seite des Dauerbelegs zeigt unter „Aus sevDesk übernommen“, was du prüfen musst. Ein neuer Abruf legt eine übernommene Vorlage nicht noch einmal an und ändert sie nicht.

| sevDesk | Dauerbeleg |
| --- | --- |
| Status 100, nächster Termin (`recurringNextVoucher`) | angehalten, nächster Beleg an diesem Termin |
| Status 50, ohne nächsten Termin | angehalten, nächster Beleg am Start (`recurringStartDate`) |
| Status 1000, mit Ende (`recurringEndDate`) | beendet, wenn das Ende vorbei ist, sonst angehalten mit diesem Ende |
| Intervall `recurringInterval` (etwa `P0Y1M`, `P0Y3M`, `P1Y`) | 1, 2 oder 4 Wochen, 1, 2, 3, 6 oder 12 Monate |
| Lieferant, Belegnummer, Beträge je Steuersatz, Datei | Lieferant (mit Kontakt, wenn er Lieferant ist), Vertrags- oder Kundennummer, Beträge, Vertrag |

Die [OpenAPI](https://api.sevdesk.de/openapi.yaml) beschreibt die Status nur für Belege (50 Entwurf, 100 offen, 1000 bezahlt), nicht für Vorlagen; die Zuordnung oben ist aus echten Antworten der Buchhaltungsversion 1.0 abgeleitet, 2.0 liefert dieselben Status 50 und 100. In 2.0 liefert `GET /Voucher` die Vorlagen auch ohne Filter; Haben zählt sie nicht als Belege ([#472](https://github.com/Speicherstadt/haben/issues/472)). Kategorie und Bezahlung kennt die Vorlage nicht: Haben setzt „Sonstiger Aufwand“ und das Geschäftskonto, ändere beides vor dem Fortsetzen. Hat die Vorlage keine Datei, lädst du vor dem Fortsetzen den Vertrag oder die Dauerrechnung hoch ([Ändern, pausieren, beenden](belege.md#ändern-pausieren-beenden)).

Nicht übernommen werden Vorlagen für Einnahmen, in anderer Währung als Euro, mit negativer Summe, mit einem anderen Intervall (etwa 3 Wochen) oder einem Steuersatz außer 19, 7 und 0 %. Der Abruf nennt sie mit Grund in der Liste der fehlgeschlagenen Belege; lege sie bei Bedarf selbst an.

### Angebote, Auftragsbestätigungen und Lieferscheine

Haben archiviert die drei Auftragsarten aus sevDesk (`Order`: `AN`, `AB`, `LI`) getrennt von Rechnungen und Buchungsbelegen. Unter **Archiv › Auftragsdokumente** suchst du nach Nummer, Kontakt und ab drei Zeichen nach dem [Text im PDF](suche.md#was-sie-findet) und filterst nach Dokumentart und Jahr. Datum, Quellstatus, Positionen, Folgebeziehungen und die vollständigen API-Antworten bleiben erhalten. Auch **Entwürfe**, angenommene, abgelehnte und teilweise oder vollständig berechnete Vorgänge sind enthalten. Es entstehen keine bearbeitbaren Haben-Angebote und keine eigenen Nummern.

**Teilweise berechnet:** Der Quellstatus `750` und die Beziehungen zu Rechnungen oder anderen Auftragsdokumenten bleiben erhalten. Haben erzeugt aus einer Auftragsbestätigung weder eine zusätzliche Forderung noch eine Zahlung und berechnet keinen vermeintlichen Restbetrag. Rechnungen werden über ihren eigenen Import übernommen. Die Quellbeziehungen können in V1 als Liste oder als Objekt mit lückenhaften Zahlenschlüsseln geliefert werden; beide Formen bleiben unverändert erhalten.

**Fremdwährung:** Für einen Auftrag in Fremdwährung zeigt und exportiert Haben die `sum*ForeignCurrency`-Summen aus sevDesk. Fehlen sie, bleiben die entsprechenden Beträge leer; EUR-Basisbeträge werden nicht mit einem Fremdwährungscode ausgegeben. Die vollständigen Quellbeträge bleiben in den Originaldaten erhalten.

**Automatische PDFs nur für Buchhaltungsversion 1.0 und 2.0:** Haben ermittelt vor jedem fehlenden Auftrags-PDF die Version frisch über `/Tools/bookkeepingSystemVersion`. Freigegeben sind genau `1.0` und `2.0`. Bei unbekannter Version oder fehlgeschlagener Versionsprüfung werden die Metadaten weiter archiviert; die PDFs bleiben als fehlend markiert und können manuell ergänzt werden. Die Adresse `/api/v1` unterscheidet diese Buchhaltungsversionen nicht. Eine früher gespeicherte Version oder zusätzliche Aufrufdaten heben die Sperre nicht auf.

Die [sevDesk-API](https://api.sevdesk.de/#tag/Order) beschreibt `getPdf` mit „commit the order“. Deshalb wurde `preventSendBy=true` gezielt an sieben V1-Dokumenten geprüft: AN, AB und LI, einschließlich Entwürfen, abgelehntem Angebot und teilberechneter AB. Status, Version, Versanddatum/-art und Änderungszeit blieben unverändert. Laut Nutzerrückmeldung blieben auch alle getesteten Entwürfe weiter bearbeitbar; sichtbare Änderungs-/Verlaufseinträge entstanden nicht. In Buchhaltungsversion 2.0 ist der Abruf an einem Angebot im Entwurf geprüft: Status, Version, Versanddatum und Änderungszeit blieben gleich, das Angebot blieb bearbeitbar, im Verlauf entstand nichts ([#472](https://github.com/Speicherstadt/haben/issues/472)). Diese Ergebnisse gelten für die geprüften Fälle.

**Nachweise und Fehler:** Vor einem PDF-Abruf vergleicht Haben den aktuellen Quellstand mit der Archivkopie. Bei Abweichungen wird das PDF nicht dem alten Stand zugeordnet; die übrigen Dokumente erhalten ihre PDFs weiterhin automatisch. Nach jedem begonnenen PDF-Abruf folgt eine Nachkontrolle, auch nach einer fehlgeschlagenen Antwort. Vorher-/Nachher-Antworten und Fehler bleiben unveränderlich im PDF-Abrufprotokoll erhalten. Eine PDF-Anfrage wird nicht automatisch wiederholt und folgt keiner Weiterleitung. Bei unerwarteten Änderungen, PDF-Fehlern oder fehlender Nachkontrolle setzt Haben weitere automatische Auftrags-PDFs im laufenden Import aus; die Metadaten werden weiter archiviert. Ein auffälliges PDF wird nicht als erfolgreiche Originaldatei zugeordnet. Der offene Punkt steht im Import und im Abrufprotokoll.

Ein neuer Abruf lädt fehlende PDFs nach, soweit die Versions- und Quellstandsprüfung das erlauben. Vorhandene Dateien, auch manuelle Nachträge, und archivierte Metadaten werden nicht ersetzt.

**Manuell ergänzen:** Auf der Detailseite kannst du ein Original-PDF bis 20 MB anhängen. Es erscheint als „manuell nachgereicht“ mit Zeitpunkt und Prüfsumme; frühere Dateien und Quelldaten werden nicht ersetzt. Fehlende PDFs bleiben sichtbar und verhindern den Vollständigkeitshinweis zum Umzug. Ein Anhang erzeugt weder eine Buchung noch einen aktiven offenen Posten. Diese Ergänzung betrifft nur Auftragsdokumente; das allgemeine Nachreichen von Unterlagen zu Belegen und Darlehen bleibt eine eigene Erweiterung.

Der Jahresexport enthält `sevdesk/auftraege.csv` sowie PDFs, Quelldaten und PDF-Abrufprotokolle unter `sevdesk/auftraege/`. Die Auftragsdaten verändern keine Umsatz-, Steuer- oder OP-Summen. Für KI-Assistenten stehen eigene lesende Archivwerkzeuge bereit.

### Mahnungen

sevDesk führt jede Mahnstufe als eigene Rechnung der Art `MA`, die mit `origin` auf die gemahnte Rechnung zeigt; `GET /Invoice` liefert sie nur mit dem Filter `invoiceType=MA`. Ihre Summen sind 0, der gemahnte Betrag steht in `reminderTotal`, Positionen hat sie keine. Haben archiviert jede gespeicherte Stufe (ohne Entwürfe) mit Datum, Frist, gemahntem Betrag, Antwort der API und PDF, getrennt von den Belegen. Fehlt das PDF beim Abruf, holt es der nächste Abruf nach. Die Belegansicht der gemahnten Rechnung zeigt ihre Stufen unter **Mahnungen**. Der Jahresexport enthält sie im Jahr ihres Datums als `sevdesk/mahnungen.csv` und unter `sevdesk/mahnungen/` mit PDF und Quelldaten.

Mahnungen sind keine Forderung: Sie zählen nicht in Umsatz, Umsatzsteuer, EÜR, offene Posten und Abgleich.

Übernimmst du eine offene Rechnung aktiv, zählt ihre höchste Stufe aus sevDesk im [Mahnwesen](rechnungen-zahlung.md#mahnwesen). Laut OpenAPI zählt `dunningLevel` die versendeten Mahnungen und beginnt mit 1 als Zahlungserinnerung. Stufe 1 gilt deshalb als Zahlungserinnerung, Stufe 2 als 1. Mahnung; danach schlägt Haben die letzte Mahnung vor. Ob eine höhere Stufe in sevDesk schon die letzte Mahnung war, ist nicht belegt; sie zählt wie Stufe 2. Eine Mahnung in Haben entsteht dabei nicht.

Mahngebühren und Zinsen übernimmt Haben nicht, sie stehen nur in der gespeicherten Antwort: In den Testdaten aus beiden Buchhaltungsversionen ist die Gebühr (`reminderCharge`) 0, wie sevDesk Gebühren und Zinsen füllt, ist nicht belegt. Gebühren, die der Kunde zahlt, ordnest du im Bankabgleich zu ([Gebühren und Zinsen buchen](rechnungen-zahlung.md#mahnwesen)).

### Übermittelte Voranmeldungen

Haben archiviert jede Voranmeldung, die sevDesk an ELSTER übermittelt hat (`GET /VatReport`), mit Zeitraum, Zeitpunkt der Übermittlung, Ist- oder Soll-Versteuerung, Transferticket, Kennzahlen und dem Übermittlungsprotokoll als PDF. Die Antwort der API bleibt unverändert gespeichert, auch die Kennzahlen (`reportingValues`). Berichtigte Anmeldungen kommen mit, Testübermittlungen (`testCase` 1) nicht. Fehlt das Protokoll beim Abruf, holt es der nächste Abruf nach.

Unter **Archiv › Voranmeldungen** stehen sie je Steuerjahr mit Kz 83; **Kennzahlen** klappt alle Werte und das Transferticket auf. Der Zeitraum verlinkt auf dieselbe Voranmeldung in Haben, zum Vergleich. Der Jahresexport enthält sie im Jahr ihres Zeitraums als `sevdesk/voranmeldungen.csv` und unter `sevdesk/voranmeldungen/` mit Protokoll und Quelldaten.

Die Voranmeldungen aus sevDesk sind nur ein Nachweis: Haben rechnet sie nicht neu, sendet sie nicht und zählt sie nicht als [Voranmeldung in Haben](umsatzsteuer.md). Für denselben Zeitraum kannst du in Haben weiter eine eigene anlegen, senden oder vermerken; das Archiv ersetzt und sperrt sie nicht. Im Abgleich je Jahr zählen ihre Protokolle bei „ELSTER-Protokolle archiviert“ mit; unter [Schritt 5](#schritt-3-5-und-6) musst du sie nicht ablegen.

#### Versteuerung wie in sevDesk

Ob sevDesk nach Ist oder Soll versteuert, steht nur in den übermittelten Voranmeldungen (`actualTaxation`). Weicht die jüngste je Zeitraum von Haben ab, nennt der Abgleich je Jahr diese Zeiträume; dort kann die Umsatzsteuer je Monat von den Voranmeldungen abweichen. Haben stellt nichts um und sperrt nichts: Prüfe die [Versteuerung](einrichtung.md#versteuerung-ist-oder-soll) mit **Zur Einrichtung**.

### Wiederkehrende Rechnungen

sevDesk liefert die Vorlagen nur mit dem Filter `invoiceType=WKR`; belegt ist das in Buchhaltungsversion 1.0 und 2.0. Haben legt jede als wiederkehrende Rechnung an, **pausiert** und mit „Entwurf anlegen“, ohne E-Mail-Versand und mit Zahlungsart Überweisung. Sie erzeugt nichts, bis du sie geprüft und **Aktiv** gesetzt hast. Das gilt für jeden Status in sevDesk: deaktiviert (50), aktiv (100) und beendet (1000). Ein Enddatum übernimmt Haben, auch wenn es vor dem nächsten Termin liegt; die Vorlage erzeugt dann auch aktiviert nichts mehr.

| sevDesk | Haben |
| --- | --- |
| `header` | Bezeichnung |
| `headText`, `footText` | Einleitung, Hinweis; Absätze aus HTML werden zu Zeilen |
| Positionen: Bezeichnung, Text, Menge, Preis, Steuersatz | Positionen; Einheit immer „Stk.“, sevDesk nennt sie nur als Kennung |
| `showNet` | Preise netto oder brutto |
| `timeToPay` | Zahlungsziel |
| `accountIntervall` | Intervall: 1, 2 oder 4 Wochen (belegt ist `P0Y0M1W`), 1, 2, 3, 6 oder 12 Monate |
| `accountNextInvoice`, sonst `accountStartDate` | Nächste Rechnung am |
| `accountEndDate` | Endet nach dem |
| `taxType` `default`, `eu`, `noteu`, Kleinunternehmer | Umsatzsteuer regulär, innergemeinschaftliche Lieferung, Drittland, Kleinunternehmer; alles außer regulär mit Hinweis zum Prüfen |

**Nicht übernommen** und als offener Punkt im Abruf genannt werden Vorlagen mit anderem Intervall (etwa 3 Wochen, 5 Monate oder Tage, die keine ganzen Wochen sind), in Fremdwährung, mit einem Steuersatz außer 19, 7 oder 0 %, mit Rabatt an einer Position, ohne Positionen, mit einer anderen Steuerart oder ohne übernommenen Kunden. Lege sie in Haben von Hand an. Skonto der Vorlage übernimmt Haben nicht und nennt es.

**Platzhalter** wie `[%KONTAKTPERSON%]`, `[%ZAHLUNGSZIEL%]` oder `[%Rechnungsnummer%]` stehen als Text in der Vorlage; Haben ersetzt sie nicht. Der Abruf und die Seite der Vorlage listen, welche vorkommen. Ersetze sie vor dem Aktivieren, etwa durch die [Platzhalter von Haben](rechnungen.md#wiederkehrende-rechnungen) oder festen Text.

**Nachfällig oder vorschüssig** steht in sevDesk in keinem Feld der Vorlage. Haben liest es an den Rechnungen ab, die sevDesk aus ihr erzeugt hat (`origin` zeigt auf die Vorlage): Rechnungsdatum gleich Ende des Leistungszeitraums heißt nachfällig, gleich Anfang vorschüssig. Belegt ist das für das Monatsintervall in Version 1.0, an 39 Rechnungen einer nachfälligen Vorlage und einer Rechnung einer vorschüssigen, und in Version 2.0 an vorschüssigen Vorlagen mit Monats- und Quartalsintervall. Bei Wochen und mehreren Monaten folgt aus „nachfällig“ nur das Ende des Zeitraums. Deshalb vergleicht Haben dort den ganzen Zeitraum jeder erzeugten Rechnung mit dem, den Haben rechnen würde (Tabelle). Weicht das Rechnungsdatum einer erzeugten Rechnung vom Beginn und vom Ende des Zeitraums ab, etwa weil sie später fertiggestellt wurde, bleibt die Vorlage unklar, und du setzt den Leistungszeitraum selbst.

| Ergebnis | Leistungszeitraum in Haben |
| --- | --- |
| vorschüssig | Laufend |
| nachfällig, monatlich | Laufend; liegt der nächste Termin am Monatsende, bleiben alle Termine am Monatsende |
| nachfällig, mehrere Monate: nächster Termin am Monatsende und jede erzeugte Rechnung mit dem Zeitraum, den „Bis zum Rechnungsmonat“ ergäbe | Bis zum Rechnungsmonat; alle Termine bleiben am Monatsende |
| nachfällig, mehrere Monate, sonst | Keiner, mit Hinweis |
| nachfällig, Wochen: jede erzeugte Rechnung mit dem Zeitraum, den „Bis zum Rechnungsdatum“ ergäbe | Bis zum Rechnungsdatum |
| nachfällig, Wochen, sonst | Keiner, mit Hinweis |
| unklar (keine erzeugte Rechnung oder widersprüchlich) | Keiner, mit Hinweis |

Ist es unklar, sieh in sevDesk an der Vorlage nach und setze den Leistungszeitraum selbst. Die Seite der Vorlage zeigt unter „Aus sevDesk übernommen“ den Status in sevDesk, das Ergebnis, die Platzhalter und die Hinweise. Prüfe vor dem Aktivieren „Nächste Rechnung am“: Liegt der Termin in der Vergangenheit, holt Haben die verpassten Termine nach.

Ein neuer Abruf überspringt übernommene Vorlagen, auch wenn du sie in Haben gelöscht hast. Die Antwort der API bleibt je Vorlage gespeichert.

### Grenzen des aktuellen Imports

- **Keine Buchungen.** Lade den DATEV-Export aus sevDesk hoch (Schritt 5). Die Bankumsätze kommen ins Archiv, nicht in den Bankabgleich ([Bankumsätze](sevdesk-belege.md#bankumsätze)).
- **Kategorien nur aus Buchungskonten mit Nummer.** Eigene Konten ohne Nummer und in Buchhaltungsversion 2.0 ein Konto, das sevDesk nur als Verweis ohne Nummer liefert, bleiben „Sonstiges“; ändere übernommene Belege bei Bedarf in Haben. Sie zählen im Abgleich als Einnahme bzw. Ausgabe; ziehe darunter Privates, Darlehen, Umsatzsteuer an das Finanzamt und bei GmbH und UG Gesellschafter, Kapital und Steuern vom Einkommen selbst ab.
- Entwürfe von Rechnungen, Gutschriften und Belegen bleiben ausgeschlossen.

## Schritt 4: Anlagen übernehmen

Mit verbundenem Token liest Haben das Anlagenverzeichnis aus sevDesk und schlägt jede Anlage zur [Übernahme mit Restbuchwert](anlagen.md#übernahme-aus-lexoffice) vor. Übernommen wird nur, was du anhakst. Gebucht wird nichts, bis du die AfA des Jahres buchst.

1. **Übernahmestichtag** wählen: ein 1. Januar, in der Regel der erste Tag in Haben, beim Wechsel unter dem Jahr der 1. Januar des Wechseljahrs. Vorgeschlagen ist der 1. Januar des Jahres, in dem die offenen Posten gebucht werden.
2. **Anlagen abrufen.** Die Liste zeigt je Anlage Anschaffung, Kosten, Restbuchwert zum Stichtag und die Art in Haben.
3. Restbuchwerte mit dem Anlagenverzeichnis in sevDesk vergleichen, fehlende Arten wählen, **Anlagen übernehmen**.

sevDesk liefert keine bisherige AfA und keine AfA-Methode, nur Anschaffungsdatum, Nettokaufpreis, Nutzungsdauer in Jahren und Verkaufsdatum. sevDesk schreibt linear ab oder, bei Nutzungsdauer 0, sofort als GWG ([sevDesk: Abschreibungen](https://sevdesk.de/funktion-abschreibungen/)); Sammelposten und degressive AfA gibt es dort nicht. Haben rechnet den Restbuchwert deshalb linear und monatsgenau nach ([§ 7 Abs. 1 EStG](https://www.gesetze-im-internet.de/estg/__7.html)), mit demselben Plan, mit dem es danach weiter abschreibt.

| In sevDesk | Vorschlag in Haben |
| --- | --- |
| Nutzungsdauer über 0, Restbuchwert über 0 | Übernehmen, linear über die restliche Nutzungsdauer |
| Nutzungsdauer 0 (GWG), am Stichtag voll abgeschrieben, vor dem Stichtag verkauft | Nicht nötig |
| Ab dem Übernahmestichtag bis zum [Stichtag der offenen Posten](lexoffice.md#stichtag) angeschafft (Wechsel unter dem Jahr) | Übernehmen zum Anschaffungstag ohne Beleg (Vorsteuer steht schon in sevDesk), AfA ab dem Anschaffungsmonat ([§ 7 Abs. 1 Satz 4 EStG](https://www.gesetze-im-internet.de/estg/__7.html)), GWG ganz im Anschaffungsjahr ([§ 6 Abs. 2 EStG](https://www.gesetze-im-internet.de/estg/__6.html)) |
| Am ersten Tag in Haben oder danach angeschafft, auch vor einem späteren Übernahmestichtag | Von Hand: als Beleg mit der Kategorie Anlagegut |
| Gebäude, unbekannter Status, Nutzungsdauer 0 über 800 €, Kaufpreis und gebuchter Betrag verschieden | Von Hand mit **Anlage übernehmen** |

Die Art folgt aus dem Buchungskonto in sevDesk: Pkw und Fahrzeug werden **Fahrzeug**, eigene Kategorien nach ihrem Namen („Sonstige Transportmittel“, „Sonstige Betriebs- und Geschäftsausstattung“). In Buchhaltungsversion 2.0 zählt die Nummer des Kontos: Pkw wird **Fahrzeug**, sonstige Transportmittel **Sonstige Transportmittel**; `GET /Asset` liefert das Konto dort bisher ohne Nummer, dann wählst du die Art. Sonst, etwa bei „Kleingeräte“, wählst du sie ebenfalls; das Anlagekonto in SKR03 oder SKR04 ergibt sich daraus ([Art und Abschreibung](anlagen.md#art-und-abschreibung)). Führte sevDesk die Anlage auf einem anderen Anlagekonto, steht das als Hinweis da. Bei Nutzungsdauer 1 Jahr schreibt Haben wie sevDesk linear über 12 Monate ab; hat sevDesk einen Computer voll im Anschaffungsjahr abgeschrieben, übernimm ihn von Hand. Ist eine Anlage nach dem Stichtag verkauft, trägst du den Abgang danach auf ihrer Seite ein.

Beim Wechsel unter dem Jahr bucht Haben die AfA des ganzen Wechseljahrs, auch für die Monate in sevDesk; in der zusammengeführten EÜR zählt sie nur aus Haben.

Jede übernommene Anlage trägt in der Notiz Nummer und Kennung aus sevDesk. Ein neuer Abruf zeigt sie als übernommen, auch mit geänderter Bezeichnung. Ist für das Jahr des Stichtags schon AfA gebucht oder das Jahr abgeschlossen, sperrt Haben die Übernahme wie beim [CSV-Import](csv-import.md#was-der-import-ablehnt).

## Schritt 3, 5 und 6

Offene Posten, Exporte ablegen und Abgleich je Jahr funktionieren wie beim [Umzug aus Lexoffice](lexoffice.md#schritt-3-offene-posten-übernehmen). Unterschiede:

- **DATEV-Export über die API:** Mit API-Token holt Haben den Export eines Geschäftsjahres auch direkt aus sevDesk, in der Karte **DATEV-Export übernehmen** („Aus sevDesk holen und prüfen“). Nach Prüfung und Übernahme liegen die automatisch abgerufene ZIP und ihr Buchungsstapel im Archiv. Haben fragt den Export nach Belegdatum an (`exportByPaydate=false`), mit Einnahmen, Ausgaben, Zahlungen, Kasse und Anlagen (`scope` EXTCD) und mit festgeschriebenen Daten, laut [OpenAPI](https://api.sevdesk.de/openapi.yaml). Eine manuell hochgeladene Export-ZIP mit Bildern kann [eindeutig passende Belegbilder an vorhandenen API-Belegen ergänzen](sevdesk-export.md#export-übernehmen).
    - Den Auftrag nimmt sevDesk nur als POST an (`/Export/createDatevCsvZipExportJob`). Er ist das Einzige, was Haben in sevDesk anlegt; alles andere liest Haben nur. Haben schreibt dabei nie fest (`enshrineDocuments=false`) und holt keine Belegbilder (die kommen aus Schritt 2). Fortschritt und Download sind Abfragen. Scheitert danach Fortschritt oder Download, setzt der nächste Versuch für dasselbe Jahr den Auftrag fort, statt einen zweiten anzulegen.
    - Die ZIP-Datei lädt Haben nur vom Dateispeicher von sevDesk (AWS S3, über https) und ohne den API-Token, höchstens 100 MB.
    - An einem echten Konto (Buchhaltungsversion 1.0) waren Belege, Rechnungen, Gutschriften und Bankumsätze nach dem Auftrag unverändert, festgeschrieben war nichts ([#472](https://github.com/Speicherstadt/haben/issues/472)).
    - Lehnt sevDesk den Auftrag ab, etwa weil dort der Beginn des Wirtschaftsjahres fehlt, sagt Haben das und verweist auf den Upload; die Einstellung in sevDesk ändert Haben nicht.
- sevDesk entfernt aus Belegnummern Zeichen, die im DATEV-Feld nicht erlaubt sind (etwa Punkt und Umlaute), und schreibt von längeren Nummern nur die letzten 36 ins Belegfeld 1 des DATEV-Exports. Der Abgleich „Jede Buchung mit Belegnummer findet ihren Beleg“ erkennt das.
- In Zahlungsbuchungen steht im Belegfeld 1 oft eine interne Kennung von sevDesk (UUID). Sie ist keine Belegnummer und zählt im Abgleich unter „ohne Belegnummer“.

- Eine offene Rechnung ohne Nummer bekommt in Haben die Nummer `SD-` plus die ID aus sevDesk.
- Eine Gutschrift an einen Kunden bezieht sich über `refSrcInvoice` (sonst `origin`) auf ihre Rechnung. Eine Gutschrift auf ein Buchungskonto, dessen Art Haben nicht erkennt, übernimmt Haben erst, wenn du sie in der Belegansicht einordnest ([Wie sevDesk-Belege abgebildet werden](sevdesk-belege.md#wie-sevdesk-belege-abgebildet-werden)).
- Privates, Geldtransit, Darlehen und bei GmbH und UG Stammkapital, Gesellschafter und Steuern vom Einkommen erkennt Haben bei offenen Posten am Buchungskonto jeder Position, wie im Abgleich ([Weder Einnahme noch Ausgabe](sevdesk-belege.md#weder-einnahme-noch-ausgabe)), auch mit Umsatzsteuer, im Einzelunternehmen ebenso die Gewerbesteuer. Steht nur ein Teil eines Belegs auf einem solchen Konto, heißt der Grund „teils Privates, Darlehen oder Steuern vom Einkommen“: in sevDesk prüfen und von Hand erfassen.
- Den Export für die Betriebsprüfung (GoBD) aus sevDesk legst du als „IDEA-Export“ ab; danach richtet sich die Prüfung „IDEA-Export archiviert“.
- Übernimmt die Steuerberatung deine Buchungen aus sevDesk in DATEV und schreibt sie dort fest, kannst du für ein abgeschlossenes Jahr statt des Exports aus sevDesk ihre Stapel ablegen, alle in einem Upload, auch als ZIP ([Ein Jahr aus der Kanzlei](lexoffice.md#datev-buchungsstapel)). Lege für dasselbe Jahr nur eines von beiden ab. Kommt das zweite in einem späteren Upload, lehnt Haben seinen Zeitraum ab; im selben Upload lässt sich ein zweiter Export desselben Jahres nicht sicher erkennen, weil sich seine Buchungen in Text oder Belegnummer unterscheiden.
- Im Jahresexport stehen die Belege aus sevDesk ebenfalls unter `lexoffice/`; die Spalte „Quelle“ in `belege.csv` sagt, woher ein Beleg stammt.

## Andere API-Adresse

Haben spricht standardmäßig mit `https://my.sevdesk.de/api/v1`. Mit der Umgebungsvariable `SEVDESK_API_URL` setzt du eine andere Basis-URL, etwa zum Testen gegen einen nachgestellten Server.

## Vor der Kündigung

- [ ] Abruf ist fertig, die Liste der fehlgeschlagenen Belege ist leer, kein Buchungskonto ist unklar (sonst noch einmal abrufen oder die Kontoart von Hand festlegen)
- [ ] Jeder Beleg hat eine Datei oder ist in sevDesk geprüft als ohne Datei bestätigt (Abgleich je Jahr)
- [ ] Alle Auftragsdokumente sind vorhanden und deren Original-PDFs ergänzt
- [ ] Übernommene wiederkehrende Rechnungen geprüft und aktiviert, in sevDesk deaktiviert
- [ ] Übernommene Dauerbelege geprüft und fortgesetzt, in sevDesk deaktiviert
- [ ] Für jedes Geschäftsjahr: DATEV-Export, GoBD-Export, ELSTER-Protokolle (außer denen der [übermittelten Voranmeldungen](#übermittelte-voranmeldungen)) und Kontoauszüge abgelegt, jeweils mit Jahr
- [ ] Einnahmen, Ausgaben, Umsatz- und Vorsteuer je Jahr mit sevDesk verglichen
- [ ] Offene Posten übernommen oder die Gründe geklärt
- [ ] Nächste Rechnungsnummer in Haben gesetzt
- [ ] Jahresexport für jedes übernommene Jahr heruntergeladen
- [ ] API-Token in Haben entfernt (das löscht ihn nur in Haben, nicht in sevDesk)
