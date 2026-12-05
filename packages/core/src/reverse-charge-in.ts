import { REVERSE_CHARGE_IN, type ReverseChargeIn } from "./posting.ts";

/**
 * Ist der Wert am Beleg ein Fall des § 13b als Leistungsempfänger (eu, drittland, bau), nicht der innergemeinschaftliche
 * Erwerb? Eine Stelle für alle, die die Fälle aus REVERSE_CHARGE_IN unterscheiden (#1934).
 */
export const istReverseChargeIn = (wert: string | null | undefined): wert is ReverseChargeIn => wert != null && Object.hasOwn(REVERSE_CHARGE_IN, wert);
