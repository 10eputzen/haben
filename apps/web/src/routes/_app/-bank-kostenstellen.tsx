import { KostenstelleWahl, type KostenstellenWahlwert } from "../../components/KostenstelleWahl.tsx";

export type BankKostenwahl = { kost1Id?: string | null; kost2Id?: string | null };

export function aktiveKontovorgabe(
  kostenstellen: readonly KostenstellenWahlwert[],
  konto?: { defaultKost1Id: string | null; defaultKost2Id: string | null },
): BankKostenwahl {
  const aktiv = (id?: string | null) => (kostenstellen.some((k) => k.id === id && !k.archivedAt) ? id : null);
  return { kost1Id: aktiv(konto?.defaultKost1Id), kost2Id: aktiv(konto?.defaultKost2Id) };
}

export function BankKostenstellenWahl({
  kostenstellen,
  wert,
  vorgabe,
  onChange,
  label = "",
}: {
  kostenstellen: readonly KostenstellenWahlwert[];
  wert: BankKostenwahl;
  vorgabe?: BankKostenwahl;
  onChange: (wahl: BankKostenwahl) => void;
  label?: string;
}) {
  const kost1 = wert.kost1Id === undefined ? vorgabe?.kost1Id : wert.kost1Id;
  const kost2 = wert.kost2Id === undefined ? vorgabe?.kost2Id : wert.kost2Id;
  if (!kostenstellen.some((k) => !k.archivedAt || k.id === kost1 || k.id === kost2)) return null;
  return (
    <div className="form-row cols-2" style={{ gridColumn: "1 / -1" }}>
      <KostenstelleWahl
        kostenstellen={kostenstellen}
        dimension="kost1"
        label={`KOST1${label}`}
        value={kost1 ?? ""}
        onChange={(id) => onChange({ ...wert, kost1Id: id || null })}
      />
      <KostenstelleWahl
        kostenstellen={kostenstellen}
        dimension="kost2"
        label={`KOST2${label}`}
        value={kost2 ?? ""}
        onChange={(id) => onChange({ ...wert, kost2Id: id || null })}
      />
    </div>
  );
}
