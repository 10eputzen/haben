# Stripe

Holt die Balance Transactions eines Stripe-Kontos über die API: Zahlungen, Erstattungen, Streitfälle, Gebühren und Auszahlungen. Für Nutzer beschrieben unter „Stripe-Umsätze über die API“ in [`docs/bank-zahlungsdienstleister.md`](../../../../../../../docs/bank-zahlungsdienstleister.md#stripe-umsätze-über-die-api).

## Voraussetzungen

- Eingeschränkter Schlüssel `rk_live_…` mit Lesezugriff auf „Guthaben“ und „Konto“; ein geheimer Schlüssel `sk_live_…` geht auch. Testschlüssel lehnt Haben ab.
- Für Metadaten im Verwendungszweck zusätzlich Lesezugriff auf Zahlungen und Erstattungen.
- Der Server erreicht `api.stripe.com`.

## Dateien

| Datei | Inhalt |
| --- | --- |
| `plugin.ts` | Adapter nach `PspAdapter` (`../adapter.ts`) |
| `regeln.ts` | Fenster und nächster Start ohne Datenbank, Test in `regeln.test.ts` |

Client, Auszug und Lieferung liegen ohne Datenbank in `packages/import/src/stripe/`, die Tests mit Postgres noch als `stripe*.test.ts` im Modul.

## Pflege

Gepflegt vom Maintainer-Team. Zuletzt geprüft am 9. Dezember 2026.

| Geprüft | Womit |
| --- | --- |
| Balance Transactions, Konto, Rechte | aufgezeichnete Antworten in `packages/import/test-fixtures/stripe/` (siehe README dort) |
