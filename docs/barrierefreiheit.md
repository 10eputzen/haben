---
title: "Barrierefreiheit und Tastaturbedienung"
description: >-
  Haben ist vollständig per Tastatur bedienbar und wird in der CI automatisch gegen WCAG 2.2 AA
  geprüft – mit Tastenkürzeln und Hinweisen für Screenreader.
---

# Barrierefreiheit und Tastatur

Haben lässt sich vollständig mit der Tastatur bedienen und erfüllt nach den automatischen Prüfungen die Kriterien der WCAG 2.2 auf Stufe AA. Jede Änderung wird in der CI mit [axe-core](https://github.com/dequelabs/axe-core) und eigenen Tastaturtests geprüft (siehe [Wie das geprüft wird](#wie-das-geprüft-wird)).

> [!NOTE]
> Automatische Prüfungen finden etwa ein Drittel bis die Hälfte aller Barrieren. Mit Screenreadern (NVDA, VoiceOver, Orca) ist Haben noch nicht systematisch getestet. Wenn dir etwas auffällt, freuen wir uns über ein [Issue](https://github.com/Speicherstadt/haben/issues).

## Mit der Tastatur bedienen

| Taste | Wirkung |
| --- | --- |
| `Tab` / `Umschalt+Tab` | Zum nächsten bzw. vorigen Bedienelement. Das Element mit dem Fokus hat immer einen sichtbaren Rahmen. |
| `Enter` | Link öffnen, Knopf auslösen, Formular absenden |
| `Leertaste` | Knopf auslösen, Haken setzen, Abschnitt oder Gruppen-Flyout öffnen |
| `Strg+K` / `⌘+K`, `/` | [Schnellsuche](suche.md) öffnen (`/` nur außerhalb von Eingabefeldern, am Handy auch über die Lupe neben **Menü**); darin `Pfeil hoch`/`runter`, `Home`/`End` und `Enter` zum Öffnen |
| `Strg+B` / `⌘+B` | Seitenleiste am Desktop ein- und ausklappen (nicht in Eingabefeldern) |
| `?` | Übersicht der Tastenkürzel öffnen. Sie zeigt nur, was auf der aktuellen Seite wirkt: zuerst die Kürzel der Seite, zuletzt unter **Global** die, die überall gelten (nur außerhalb von Eingabefeldern; ohne Tastatur über **Tastenkürzel anzeigen** in der [Schnellsuche](suche.md#aktionen)) |
| `Pfeil hoch`/`runter`, `Pfeil rechts`/`links` | In der eingeklappten Seitenleiste von Symbol zu Symbol, Marke und Schnellsuche eingeschlossen; `Pfeil rechts` öffnet das Flyout einer Gruppe, darin von Link zu Link, `Pfeil links` schließt es wieder |
| `Esc` | Schließt ein Gruppen-Flyout der eingeklappten Seitenleiste, das Menü auf dem Handy, die Befehlspalette oder die Übersicht der Tastenkürzel und gibt den Fokus an den Auslöser zurück; blendet den Namen eines Symbols der eingeklappten Leiste aus |

- **Zum Inhalt springen:** Der erste `Tab` auf jeder Seite zeigt den Link **Zum Inhalt springen**. Mit `Enter` überspringst du die Navigation.
- **Nach einem Seitenwechsel** steht der Fokus am Anfang des Inhalts, nicht mehr in der Navigation. Der nächste `Tab` führt zum ersten Element der neuen Seite. Filter und Suche ändern nur die Liste, der Fokus bleibt, wo er ist. Nach den Aktionen **Beleg hochladen** und **Umsätze importieren** der [Schnellsuche](suche.md#aktionen) steht er auf dem Knopf für die Dateiauswahl.
- **Anmelden:** Nach **Passwort verwenden** steht der Fokus im Feld **E-Mail**.
- **Knopfzeilen:** `Tab` geht die Knöpfe in der Folge durch, in der sie zu sehen sind. Hat die Zeile eine Hauptaktion wie **Speichern**, steht sie zuletzt und ein Gefahrknopf wie **Löschen** zuerst. Ein Gefahrknopf, der Gespeichertes löscht, fragt erst nach. Ausnahme ist die Rückfrage auf dem Handy: **Abbrechen** steht unter der Aktion, wo der Daumen liegt, hat beim Öffnen den Fokus, und `Tab` geht von dort nach oben zur Aktion.
- **Fehlende Angaben:** Der Knopf eines Formulars bleibt bedienbar, auch wenn noch etwas fehlt. Ein Druck darauf schreibt unter jedes betroffene Feld, was fehlt oder nicht stimmt, und setzt den Fokus ins erste davon; der Screenreader liest dabei Feldname und Fehler. Bei der manuellen Buchung steht ein Fehler unter seiner Zeile, und das Feld ist markiert; was die ganze Buchung betrifft, steht als Liste unter der Tabelle, und das Konto der ersten Zeile verweist darauf. Gesperrt ist ein Knopf nur, während er arbeitet, wenn es nichts zu tun gibt, wenn etwas außerhalb des Formulars fehlt, etwa das Zertifikat für ELSTER (der Grund steht dann über dem Knopf), oder wenn direkt darüber steht, was nicht passt, etwa die Abweichung einer Auszahlung von Google Play.
- **Dateien hochladen:** Statt Drag-and-drop öffnen **Dateien auswählen** und **Foto aufnehmen** den Dateidialog des Systems.
- **Positionen verschieben** (Rechnung, Angebot, wiederkehrende Rechnung): `Enter` oder `Leertaste` am Griff vorn an der Position öffnet **Nach oben** und **Nach unten**; am Griff einer Überschrift verschiebt das ihre ganze Gruppe. Der Fokus bleibt am Griff, der Screenreader nennt die neue Stelle.
- **Kunde, Lieferant und Artikel suchen** (Kunde im Rechnungs- und Angebotseditor, bei Serienrechnungen und Textbausteinen, Lieferant im Beleg und im Dauerbeleg, Artikel im Editor): Beim Tippen erscheint eine Trefferliste. `Pfeil runter` und `Pfeil hoch` bewegen den aktiven Treffer und laufen an den Enden um; unter dem letzten Treffer erreichen sie die Aktionen wie „Neuen Kunden anlegen“, die `Enter` auslöst. `Enter` übernimmt einen Treffer, `Esc` schließt die Liste, in einem Dialog nur die Liste; `Alt+Pfeil runter` öffnet sie, ohne einen Treffer zu wechseln. `Pos1`, `Ende` und `Bild auf`/`Bild ab` bleiben im Feld. Bei Kunden und Lieferanten übernimmt auch `Tab` den aktiven Treffer, nie eine Aktion. Den gewählten Kontakt bearbeitet der Stift im Feld, mit `Tab` erreichbar.
- **Steuersatz am Beleg** (Positionen): Tippen zeigt die passenden Sätze und den getippten als letzte Zeile. `Pfeil runter` und `Pfeil hoch` bewegen, `Enter` und `Tab` übernehmen die aktive Zeile, `Esc` stellt den vorigen Satz wieder her. Ein Klick daneben oder `Enter` bei geschlossener Liste übernimmt nur Eindeutiges, sonst springt das Feld auf den vorigen Satz zurück; abgeschickt wird das Getippte nie. Ein Satz über 25 % bleibt stehen, das Feld ist als ungültig markiert und nennt den Grund.
- **Auswahl** (zuerst die Umsatzsteuer im Rechnungs- und Angebotseditor und bei Serienrechnungen, dann die Schrift der Beleggestaltung):
    - Geschlossen: `Enter`, `Leertaste` oder die Pfeile öffnen die Liste beim gewählten Eintrag, `Pos1` und `Ende` beim ersten und letzten. Ein Buchstabe öffnet sie beim nächsten passenden Eintrag nach dem gewählten; mehrere Buchstaben schnell nacheinander suchen weiter, derselbe Buchstabe wiederholt geht zum nächsten.
    - Offen: Die Pfeile bewegen und laufen an den Enden um; `Pos1` und `Ende` springen zum ersten und letzten Eintrag, `Bild auf` und `Bild ab` um zehn ohne Umlauf. Ausgegraute Einträge lassen sich ansteuern, damit der Grund vorgelesen wird, aber nicht wählen.
    - Schließen: `Enter`, `Leertaste` und `Alt`+`Pfeil hoch` übernehmen, `Tab` übernimmt und geht weiter, `Esc` schließt ohne Änderung.
    - Am Handy: Auf schmalen Bildschirmen (bis 640px) öffnet die Liste als Blatt von unten; die Tasten sind dieselben, der Fokus steht dann in der Liste und kehrt beim Schließen ins Feld zurück.
    - Probe: Bei der Schrift zeigt das Blatt der Vorschau den aktiven Eintrag zur Probe, ein Status darüber sagt es an. Neben dem Blatt übernehmen `Enter` und `Leertaste`, ohne die Liste zu schließen; `Tab` und `Alt`+`Pfeil hoch` übernehmen und schließen, `Esc` nimmt die Probe zurück. Unter Einstellungen und am Handy schließt die Liste wie jede Auswahl.
- **Darstellung** unten in der Navigation: öffnet wie eine Auswahl eine Liste mit zwei Spalten, links Farbe, rechts Modus. `Pfeil links` und `Pfeil rechts` wechseln die Spalte, die Pfeile hoch und runter bewegen darin; was die Tastatur gerade trifft, zeigt Haben zur Probe. `Enter` und `Leertaste` übernehmen und lassen die Liste offen, `Tab` und `Alt`+`Pfeil hoch` übernehmen und schließen, `Esc` schließt sie und zeigt wieder die gespeicherte Wahl. Ein Buchstabe springt über beide Spalten, etwa `d` zu Dunkel. Am Handy (bis 640px) öffnet stattdessen ein Blatt mit Modus und Farbe als Optionsfelder: Die Pfeiltasten wählen in der Gruppe, `Tab` geht zur nächsten, **Fertig** oder `Esc` schließen.
- **Diagramm unter Auswertungen:** Mit `Tab` springst du von Monat zu Monat und siehst die Werte. Dieselben Zahlen stehen unter **Als Tabelle anzeigen**.

Tastenkürzel einzelner Seiten und der Textfelder, wie sie auch die Übersicht mit `?` zeigt:

| Seite | Kürzel |
| --- | --- |
| [Bankabgleich](bank.md#zuordnen) | `Enter` ordnet zu, `J` nächster, `K` voriger Umsatz, `Leertaste` markiert einen Umsatz mit bestätigbarem Vorschlag zum gemeinsamen Bestätigen |
| [Beleg prüfen](belege.md#belege-nacheinander-prüfen) | `J`/`→` nächster, `K`/`←` voriger Beleg, `Strg+Enter` / `⌘+Enter` bucht, `Esc` zurück zur Liste |
| [Belegtexte](rechnungen.md#fett-kursiv-unterstrichen-und-listen) und andere Textfelder mit den Knöpfen **F**, **K**, **U** | `Strg+B` / `⌘+B` fett, `Strg+I` / `⌘+I` kursiv, `Strg+U` / `⌘+U` unterstrichen |

Die Kürzel der Seiten wirken nicht, solange der Fokus in einem Eingabefeld steht; nur `Strg+Enter` bucht einen Beleg auch aus einem Eingabefeld. Steht der Fokus in einem Bereich, der seitlich rollt (ein herangezoomter Beleg, eine breite Tabelle), rollen `←` und `→` den Bereich, statt den Beleg zu wechseln. Haben zeigt die Kürzel so, wie sie auf deiner Tastatur stehen: am Mac, iPhone und iPad mit `⌘`, sonst mit `Strg`.

## Darstellung

- **Kontraste:** Text, Links und Knöpfe erreichen in allen vier Farben, hell und dunkel, mindestens 4,5:1, Fokusrahmen und Bedienelemente mindestens 3:1. Im dunklen Modus sind Links dafür heller als die Akzentfarbe der Knöpfe.
- **Vergrößern:** Die Seiten passen sich der Breite an. Auch bei 390 px Breite (Handy oder stark vergrößert) gibt es keine waagrechte Bildlaufleiste. Breite Tabellen scrollen dann in ihrer Karte; ist eine Tabelle breiter als der Platz, erreichst du sie mit `Tab` und scrollst mit den Pfeiltasten.
- **Tippflächen** sind mindestens 24 × 24 px groß, Knöpfe und Eingabefelder auf Touch-Geräten 44 px hoch. Felder haben dort 16 px Schrift, damit Safari auf dem iPhone die Seite beim Antippen nicht vergrößert; mit zwei Fingern vergrößern geht weiterhin.
- **Weniger Bewegung:** Ist im System „Bewegung reduzieren“ eingestellt, verzichtet Haben auf Übergänge.
- **Sprache:** Die Seiten sind als Deutsch ausgezeichnet (`lang="de"`), damit Vorlese- und Übersetzungsprogramme richtig betonen.

## PDFs

In Rechnungen, Angeboten, Mahnungen und den übrigen PDFs, die Haben selbst setzt, findet ein Screenreader den Titel als Überschrift, erkennt Tabellen und liest den Firmennamen als Alternativtext zum Logo. Briefpapier, Falzmarken und den großen Entwurfsstempel überspringt er. Bei Entwürfen von Rechnungen und Mahnungen nennt der Dokumenttitel den Entwurfsstatus. Bei einem [eigenen Layout](belegvorlagen.md) bestimmt die Vorlage die Dokumentstruktur und den Titel (`set document(title: d.docTitle)`). Das Übermittlungsprotokoll von ELSTER erzeugt ERiC.

Hat ein PDF aus Haben einen Dokumenttitel, bittet es das PDF-Programm, ihn statt des Dateinamens im Fenster zu zeigen.

Mit [veraPDF](https://verapdf.org/) 1.30.4 und dem Profil PDF/UA-1 einmal geprüft (Dezember 2026, nicht in der CI): Jede Art von PDF, die Haben setzt, in jedem eingebauten Layout, erfüllt die automatisch prüfbaren Regeln bis auf die Kennzeichnung als PDF/UA im XMP (Regel 5-1). Als PDF/UA kennzeichnet Haben sie nicht, weil eigene Layouts PDF/UA nicht sicher erfüllen. Was nur ein Mensch beurteilen kann, etwa Lesereihenfolge und Sinn der Alternativtexte, ist nicht geprüft.

## Wie das geprüft wird

`apps/web/e2e/barrierefreiheit.spec.ts` läuft in der CI nach dem Durchlauf in `app.spec.ts`, also mit Kunden, Rechnungen, Belegen und Bankumsätzen in der Datenbank. Seiten, deren Daten die Abschnitte `rechnungen-*.spec.ts` und `belege-steuern-*.spec.ts` anlegen (Angebote, Kasse, Anlagen, Darlehen, Zusammenfassende Meldung …), prüfen diese Dateien am Ende selbst mit axe, am Desktop und am Handy; die ELSTER-Einstellungen mit Zertifikat dazu hell und dunkel. Ebenso prüft `gmbh.spec.ts` Abschluss, Jahreserklärung und Archiv der GmbH am Handy und scrollt dort die DATEV-Buchungen nur mit `Tab` und Pfeiltaste bis zur letzten Spalte. Die Seiten sind auf mehrere Tests verteilt, die parallel laufen:

1. **axe-core** prüft gegen WCAG 2.0, 2.1 und 2.2 (A und AA) und die Best Practices von axe, am Desktop und am Handy (320 px, die Breite aus WCAG 1.4.10) samt Felder- und 44px-Touch-Prüfung, dazu die Anmeldeseite und das offene Handy-Menü. Standardmäßig (ohne `E2E_VOLL=1`, also in Pull Requests, auf `main` und lokal) laufen die repräsentativen Kernseiten (`KERNSEITEN`, zusammen jede Art von Liste, Formular, Auswertung und Einstellung), im Nacht- und Release-Workflow (`ci-voll.yml`, `E2E_VOLL=1`) jede Seite aus `PAGES`. axe läuft nur im Standard-Theme Wald.
2. Die **Farbkontraste** prüft axe zusätzlich im dunklen Wald. Die übrigen Farben unterscheiden sich nur in den Variablen in `styles.css`; `apps/web/src/lib/theme-kontrast.test.ts` rechnet für jede Farbe hell und dunkel nach der Formel aus WCAG nach, dass Schrift, Links, Hinweise und Navigation auf ihren Flächen 4,5 : 1 erreichen und die Rahmen von Feldern, Auswahllisten, Chips und Suchfeldern, die Fokusrahmen sowie die Kontur der gewählten Umsatzzeile 3 : 1. Das Firmenportal hat ein eigenes Stylesheet mit den Werten von Wald (`apps/firmenportal/src/stil.ts`); dort rechnet `stil.test.ts` den Rahmen des Suchfelds und den Fokusrahmen hell und dunkel nach.
3. **Anmelden nur mit der Tastatur:** Tab, Enter und Tippen, ohne Mausklick.
4. **Sprunglink und Seitenwechsel:** Der erste Tab trifft den Sprunglink, Enter setzt den Fokus auf den Inhalt; ein Seitenwechsel über die Navigation oder über einen Link im Inhalt ebenso.
5. **Sichtbarer Fokus:** Der Test tabbt durch die wichtigsten Seiten. Jedes Element, das den Fokus bekommt, muss einen mindestens 2 px breiten Rahmen haben.
6. **Handy-Menü:** öffnet mit Enter, Tab führt hinein, Esc schließt es und gibt den Fokus an den Menüknopf zurück.
7. **Aktueller Bereich:** Im Archiv tragen nur der gewählte Bereich und die gewählten Filter `aria-current`; die Reiter brechen am Handy und in mittlerer Breite um, alle stehen im Bild, auch der gewählte, wenn die Seite per Link geöffnet ist.
8. **Befehlspalette (`Strg+K`):** öffnet mit `Strg+K`, lässt sich per `Pfeil hoch`/`runter` und `Home`/`End` navigieren, schließt mit `Esc` unter Rückgabe des Fokus und besteht axe hell, dunkel und am Handy; Öffnen per Knopf **Suche** auf Desktop und Handy, Sperre über einem offenen Dialog und `Enter`-Auswahl prüft ergänzend `apps/web/e2e/befehlspalette.spec.ts`.

Findet axe einen Verstoß, nennt der Testbericht Regel, Element und Grund. Wie du die Tests lokal startest, steht unter [Entwicklung](entwicklung.md#ende-zu-ende-tests-mit-playwright).

Für neue Oberflächen gilt:

- Bedienelemente sind `<button>`, `<a>` oder Formularelemente, keine `<div>` mit `onClick`.
- Formularfelder und Auswahllisten stehen immer in `Field`, Dateien wählt `FilePicker` oder `UploadButton`; die Regeln dazu stehen in [`DESIGN.md`](https://github.com/Speicherstadt/haben/blob/main/DESIGN.md#felder) unter „Felder“ und „Datei-Felder“.
- Farben über die Variablen in `styles.css`: Text in Akzentfarbe mit `var(--link)`, nicht `var(--accent)`, sonst fällt der Kontrast in den dunklen Themes durch.
- Wer `outline: none` setzt, zeigt den Fokus anders (z. B. `:focus-within` am umgebenden Element).
- Was beim Scrollen stehen bleibt, verdeckt kein Element mit Fokus (WCAG 2.4.11): Unter dem festen Seitenkopf beginnt es bei `var(--below-head)`, `scroll-padding-top` an `html` rechnet den Kopf schon ein. Bleibt darunter noch etwas stehen, bekommt es eine feste Höhe, die `scroll-padding-top` dazurechnet. In Formular-Dialogen hält `FormDialog` das Feld mit Fokus über der stehenden Knopfzeile, auch wenn es nur halb dahinter läge; das prüft `belege-steuern-einstellungen.spec.ts` an „Abgabe vermerken“. `kopfzeile.spec.ts` tabbt dazu durch den langen Rechnungsentwurf und den Kontaktdialog. Bei sehr niedrigem Fenster (400 % Zoom, bis 300 px Höhe) scrollt der Kopf mit, weil er sonst das Fenster füllte.
- Was eine Aktion im stehenden Kopf meldet oder nachfragt, liegt sonst oft außer Sicht: `NoticeBanner` holt sich selbst ins Bild, eigene Hinweise über `useRevealWhen`.
- Folge der Knöpfe und Tab-Reihenfolge: [`DESIGN.md`](https://github.com/Speicherstadt/haben/blob/main/DESIGN.md#reihenfolge-der-knöpfe), „Reihenfolge der Knöpfe“; `knopfreihenfolge.spec.ts` prüft sie.
- Dialoge sind `<dialog>` mit `showModal()`: Der Fokus geht hinein, in Formular-Dialogen auf das erste Feld, Esc schließt, der Rest der Seite ist nicht bedienbar, und beim Schließen kehrt der Fokus auf den Auslöser zurück (`FormDialog`, Vorschau in `DocumentPreview.tsx`).
- Eine Suche mit Trefferliste nutzt `Combobox.tsx` nach dem Muster „Editable Combobox With List Autocomplete“ der [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/): Der Fokus bleibt im Feld, `aria-activedescendant` zeigt den aktiven Eintrag. Am Handy (bis 640px) öffnet das Feld ein Blatt mit dem Suchfeld oben, dort steht dann der Fokus. `Esc` schließt das Blatt und stellt ohne Wahl den vorigen Text wieder her (freier Text bleibt), der Fokus kehrt ins Feld zurück; `Tab` schließt es wie das Verlassen des Felds am Desktop und geht vom Feld aus weiter. Ein Knopf „Schließen“ am Ende des Blatts ist für Screenreader da und nur mit Fokus zu sehen. Eine Wahl aus einer festen Liste ist eine `Select` (`Select.tsx`) nach dem Muster „Select-Only Combobox“: ein Knopf mit `role="combobox"`, Fokus und `aria-activedescendant` wie bei der Combobox, Satz und Grund eines Eintrags per `aria-describedby`; siehe `DESIGN.md`. `steuerbefreiung.spec.ts` prüft sie mit axe bei offener Liste, `belege-steuern-steuersatz.spec.ts` das Steuersatz-Feld am Beleg mit freiem Text per Tastatur (Tippen, Pfeile, Enter, Tab, Esc, Verlassen mit Mehrdeutigem) am Desktop, mit axe bei offener Liste hell und dunkel am Desktop und am Handy, dort im Blatt mit Zifferntastatur. Esc schließt erst die offene Liste, dann den Dialog; Lage in der obersten Ebene und Schließen, wenn vom Feld nichts mehr zu sehen ist: `DESIGN.md`, Auswahllisten. `auswahl-dialog.spec.ts` prüft das im rollenden Dialog, dazu axe bei offener Liste.
- Ein Split-Button (Vorschau der Belegeditoren) folgt dem Muster „Menu Button“ der [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/): Hauptaktion und Pfeil sind getrennt fokussierbar, der Pfeil trägt `aria-haspopup="menu"` und `aria-expanded`, Enter, Leertaste und die Pfeiltasten öffnen das Menü mit dem Fokus auf dem ersten Eintrag, Esc schließt es zurück auf den Pfeil. `vorschau.spec.ts` prüft das.
- Verschwindet das Element mit dem Fokus (ein Knopf, der ein Formular aufklappt), bekommt das nächste sinnvolle Element den Fokus.
