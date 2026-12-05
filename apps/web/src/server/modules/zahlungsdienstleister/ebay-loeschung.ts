import { count, desc, eq } from "drizzle-orm";
import { rateLimitSchluessel } from "@speicherstadt/auth-sicherheit/ip";
import { ebayZugangSchema } from "@haben/import";
import { db, schema } from "../../db/index.ts";
import { withActor } from "../../db/actor.ts";
import { decrypt } from "../../crypto.ts";
import { env } from "../../env.ts";
import { readBodyLimited } from "../../body-limit.ts";
import { clientIp } from "../../client-ip.ts";
import { challengeAntwort, pruefeLoeschmeldung, type Loeschmeldung } from "./ebay-loeschung-protokoll.ts";
import { loeschSchluesselClient } from "./ebay-loeschung-schluessel.ts";

const schluessel = loeschSchluesselClient(
  async () => {
    const [row] = await db.select().from(schema.pspConnections).where(eq(schema.pspConnections.id, env().EBAY_DELETION_CONNECTION_ID!));
    if (row?.provider !== "ebay") throw new Error("eBay-Empfangszugang fehlt.");
    const zugang = ebayZugangSchema.parse(JSON.parse(decrypt(row.ciphertext).toString("utf8")));
    return { clientId: zugang.clientId, clientSecret: zugang.clientSecret, sandbox: (row.config as { sandbox?: boolean }).sandbox === true };
  },
  fetch,
  { apiUrl: env().EBAY_API_URL, tokenUrl: env().EBAY_TOKEN_URL },
);

export async function speichereLoeschmeldung(meldung: Loeschmeldung) {
  await withActor("system:ebay-kontoloeschung", (tx) =>
    tx
      .insert(schema.ebayDeletionNotifications)
      .values({
        id: meldung.id,
        eventAt: meldung.eventAt,
        result: "keine_kaeuferdaten_finanzaufbewahrung",
      })
      .onConflictDoNothing(),
  );
}

/** Das Ergebnis gilt für den Finanzabruf, nicht für manuell angelegte Kontakte oder andere Anwendungen. */
export async function ebayLoeschmeldungen() {
  const e = env();
  const [gesamt] = await db.select({ n: count() }).from(schema.ebayDeletionNotifications);
  const rows = await db.select().from(schema.ebayDeletionNotifications).orderBy(desc(schema.ebayDeletionNotifications.receivedAt)).limit(100);
  return {
    eingerichtet: Boolean(!e.EBAY_DELETION_SETUP && e.EBAY_DELETION_URL && e.EBAY_DELETION_TOKEN && e.EBAY_DELETION_CONNECTION_ID),
    anzahl: gesamt!.n,
    meldungen: rows.map((r) => ({
      id: r.id,
      eventAt: r.eventAt.toISOString(),
      receivedAt: r.receivedAt.toISOString(),
      processedAt: r.processedAt.toISOString(),
      ergebnis: "Keine Käuferdaten importiert; Finanzdaten nach § 147 AO aufbewahren.",
    })),
  };
}

/** Keine Sitzung: Authentizität ausschließlich über eBays Signatur. Ohne vollständige Konfiguration 404. */
export async function empfangeEbayLoeschung(request: Request, key = schluessel) {
  const e = env();
  const headers = { "cache-control": "no-store" };
  const antwort = (text: string | null, status: number) => new Response(text, { status, headers });
  if (!e.EBAY_DELETION_URL || !e.EBAY_DELETION_TOKEN || (!e.EBAY_DELETION_CONNECTION_ID && !e.EBAY_DELETION_SETUP)) return antwort(null, 404);
  if (request.method === "GET") {
    const challenge = new URL(request.url).searchParams.get("challenge_code");
    if (!challenge || challenge.length > 1024) return antwort("Ungültige Challenge.", 400);
    return Response.json({ challengeResponse: challengeAntwort(challenge, e.EBAY_DELETION_TOKEN, e.EBAY_DELETION_URL) }, { headers });
  }
  if (e.EBAY_DELETION_SETUP || !e.EBAY_DELETION_CONNECTION_ID) return antwort(null, 404);
  if (request.method !== "POST") return antwort(null, 405);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return antwort(null, 415);
  const signature = request.headers.get("x-ebay-signature") ?? "";
  if (!signature || signature.length > 4096) return antwort(null, 412);
  const bytes = await readBodyLimited(request, 32_768);
  if (!bytes) return antwort(null, 413);
  try {
    const ip = rateLimitSchluessel(clientIp(request) ?? "") ?? "unbekannt";
    const meldung = await pruefeLoeschmeldung(new TextDecoder().decode(bytes), signature, (kid) => key(kid, ip));
    if (!meldung) return antwort(null, 412);
    await speichereLoeschmeldung(meldung);
    // Erst nach dauerhafter Dokumentation des Ergebnisses bestätigen. Keine Buchung oder Löschung auslösen.
    return antwort(null, 204);
  } catch (error) {
    if (error instanceof Error && error.message === "eBay-Schlüsselabruf je IP begrenzt.")
      return new Response(null, { status: 429, headers: { ...headers, "retry-after": "60" } });
    return antwort(null, 503);
  }
}
