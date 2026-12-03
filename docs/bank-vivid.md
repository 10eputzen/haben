---
title: "Kontoabruf über die Vivid Business API in Haben"
description: >-
  Konten bei Vivid Business mit einem API-Schlüssel abrufen: verbinden, 90 Tage, vorgemerkte Kartenzahlungen und was die API nicht nennt.
---

# Abruf über Vivid

Konten bei Vivid Business holt Haben über deren eigene [API](https://api.prime.vivid.money/sme-integration/docs/), ohne Enable Banking und ohne FinTS. Ohne API-Schlüssel bindest du Vivid wie jede andere Bank über Enable Banking an. Für den Abruf über die API brauchst du einen API-Schlüssel aus Vivid ([Anbindungen](installation-anbindungen.md#kontoabruf-über-vivid)).

1. Öffne unter **Geld › Verbindungen › Banken** den Abschnitt **Vivid Business**. Füge den API-Schlüssel ein und wähle **Verbinden**. Ohne Schlüssel steht am eingeklappten Abschnitt **nicht verbunden**.
2. Haben ordnet die Konten in Euro über die IBAN zu, legt fehlende an („Vivid Hauptkonto …1234“) und holt sofort die Umsätze. Danach ruft es einmal täglich ab; **Jetzt abrufen** holt sie sofort.

Was dabei gilt:

- **Zeitraum:** Vivid gibt nur die letzten 90 Tage heraus. Ältere Umsätze importierst du vor dem Verbinden per Datei. Der erste Abruf beginnt frühestens am Tag nach dem letzten Umsatz aus einer Datei oder einem anderen Abruf. Bereits abgerufene Umsätze erkennt Haben an ihrer Vivid-Kennung.
- **Vorgemerkte Kartenzahlungen** übernimmt Haben erst, wenn Vivid sie bucht, dann mit dem Tag der Zahlung und dem endgültigen Betrag. Liegt der Tag vor dem Stichtag der Quelle, meldet Haben den Umsatz im Importprotokoll und lässt den bisherigen Zeitraum unverändert. Abgelehnte Zahlungen werden nicht gebucht.
- **Tag:** Vivid nennt keinen Buchungstag, nur den Zeitpunkt der Zahlung aus deiner Sicht, bei Karten die Freigabe. Haben nimmt dessen Tag in deutscher Zeit; er kann vom Buchungstag im Kontoauszug abweichen.
- **Verwendungszweck und Gegenseite:** Die API nennt beides nicht. Bei Kartenzahlungen steht der Händler als Gegenseite, im Zweck Art, Karte, Ort und Betrag in Fremdwährung; bei Überweisungen nur „Überweisung“. Die [Vorschläge](bank.md#vorschläge) gehen dort nur nach Betrag.
- **Kontostand:** Vivid nennt nur den verfügbaren Betrag, keinen gebuchten Saldo. Haben übernimmt keinen und prüft keine Salden.
- **Rechte:** Beim Verbinden prüft Haben, ob der Schlüssel Konten und Umsätze lesen darf, bevor ein Konto von Enable Banking oder FinTS zu Vivid wechselt.
- **Schlüssel abgelehnt:** Ist der Schlüssel abgelaufen (nach höchstens 180 Tagen), gelöscht oder fehlt ihm ein Recht, steht die Verbindung auf **Schlüssel abgelehnt**, und der tägliche Abruf ruht. Mit einem neuen Schlüssel unter **Geld › Verbindungen › Banken** macht Haben dort weiter, wo es aufgehört hat; die alte Verbindung fällt weg.
- Ein Konto ruft Haben nur über einen Weg ab: Kam es bisher über Enable Banking oder FinTS, fällt es dort heraus. **Trennen** löscht den Schlüssel in Haben; in Vivid gilt er, bis du ihn dort löschst.
