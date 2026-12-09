import { PRIVATENTNAHME } from "@haben/core";
import { useState } from "react";
import type { Betragszeile } from "../lib/betragszeile.ts";
import { KostenstelleWahl, type KostenstellenWahlwert } from "./KostenstelleWahl.tsx";
import { EinklappAbschnitt } from "./firma/EinklappAbschnitt.tsx";

const dimensionen = ["kost1", "kost2"] as const;

export function DauerbelegKostenstellen({
  kostenstellen,
  amounts,
  updateKostenstelle,
}: {
  kostenstellen: readonly KostenstellenWahlwert[];
  amounts: readonly Betragszeile[];
  updateKostenstelle: (key: number, feld: "kost1Id" | "kost2Id", id: string | null) => void;
}) {
  const [offen, onOffen] = useState(false);
  const zugeordnet = amounts.filter((a) => a.kost1Id || a.kost2Id);
  const erlaubt = (a: Betragszeile) => a.category !== PRIVATENTNAHME && a.category !== "einfuhrumsatzsteuer";
  if (zugeordnet.length === 0 && (!kostenstellen.some((k) => !k.archivedAt) || !amounts.some(erlaubt))) return null;
  return (
    <EinklappAbschnitt
      id="dauerbeleg-kostenstellen"
      titel="Kostenstellen je Position"
      kurz={zugeordnet.length ? `${zugeordnet.length} zugeordnet` : undefined}
      offen={offen}
      onOffen={onOffen}
      ebene={2}
    >
      {amounts.map((a, index) =>
        !erlaubt(a) && !a.kost1Id && !a.kost2Id ? null : (
          <div className="form-row cols-2" key={a.key}>
            {!erlaubt(a) && <p className="field-hint">Entferne die Zuordnung für diese Position.</p>}
            {dimensionen.map((dimension) => {
              const feld = `${dimension}Id` as const;
              return (
                <KostenstelleWahl
                  key={dimension}
                  kostenstellen={erlaubt(a) ? kostenstellen : kostenstellen.filter((k) => k.id === a[feld])}
                  dimension={dimension}
                  label={`${dimension.toUpperCase()} Position ${index + 1}`}
                  value={a[feld] ?? ""}
                  onChange={(id) => updateKostenstelle(a.key, feld, id || null)}
                />
              );
            })}
          </div>
        ),
      )}
    </EinklappAbschnitt>
  );
}
