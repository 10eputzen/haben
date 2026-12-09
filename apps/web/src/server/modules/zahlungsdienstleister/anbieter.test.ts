import { PAYMENT_PROVIDERS } from "@haben/core";
import { INTERNAL_PROVIDERS, pluginFehler } from "@haben/import";
import { FORMAT_NAMEN } from "@haben/import/format-namen";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

// anbieter.ts lädt über die Adapter die Umgebung der App; ohne Datenbank reichen Platzhalter
let anbieter: typeof import("./anbieter.ts");
beforeAll(async () => {
  Object.assign(process.env, {
    DATABASE_URL: process.env.DATABASE_URL ?? "postgres://ungenutzt@localhost/ungenutzt",
    BETTER_AUTH_SECRET: "x".repeat(32),
    BETTER_AUTH_URL: "http://localhost:3000",
    HABEN_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  });
  anbieter = await import("./anbieter.ts");
});

const readmeNeben = (pfad: string) => existsSync(fileURLToPath(new URL(`${dirname(pfad)}/README.md`, import.meta.url)));
const pluginsVon = () => Object.values(anbieter.PLUGIN_MODULE).map((m) => m.default.provider);

describe("Zahlungsdienste als Plugin im eigenen Ordner (#2824)", () => {
  it("findet Stripe ohne Eintrag in einer Liste und prüft Kennung und README jedes Plugins", () => {
    expect(pluginsVon()).toEqual(["stripe"]);
    expect(pluginFehler(anbieter.PLUGIN_MODULE, (p) => p.provider, readmeNeben)).toEqual([]);
  });

  it("Reihenfolge der Anbieter wie vor den Ordnern", () => {
    expect(anbieter.ANBIETER.map((a) => a.provider)).toEqual(["stripe", "paypal", "ebay"]);
  });

  // Diese Listen liegen in Paketen oder werden ohne Vite gelesen und entstehen deshalb nicht aus den Ordnern
  it("jedes Plugin steht in den festen Listen der Pakete", () => {
    for (const provider of pluginsVon()) {
      expect(Object.keys(PAYMENT_PROVIDERS), provider).toContain(provider);
      expect(INTERNAL_PROVIDERS, provider).toContain(provider);
      expect(Object.keys(FORMAT_NAMEN), provider).toContain(`${provider}-api`);
    }
  });
});
