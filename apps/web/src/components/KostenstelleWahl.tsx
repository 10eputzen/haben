import type { CSSProperties } from "react";
import { Field } from "./Field.tsx";

export interface KostenstellenWahlwert {
  id: string;
  dimension: "kost1" | "kost2";
  code: string;
  name: string;
  archivedAt: string | Date | null;
}

export function KostenstelleWahl({
  kostenstellen,
  value,
  onChange,
  label = "Kostenstelle",
  dimension = "kost1",
  style,
  disabled,
}: {
  kostenstellen: readonly KostenstellenWahlwert[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  dimension?: KostenstellenWahlwert["dimension"];
  style?: CSSProperties;
  disabled?: boolean;
}) {
  const auswahl = kostenstellen.filter((k) => k.dimension === dimension && (!k.archivedAt || k.id === value));
  if (auswahl.length === 0) return null;
  return (
    <Field label={label} style={style}>
      {(control) => (
        <select {...control} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          <option value="">Ohne Kostenstelle</option>
          {auswahl.map((k) => (
            <option key={k.id} value={k.id} disabled={Boolean(k.archivedAt)}>
              {k.code} · {k.name}
              {k.archivedAt ? " (archiviert)" : ""}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
