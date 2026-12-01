/*
 * Werte des nächsten Jahres, die Haben im Dezember noch fehlen (`upcomingMissingYears` in packages/core/src/jahressperre.ts).
 * Ohne sie rechnet Haben ab dem 1. Januar keine Lohnabrechnung, und der Jahreswechsel-Test in der CI schlägt fehl. Der
 * Befund kommt unabhängig davon, ob die Quelle schon veröffentlicht hat; ist sie erschienen, melden lohnsteuer.ts und
 * sozialversicherung.ts das zusätzlich (`pap-<Jahr>`, `sv-<Jahr>`). Fragt keine Quelle ab.
 */
import { upcomingMissingYears } from "../../packages/core/src/jahressperre.ts";
import { befund, type Ergebnis, SKILL_JAHRESWERTE, zusammen } from "./abruf.ts";

export interface YearStartState {
  today: Date;
  /** Jahre mit PAP, `LOHNSTEUER_JAHRE` (packages/core/src/lohnsteuer/index.ts) */
  papYears: readonly number[];
  /** Jahre mit Sozialversicherungswerten, `SOZIALVERSICHERUNG_JAHRE` (packages/core/src/sozialversicherung/index.ts) */
  svYears: readonly number[];
}

export function checkYearStart(state: YearStartState): Ergebnis {
  return zusammen([
    ...upcomingMissingYears(state.today, state.papYears).map((year) =>
      befund({
        schluessel: `pap-${year}-fehlt`,
        titel: `Lohnsteuer-PAP ${year} fehlt in Haben`,
        text: [
          `Haben hat noch keinen PAP ${year} (\`PAP_JAHRE\` in \`packages/core/src/lohnsteuer/index.ts\`). Ab dem 1. Januar ${year} rechnet Haben ohne ihn keine Lohnsteuer, und der Jahreswechsel-Test in \`packages/core/src/lohnsteuer/lohnsteuer.test.ts\` schlägt in der CI fehl.`,
          "",
          `Ist der PAP beim BMF-Steuerrechner schon erschienen, steht dazu ein eigenes Issue \`[jahreswerte:pap-${year}]\`. Sonst bleibt dieses offen, bis er erscheint; ein Entwurf des BMF reicht nicht. Schritte in [Skill jahreswerte, „Lohnsteuer: PAP“](${SKILL_JAHRESWERTE}#lohnsteuer-pap).`,
        ].join("\n"),
      }),
    ),
    ...upcomingMissingYears(state.today, state.svYears).map((year) =>
      befund({
        schluessel: `sv-${year}-fehlt`,
        titel: `Sozialversicherungswerte ${year} fehlen in Haben`,
        text: [
          `Haben hat noch keine Werte ${year} (\`SV_JAHRE\` in \`packages/core/src/sozialversicherung/index.ts\`). Ab dem 1. Januar ${year} rechnet Haben ohne sie keine Sozialversicherung, und der Jahreswechsel-Test in \`packages/core/src/sozialversicherung/sozialversicherung.test.ts\` schlägt in der CI fehl.`,
          "",
          `Ist die Sozialversicherungsrechengrößen-Verordnung schon auf gesetze-im-internet.de, steht dazu ein eigenes Issue \`[jahreswerte:sv-${year}]\`. Der Faktor F kommt oft erst im Dezember (2026: BAnz AT 18.12.2025 B5). Schritte in [Skill jahreswerte, „Sozialversicherung“](${SKILL_JAHRESWERTE}#sozialversicherung).`,
        ].join("\n"),
      }),
    ),
  ]);
}
