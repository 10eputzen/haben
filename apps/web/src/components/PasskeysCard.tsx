import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../lib/auth-client.ts";
import { formatDate } from "../lib/format.ts";
import { PASSKEYS_NUR_PASSKEY } from "../lib/passwort.ts";
import { useAction } from "../lib/use-action.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { NoticeBanner } from "./NoticeBanner.tsx";
import { NurPasskey } from "./NurPasskey.tsx";

const app = getRouteApi("/_app");

/** Passkeys des angemeldeten Kontos (Einstellungen des Inhabers, Startseite der Steuerberatung) */
export function PasskeysCard() {
  // aktualisiert sich nach Hinzufügen und Entfernen selbst
  const passkeys = authClient.useListPasskeys().data ?? [];
  const action = useAction();
  const { busy, notice } = action;
  const [removing, setRemoving] = useState<(typeof passkeys)[number] | null>(null);
  const { user } = app.useRouteContext();
  // Solange nur Passkeys gehen, bleiben mindestens zwei (Trigger passkey_minimum); dann fehlt „Entfernen“ (DESIGN.md)
  const entfernbar = !user.nurPasskey || passkeys.length > PASSKEYS_NUR_PASSKEY;

  // better-auth meldet Fehler im Ergebnis statt per Exception
  const run = (work: () => Promise<{ error?: { message?: string } | null } | undefined>, success: string) =>
    action.run(async () => {
      const result = await work();
      if (result?.error) throw new Error(result.error.message ?? "Fehlgeschlagen");
    }, success);

  return (
    <section className="card" aria-labelledby="passkey-heading">
      <h2 id="passkey-heading">Passkeys</h2>
      {passkeys.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Noch kein Passkey. Mit einem Passkey meldest du dich ohne Passwort an.
        </p>
      ) : (
        passkeys.map((passkey) => (
          <div key={passkey.id} className="history-row">
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontWeight: 500 }}>{passkey.name || "Passkey"}</span>
              {passkey.createdAt && <span className="small muted">angelegt {formatDate(passkey.createdAt)}</span>}
            </div>
            {entfernbar && (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setRemoving(passkey)}>
                Entfernen
              </button>
            )}
          </div>
        ))
      )}
      {!entfernbar && (
        <p className="small muted" style={{ margin: 0 }}>
          Solange du dich nur mit Passkey anmeldest, bleiben mindestens zwei Passkeys.
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => run(() => authClient.passkey.addPasskey({ name: "Haben" }), "Passkey hinzugefügt.")}
        >
          Passkey hinzufügen
        </button>
      </div>
      <NurPasskey passkeys={passkeys.length} nurPasskey={user.nurPasskey} role={user.role} busy={busy} run={action.run} />
      <ConfirmDialog
        open={removing !== null}
        title={removing?.name ? `Passkey „${removing.name}“ entfernen?` : "Passkey entfernen?"}
        confirmLabel="Entfernen"
        danger
        onConfirm={() => {
          if (removing) void run(() => authClient.passkey.deletePasskey({ id: removing.id }), "Passkey entfernt.");
        }}
        onClose={() => setRemoving(null)}
      >
        <p>
          Mit diesem Passkey kannst du dich danach nicht mehr anmelden.{" "}
          {user.nurPasskey
            ? "Die Anmeldung mit einem anderen Passkey bleibt möglich."
            : "Die Anmeldung mit Passwort oder einem anderen Passkey bleibt möglich."}
        </p>
      </ConfirmDialog>
      <NoticeBanner notice={notice} />
    </section>
  );
}
