import { landName, plzProblem } from "@haben/core";
import { useId } from "react";
import type { DraftInput } from "../server/modules/rechnungen/index.ts";
import { Field } from "./Field.tsx";
import { LandCombobox } from "./LandCombobox.tsx";
import { Optionsfelder } from "./Optionsfelder.tsx";

/**
 * Lieferanschrift am Beleg (#913): „Wie Rechnungsanschrift“ oder eine abweichende nur für diesen Beleg, in Rechnung und
 * Angebot. Im PDF steht sie im Kopfblock, in der E-Rechnung als BT-70 und BG-15. Die Umsatzsteuer richtet sich weiter nach
 * dem Kunden; liegt die Lieferanschrift in einem anderen Land, sagt das nur ein Hinweis.
 */
export interface DeliveryValues {
  abweichend: boolean;
  name: string;
  adresszusatz: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string;
}

type DeliveryAddress = NonNullable<DraftInput["deliveryAddress"]>;

export function deliveryValues(address: DeliveryAddress | null | undefined): DeliveryValues {
  return {
    abweichend: Boolean(address),
    name: address?.name ?? "",
    adresszusatz: address?.adresszusatz ?? "",
    strasse: address?.strasse ?? "",
    plz: address?.plz ?? "",
    ort: address?.ort ?? "",
    land: address?.land ?? "DE",
  };
}

/** Was der Entwurf speichert; „Wie Rechnungsanschrift“ ist null, die eingegebenen Felder bleiben im Editor stehen */
export function deliveryAddressInput(value: DeliveryValues): DeliveryAddress | null {
  if (!value.abweichend) return null;
  const { abweichend: _abweichend, ...address } = value;
  return address;
}

/** Fehler vor dem Speichern; Ort und PLZ verlangt die XRechnung (BR-DE-10, BR-DE-11) */
export function deliveryErrors(value: DeliveryValues) {
  const fehlt = (text: string, satz: string) => (value.abweichend && !text.trim() ? satz : null);
  return {
    deliveryName: fehlt(value.name, "Trag ein, an wen geliefert wird."),
    deliveryStrasse: fehlt(value.strasse, "Trag Straße und Hausnummer der Lieferanschrift ein."),
    deliveryPlz: fehlt(value.plz, "Trag die PLZ der Lieferanschrift ein.") ?? (value.abweichend ? plzProblem(value.land, value.plz) : null),
    deliveryOrt: fehlt(value.ort, "Trag den Ort der Lieferanschrift ein."),
  };
}

const ARTEN = [
  { value: "kunde", label: "Wie Rechnungsanschrift" },
  { value: "abweichend", label: "Abweichend" },
] as const;

export function DeliveryAddressFields({
  value,
  onChange,
  customerLand,
  error,
  disabled = false,
}: {
  value: DeliveryValues;
  onChange: (value: DeliveryValues) => void;
  /** Land des Kunden; weicht das der Lieferanschrift ab, erscheint der Hinweis zur Umsatzsteuer */
  customerLand: string | undefined;
  error: (key: keyof ReturnType<typeof deliveryErrors>) => string | undefined;
  disabled?: boolean;
}) {
  const hintId = useId();
  const set = (patch: Partial<DeliveryValues>) => onChange({ ...value, ...patch });
  const text = (key: "name" | "adresszusatz" | "strasse" | "plz" | "ort") => ({
    value: value[key],
    onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }),
    autoComplete: "off",
  });
  const anderesLand = value.abweichend && customerLand !== undefined && value.land !== customerLand;
  return (
    <fieldset className="fieldset-plain form-grid" disabled={disabled} style={{ gridColumn: "1 / -1" }}>
      <div style={{ gridColumn: "1 / -1" }}>
        <Optionsfelder
          label="Lieferanschrift"
          options={ARTEN}
          value={value.abweichend ? "abweichend" : "kunde"}
          onChange={(art) => set({ abweichend: art === "abweichend" })}
        />
      </div>
      {value.abweichend && (
        <>
          <Field
            label="Empfänger"
            hint="Firma oder Name am Lieferort, etwa „Musterbau GmbH, Lager Süd“"
            error={error("deliveryName")}
            style={{ gridColumn: "1 / -1" }}
          >
            {(control) => <input {...control} {...text("name")} maxLength={200} />}
          </Field>
          <Field label="Adresszusatz (optional)" hint="Abteilung, c/o, Tor, Gebäude" style={{ gridColumn: "1 / -1" }}>
            {(control) => <input {...control} {...text("adresszusatz")} maxLength={100} />}
          </Field>
          <Field label="Straße und Hausnummer" error={error("deliveryStrasse")} style={{ gridColumn: "1 / -1" }}>
            {(control) => <input {...control} {...text("strasse")} maxLength={200} />}
          </Field>
          <div className="form-row cols-address" style={{ gridColumn: "1 / -1" }}>
            <Field label="PLZ" error={error("deliveryPlz")}>
              {(control) => <input {...control} {...text("plz")} maxLength={10} inputMode={value.land === "DE" ? "numeric" : "text"} />}
            </Field>
            <Field label="Ort" error={error("deliveryOrt")}>
              {(control) => <input {...control} {...text("ort")} maxLength={100} />}
            </Field>
            <Field label="Land" describedBy={anderesLand ? hintId : undefined}>
              {(control) => <LandCombobox {...control} name="deliveryLand" value={value.land} onChoose={(land) => set({ land })} />}
            </Field>
          </div>
          {anderesLand && (
            <p id={hintId} className="field-hint" style={{ gridColumn: "1 / -1", margin: 0 }}>
              Die Lieferung geht nach {landName(value.land)}, der Kunde sitzt in {landName(customerLand)}. Die Umsatzsteuer richtet sich weiter nach dem Kunden;
              prüfe, ob die gewählte Umsatzsteuer passt.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
