import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { type ReactNode, useState } from "react";
import { ElsterSubmit } from "../../../components/ElsterSubmit.tsx";
import { EinklappAbschnitt } from "../../../components/firma/EinklappAbschnitt.tsx";
import { AbgabeVermerken } from "../../../components/jahreserklaerung/AbgabeVermerken.tsx";
import { MeinElsterWerte } from "../../../components/MeinElsterWerte.tsx";
import { elsterNotice, jahresergebnisFakt } from "../../../lib/elster.ts";
import { useAction } from "../../../lib/use-action.ts";
import { getMeinElsterWerte, submitAnnualReturn } from "../../../server/functions/annual.ts";
import type { Data } from "../../../components/jahreserklaerung/typen.ts";

export type Form = "ust" | "euer" | "est";

export const FORM_LABEL = {
  ust: "Umsatzsteuererklärung",
  euer: "Anlage EÜR",
  est: "Einkommensteuererklärung",
  kst: "Körperschaftsteuererklärung",
  gewst: "Gewerbesteuererklärung",
} as const;

export function SubmitPanel({
  form,
  data,
  sperrgrund,
  sent,
  submitted,
}: {
  form: Form;
  data: Data;
  /** Was die Abgabe sperrt, mit Link zum Beheben; null, wenn nichts sperrt */
  sperrgrund: ReactNode;
  sent: boolean;
  submitted: Data["ust"]["submitted"];
}) {
  const router = useRouter();
  const submit = useServerFn(submitAnnualReturn);
  const loadWerte = useServerFn(getMeinElsterWerte);
  const { busy, notice, setNotice, run } = useAction();
  const blocked = Boolean(sperrgrund);
  const berechnet = form === "ust" ? data.ust.abschluss : form === "euer" ? data.euer.gewinn : 0;
  // Die Zahl der Tabelle: mit Vermerk der erklärte Betrag (der Dialog fehlt dann ohnehin)
  const ergebnis = jahresergebnisFakt(form, form === "ust" ? data.ust.anzeige.abschluss : form === "euer" ? data.euer.gewinn : data.est.gewinn);

  // Ohne eigene Hersteller-ID ist Mein ELSTER der Weg, der geht: er steht zuerst, Vermerk und Senden über ERiC darunter (#2114)
  const ohneSenden = !data.herstellerIdConfigured;
  const senden = !submitted && (
    <ElsterSubmit
      setup={data}
      title={`${FORM_LABEL[form]} übermitteln`}
      className="card"
      ready={!blocked}
      busy={busy}
      notice={notice}
      lockedHint={sent ? "Schon übermittelt. Eine Berichtigung geht über das ELSTER-Portal." : undefined}
      confirmTitle={`${FORM_LABEL[form]} ${data.year} verbindlich senden?`}
      confirmFacts={[
        { label: form === "euer" ? "Meldung" : "Steuerart", value: FORM_LABEL[form] },
        { label: "Zeitraum", value: String(data.year) },
        ...(ergebnis ? [ergebnis] : []),
      ]}
      confirmText={`Die ${FORM_LABEL[form]} ${data.year} geht verbindlich an das Finanzamt.`}
      footer="Erst mit „Nur prüfen“ oder einer Testübermittlung prüft ERiC die Daten gegen die Vorgaben des Jahres. Die PIN wird nicht gespeichert."
      onSubmit={(kind, pin) =>
        run(async () => {
          const result = await submit({ data: { form, year: data.year, kind, pin } });
          setNotice(elsterNotice(kind, result, "Übermittelt."));
          await router.invalidate();
        })
      }
    />
  );
  const meinElster = ohneSenden && !sent && !submitted && (
    <MeinElsterWerte load={() => loadWerte({ data: { form, year: data.year } })} label={`${FORM_LABEL[form]} ${data.year}`} sperrgrund={sperrgrund} />
  );

  return (
    <div className="stack sticky-panel">
      {!ohneSenden && senden}
      {meinElster}
      <Vermerk form={form} data={data} berechnet={berechnet} submitted={submitted} />
      {ohneSenden && senden}
    </div>
  );
}

/**
 * Abgabe außerhalb von Haben: vermerkt als Karte, sonst zugeklappt „Schon anders abgegeben?“ wie auf der Voranmeldung,
 * damit je Erklärung nur der eine Weg offen steht, der geht (#2114)
 */
function Vermerk({ form, data, berechnet, submitted }: { form: Form; data: Data; berechnet: number; submitted: Data["ust"]["submitted"] }) {
  const [offen, setOffen] = useState(false);
  // Hier statt in der Karte: Mit dem Vermerk verlässt sie den Abschnitt, entsteht neu und verlöre den Hinweis des Servers
  const [abweichung, setAbweichung] = useState<string | null>(null);
  const karte = (
    <AbgabeVermerken
      art={form}
      year={data.year}
      today={data.today}
      berechnet={berechnet}
      vermerkt={submitted}
      abweichung={abweichung}
      onAbweichung={setAbweichung}
    />
  );
  if (submitted) return karte;
  return (
    <EinklappAbschnitt
      id={`jahr-${form}-vermerk`}
      titel="Schon anders abgegeben?"
      kurz="Abgabe außerhalb von Haben vermerken"
      name={`Schon anders abgegeben: ${FORM_LABEL[form]}`}
      offen={offen}
      onOffen={setOffen}
    >
      {karte}
    </EinklappAbschnitt>
  );
}
