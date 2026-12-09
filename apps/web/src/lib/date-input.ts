/**
 * Logik des Datumsfelds (`DateInput`) ohne React: Werte sind ISO-Daten (`JJJJ-MM-TT`) wie bei `<input type="date">`, das
 * Feld zeigt sie deutsch (`TT.MM.JJJJ`). Gerechnet wird in UTC, damit keine Zeitzone einen Tag verschiebt.
 */

/** Höchstes Jahr wie bei `<input type="date">` in Chromium; die Formulare prüfen engere Grenzen selbst */
const MAX_YEAR = 275760;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** ISO-Datum aus Jahr, Monat (1–12) und Tag; Jahre unter 1000 vierstellig mit Nullen wie im Browser */
export function isoDate(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Jahr, Monat (1–12) und Tag eines gültigen ISO-Datums, sonst null */
export function parseIso(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4,6})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return isCalendarDate(year, month, day) ? { year, month, day } : null;
}

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1 || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

/** Tage im Monat (1–12) */
export function daysInMonth(year: number, month: number): number {
  const date = new Date(Date.UTC(2000, month, 0));
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

/** Wie das Feld einen Wert zeigt: „03.11.2026“; leer oder ungültig bleibt der Text, wie er ist */
export function formatDateInput(value: string): string {
  const date = parseIso(value);
  return date ? `${pad(date.day)}.${pad(date.month)}.${pad(date.year, 4)}` : value;
}

/**
 * Liest, was getippt ist: „3.11.2026“, „03.11.2026“, auch mit Komma, Schrägstrich, Strich oder Leerzeichen statt Punkt
 * (Zifferntastatur am Handy), „03112026“ ohne Trenner und ISO („2026-11-03“, wie Playwright `fill` und Einfügen aus
 * anderen Programmen). Leer gibt "", alles, was kein Kalendertag mit vierstelligem Jahr ist, null.
 */
export function parseDateInput(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  if (parseIso(trimmed)) return trimmed;
  const match = /^(\d{1,2})[.,/\- ](\d{1,2})[.,/\- ](\d{4,6})$/.exec(trimmed) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return isCalendarDate(year, month, day) ? isoDate(year, month, day) : null;
}

/** Liegt der Tag außerhalb von `min` und `max`? ISO-Daten vergleichen sich als Text, solange das Jahr vierstellig ist */
export function outsideBounds(value: string, min?: string, max?: string): boolean {
  return Boolean((min && value < min) || (max && value > max));
}

/** Verschiebt ein ISO-Datum um Tage */
export function addDays(value: string, days: number): string {
  const date = parseIso(value);
  if (!date) return value;
  const next = new Date(0);
  next.setUTCFullYear(date.year, date.month - 1, date.day + days);
  return isoDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** Verschiebt um Monate; der Tag bleibt, am Monatsende höchstens der letzte (31.01. + 1 Monat = 28./29.02.) */
export function addMonths(value: string, months: number): string {
  const date = parseIso(value);
  if (!date) return value;
  const index = date.year * 12 + date.month - 1 + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return isoDate(year, month, Math.min(date.day, daysInMonth(year, month)));
}

/** Wochentag mit Montag = 0 bis Sonntag = 6 */
export function weekday(value: string): number {
  const date = parseIso(value);
  if (!date) return 0;
  const d = new Date(0);
  d.setUTCFullYear(date.year, date.month - 1, date.day);
  return (d.getUTCDay() + 6) % 7;
}

/**
 * Die Wochen eines Monats für das Raster, Montag zuerst: je Woche sieben Tage als ISO-Datum, `null` für Tage aus dem
 * Monat davor oder danach (die Zellen bleiben leer).
 */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = isoDate(year, month, 1);
  const cells: (string | null)[] = Array.from({ length: weekday(first) }, () => null);
  for (let day = 1; day <= daysInMonth(year, month); day++) cells.push(isoDate(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/**
 * Der Tag, auf dem der Kalender beim Öffnen steht: der gewählte, sonst heute, beides in die Grenzen gerückt
 * (ein Kalender, der auf einem gesperrten Tag öffnet, böte nichts zum Wählen).
 */
export function initialDay(value: string, today: string, min?: string, max?: string): string {
  const start = parseIso(value) ? value : today;
  if (min && parseIso(min) && start < min) return min;
  if (max && parseIso(max) && start > max) return max;
  return start;
}

/**
 * Wohin eine Taste im Kalender führt (APG „Date Picker Dialog“): Pfeile um einen Tag bzw. eine Woche, Pos1 und Ende an
 * Anfang und Ende der Woche, Bild auf/ab um einen Monat, mit Umschalt um ein Jahr. Grenzen halten den Tag fest, statt
 * auf einen gesperrten zu springen. Andere Tasten: null.
 */
export function keyStep(day: string, key: string, shift: boolean, min?: string, max?: string): string | null {
  let next: string;
  if (key === "ArrowLeft") next = addDays(day, -1);
  else if (key === "ArrowRight") next = addDays(day, 1);
  else if (key === "ArrowUp") next = addDays(day, -7);
  else if (key === "ArrowDown") next = addDays(day, 7);
  else if (key === "Home") next = addDays(day, -weekday(day));
  else if (key === "End") next = addDays(day, 6 - weekday(day));
  else if (key === "PageUp") next = addMonths(day, shift ? -12 : -1);
  else if (key === "PageDown") next = addMonths(day, shift ? 12 : 1);
  else return null;
  if (min && next < min) return min;
  if (max && next > max) return max;
  return next;
}
