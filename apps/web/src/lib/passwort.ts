/** Mindestlänge eines lokalen Passworts: für better-auth (server/auth.ts), die Konto-Werkzeuge und die Formulare */
export const PASSWORT_MIN = 12;

/** „Nur mit Passkey anmelden“ (#2280) geht erst ab so vielen Passkeys, damit ein verlorenes Gerät nicht aussperrt */
export const PASSKEYS_NUR_PASSKEY = 2;

/** Grund, wenn die Sitzung nicht per Passkey eröffnet ist: in der Karte Passkeys und als Meldung des Servers */
export const NUR_PASSKEY_ERST_ANMELDEN =
  "Du bist mit Passwort angemeldet. Melde dich einmal mit einem Passkey an, dann kannst du die Anmeldung mit Passwort abschalten.";
