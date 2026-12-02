import { plzProblem, vatTerritoriesFor, vatTerritory, type VatTerritory } from "@haben/core";
import { useId, useState } from "react";
import type { Contact, ContactInput } from "../server/modules/stammdaten/index.ts";
import { Field } from "./Field.tsx";
import { LandCombobox } from "./LandCombobox.tsx";
import { VatTerritoryField } from "./VatTerritoryField.tsx";
import { VatTerritoryHint } from "./VatTerritoryHint.tsx";

export function useContactAddress(initial: ContactInput, contact: Contact | null) {
  const [plz, setPlz] = useState(initial.plz);
  const [land, setLand] = useState(initial.land);
  const [gebiet, setGebiet] = useState<VatTerritory | null>(initial.vatTerritory ?? null);
  const [bestaetigt, setBestaetigt] = useState(Boolean(contact?.vatTerritory));
  const adresseGeaendert = () => setBestaetigt(false);
  return {
    plz,
    land,
    gebiet,
    bestaetigt,
    setBestaetigt,
    adresseGeaendert,
    plzProblem: contact?.plz === plz.trim() && contact.land === land ? null : plzProblem(land, plz),
    bestaetigungsProblem: gebiet && !bestaetigt ? "Bestätige die Zuordnung zum Sondergebiet oder entferne die Angabe." : null,
    waehleGebiet(value: VatTerritory | null) {
      setGebiet(value);
      adresseGeaendert();
    },
    waehleLand(value: string) {
      if (value === land) return;
      setLand(value);
      if (gebiet && !vatTerritoriesFor(value).includes(gebiet)) setGebiet(null);
      adresseGeaendert();
    },
    aenderePlz(value: string) {
      setPlz(value);
      adresseGeaendert();
    },
  };
}

/**
 * Anschrift mit PLZ-Hinweis und manueller Gebietsangabe, auch im Dialog für einen neuen Kontakt.
 * `autoComplete="off"`: Der Browser füllte sonst die eigene Anschrift ein (#2108).
 */
export function ContactAddressFields({
  initial,
  address,
  plzFehler,
  bestaetigungsFehler,
}: {
  initial: { adresszusatz?: string; strasse: string; ort: string };
  address: ReturnType<typeof useContactAddress>;
  plzFehler: string | undefined;
  bestaetigungsFehler: string | undefined;
}) {
  const hintId = useId();
  const { land, plz, gebiet, bestaetigt, adresseGeaendert, waehleLand, aenderePlz, waehleGebiet, setBestaetigt } = address;
  const confirmed = bestaetigt ? gebiet : null;
  const describedBy = vatTerritory(land, plz, confirmed) ? hintId : undefined;
  return (
    <section className="form-section" aria-labelledby="contact-address">
      <h2 id="contact-address">Anschrift</h2>
      <Field label="Adresszusatz" hint="Abteilung, c/o, Gebäude">
        {(control) => (
          <input {...control} name="adresszusatz" defaultValue={initial.adresszusatz ?? ""} maxLength={100} autoComplete="off" onChange={adresseGeaendert} />
        )}
      </Field>
      <Field label="Straße und Hausnummer">
        {(control) => <input {...control} name="strasse" defaultValue={initial.strasse} autoComplete="off" onChange={adresseGeaendert} />}
      </Field>
      <div className="form-row cols-address">
        <Field label="PLZ" describedBy={describedBy} error={plzFehler}>
          {(control) => (
            <input
              {...control}
              name="plz"
              value={plz}
              onChange={(event) => aenderePlz(event.target.value)}
              autoComplete="off"
              // Ziffernblock nur für deutsche PLZ; britische und niederländische haben Buchstaben
              inputMode={land === "DE" ? "numeric" : "text"}
            />
          )}
        </Field>
        <Field label="Ort">{(control) => <input {...control} name="ort" defaultValue={initial.ort} autoComplete="off" onChange={adresseGeaendert} />}</Field>
        <Field label="Land" describedBy={describedBy}>
          {(control) => <LandCombobox {...control} name="land" value={land} onChoose={waehleLand} />}
        </Field>
      </div>
      <VatTerritoryHint id={hintId} country={land} postalCode={plz} confirmed={confirmed} />
      <VatTerritoryField country={land} value={gebiet} onChange={waehleGebiet} />
      {gebiet && (
        <Field label="Sondergebiet bestätigen" error={bestaetigungsFehler}>
          {(control) => (
            <select
              {...control}
              name="vatTerritoryConfirmed"
              value={bestaetigt ? "ja" : ""}
              onChange={(event) => setBestaetigt(event.target.value === "ja")}
              aria-required="true"
            >
              <option value="">Noch nicht bestätigt</option>
              <option value="ja">Die Anschrift liegt im gewählten Sondergebiet</option>
            </select>
          )}
        </Field>
      )}
    </section>
  );
}
