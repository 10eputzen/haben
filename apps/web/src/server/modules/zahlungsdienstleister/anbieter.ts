import type { PspAdapter } from "./adapter.ts";
import { ebayAdapter } from "./ebay.ts";
import { paypalAdapter } from "./paypal.ts";

/*
 * Die Anbieter mit Adapter (#1729). Ein Anbieter liegt als Plugin in seinem Ordner (`<provider>/plugin.ts` mit README, #2824);
 * Vite sammelt die Ordner beim Bauen ein, ohne Eintrag hier. PayPal und eBay stehen noch als Datei daneben, bis sie umziehen.
 * Tabelle, Zeitplan und Oberfläche nehmen jeden Anbieter auf (die übrigen Einträge: Skill anbindung-hinzufuegen).
 *
 * import.meta.glob gibt es nur, wo Vite den Code baut (App, Vitest), nicht unter Bun allein. Keine Kommandozeile, die Bun
 * direkt startet (Migration, Umstellung, Belegimport, Betrieb), lädt heute diese Datei; käme eine dazu, bräche sie beim Start.
 */
// biome-ignore lint/suspicious/noExplicitAny: Zugang und Config sind je Plugin verschieden; ANBIETER vergisst sie wie bisher
export const PLUGIN_MODULE = import.meta.glob<{ default: PspAdapter<any, any> }>("./*/plugin.ts", { eager: true });

/** Reihenfolge im Dialog „Zahlungsdienstleister hinzufügen“: die Plugins nach Ordnername, dann die übrigen */
export const ANBIETER = [...Object.values(PLUGIN_MODULE).map((m) => m.default), paypalAdapter, ebayAdapter] as unknown as readonly PspAdapter[];

export function adapterFuer(provider: string): PspAdapter | null {
  return ANBIETER.find((a) => a.provider === provider) ?? null;
}
