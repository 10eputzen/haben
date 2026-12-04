import type { CSSProperties } from "react";
import { Field } from "./Field.tsx";
import type { SelectOption } from "./Select.tsx";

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
  style,
  disabled,
}: {
  kostenstellen: readonly KostenstellenWahlwert[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  style?: CSSProperties;
  disabled?: boolean;
}) {
  const auswahl = kost1Auswahl(kostenstellen, value);
  if (auswahl.length === 0) return null;
  return (
    <Field label={label} style={style}>
      {(control) => (
        <select {...control} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          <option value="">Ohne Kostenstelle</option>
          {auswahl.map((k) => (
            <option key={k.id} value={k.id} disabled={Boolean(k.archivedAt)}>
              {k.code} {k.name}
              {k.archivedAt ? " (archiviert)" : ""}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Kostenstellen (KOST1) zur Wahl: alle offenen, eine archivierte nur, solange sie gewählt ist */
export const kost1Auswahl = (kostenstellen: readonly KostenstellenWahlwert[], value: string): KostenstellenWahlwert[] =>
  kostenstellen.filter((k) => k.dimension === "kost1" && (!k.archivedAt || k.id === value));

/**
 * Einträge für eine Auswahl (Select) in einer Zeile, „Ohne Kostenstelle“ zuerst, wie in KostenstelleWahl; eine
 * archivierte ist gesperrt und sagt, was stattdessen geht
 */
export const kostenstellenEintraege = (kostenstellen: readonly KostenstellenWahlwert[], value: string): SelectOption[] => [
  { value: "", label: "Ohne Kostenstelle" },
  ...kost1Auswahl(kostenstellen, value).map((k) => ({
    value: k.id,
    label: `${k.code} ${k.name}`,
    ...(k.archivedAt ? { disabledReason: "Archiviert. Wähle eine andere oder aktiviere sie unter Einstellungen › Eigene Konten › Kostenstellen wieder." } : {}),
  })),
];
