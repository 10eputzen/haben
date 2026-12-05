---
title: "eBay-Kontolöschungs-Meldungen"
description: "Signierter Empfang und dokumentiertes Ergebnis für den eBay-Finanzabruf."
---

# eBay-Kontolöschungs-Meldungen

eBay verlangt für den [Finanzabruf](bank-zahlungsdienstleister.md#ebay-umsätze-über-die-api) eine öffentliche HTTPS-Meldestelle. Die Ausnahme gilt nur, wenn keine eBay-Daten gespeichert werden ([eBay-Vorgaben](https://developer.ebay.com/develop/guides/sell/marketplace-user-account-deletion)).

## Einrichten

1. Einen eigenen öffentlichen Hostnamen mit gültigem Zertifikat auf den Reverse Proxy zeigen lassen. Eine `.local`-Adresse genügt nicht. Nur `/api/eingang/` an Haben weiterleiten; [Caddy- und nginx-Vorlagen](installation-anbindungen.md#eingehende-ebay-webhooks) begrenzen den Zugang.
2. `EBAY_DELETION_URL` auf die vollständige externe Adresse mit `/api/eingang/ebay-kontoloeschung` setzen. `EBAY_DELETION_TOKEN` ist ein eigener zufälliger Prüf-Token mit 32–80 Buchstaben, Ziffern, `_` oder `-`. Für eine neue Production-App zunächst zusätzlich `EBAY_DELETION_SETUP=true` setzen: Damit ist nur die Challenge erreichbar, POST-Meldungen erhalten weiterhin 404. So lässt sich das Keyset aktivieren, bevor eine OAuth-Verbindung besteht.
3. Haben neu starten und URL, Prüf-Token und Kontaktadresse im eBay Developer Portal unter **Alerts and Notifications** eintragen. Das Portal prüft die Challenge und aktiviert dadurch das Production-Keyset. Danach den [eBay-Zugang verbinden](bank-zahlungsdienstleister.md#ebay-umsätze-über-die-api).
4. `EBAY_DELETION_CONNECTION_ID` auf die UUID dieser Verbindung derselben Entwickler-App und Umgebung setzen, `EBAY_DELETION_SETUP` entfernen und Haben neu starten. Anschließend eine Testmeldung im Developer Portal senden.

Im Normalbetrieb bleibt der Empfang ohne alle drei Angaben aus (404). Der ausdrücklich aktivierte Einrichtungsmodus beantwortet ausschließlich die Challenge und speichert nichts. Private Oberfläche, Anmeldung, REST-API und OAuth-Rückleitung werden auf diesem öffentlichen Hostnamen nicht weitergeleitet.

## Verarbeitung

Der Finanzabruf verwirft Käuferkennungen, Anschriften und Freitexte, bevor eine Lieferung entsteht. Verifizierte Meldungen bekommen deshalb das Ergebnis **„Keine Käuferdaten importiert; Finanzdaten nach § 147 AO aufbewahren.“** unter Geld › Verbindungen. Gespeichert werden Meldungskennung, Zeitpunkte und Ergebnis; Käufername, Nutzerkennung, EIAS-Token und Rohinhalt der Meldung werden nicht gespeichert.

Die Finanzdaten dienen weiterhin als Buchhaltungsunterlagen ([§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Dieses Ergebnis bezieht sich ausschließlich auf den begrenzten Finanzabruf, nicht auf manuell angelegte Kontakte, Rechnungen, ältere Importwege oder andere Anwendungen. Deren personenbezogene Daten und konkrete Aufbewahrungsfristen müssen Betreiber gesondert beurteilen. Haben sucht nach einer Meldung keine neuen Adressdaten und verändert keine Buchung.

Die Liste zeigt die letzten 100 dokumentierten Ergebnisse und die Gesamtzahl. Es gibt keinen Übersichtshinweis auf offene Meldungen.

## Antworten und Schutz

| Anfrage | Antwort |
| --- | --- |
| GET mit Challenge | 200 mit JSON `challengeResponse`: SHA-256 aus Challenge, Prüf-Token und konfigurierter URL |
| Gültiger POST, Ergebnis dauerhaft dokumentiert | 204 ohne Inhalt, auch bei erneutem Empfang derselben Meldungskennung |
| Ungültige Signatur oder Meldung | 412 |
| Body größer als 32 KiB | 413 |
| Falscher Medientyp | 415 |
| Zu viele neue Schlüsselabfragen derselben IP | 429, erneuter Versuch nach 60 Sekunden |
| Vorübergehender Schlüssel- oder Speicherfehler | 503 |
| Empfang unvollständig eingerichtet | 404 |

Die ECC-Signatur wird vor jeder Speicherung gegen einen ausschließlich bei eBay abgerufenen Schlüssel geprüft. Gültige Schlüssel bleiben eine Stunde im Cache; fehlgeschlagene Abrufe eine Minute. Je IP sind fünf neue Schlüsselabfragen pro Minute erlaubt, pro Prozess insgesamt zehn. Wiederholte Fehler und parallele Abfragen derselben Kennung lösen keinen zusätzlichen Anbieteraufruf aus.

Die Client-Adresse wird wie bei der Anmeldung aus der direkten Gegenstelle und `X-Forwarded-For` vertrauter Proxys ermittelt; IPv6-Adressen zählen je `/64`. Für eigene Proxy-Netze und Proxy-Ketten `HABEN_TRUSTED_PROXIES` setzen ([Proxy-Einrichtung](installation-anbindungen.md#eingehende-ebay-webhooks)). Ohne ermittelbare Adresse teilen Anfragen ein gemeinsames Limit. Die Grenzen gelten je Prozess; bei mehreren Haben-Instanzen zusätzlich am gemeinsamen Proxy begrenzen. Das Übertragen eines Erfolgscodes bestätigt den dokumentierten Verarbeitungsschritt, keine allgemeine Freigabe sämtlicher Datenspeicherung durch eBay.
