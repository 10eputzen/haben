# Stripe

Holt die Balance Transactions eines Stripe-Kontos über die API: Zahlungen, Erstattungen, Streitfälle, Gebühren und Auszahlungen. Für Nutzer beschrieben unter „Stripe-Umsätze über die API“ in [`docs/bank-zahlungsdienstleister.md`](../../../../../../../docs/bank-zahlungsdienstleister.md#stripe-umsätze-über-die-api).

## Voraussetzungen

- Eingeschränkter Schlüssel `rk_live_…` mit Lesezugriff auf „Guthaben“ und „Konto“; ein geheimer Schlüssel `sk_live_…` geht auch. Testschlüssel lehnt Haben ab.
- Für Metadaten im Verwendungszweck zusätzlich Lesezugriff auf Zahlungen und Erstattungen.
- Der Server erreicht `api.stripe.com`.

## Dateien

| Datei | Inhalt |
| --- | --- |
| `plugin.ts` | Adapter nach `PspAdapter` (`../adapter.ts`), mit `pflege` |
| `regeln.ts` | Fenster und nächster Start ohne Datenbank, Test in `regeln.test.ts` |

Client, Auszug und Lieferung liegen ohne Datenbank in `packages/import/src/stripe/`, die Tests mit Postgres noch als `stripe*.test.ts` im Modul.

## Pflege

Wer das Plugin pflegt, sein Stand und der Tag der letzten Prüfung stehen in `plugin.ts` im Feld `pflege`; der Dialog „Zahlungsdienstleister hinzufügen“ zeigt sie.

| Geprüft | Womit |
| --- | --- |
| Balance Transactions, Konto, Rechte | aufgezeichnete Antworten in `packages/import/test-fixtures/stripe/` (siehe README dort) |
