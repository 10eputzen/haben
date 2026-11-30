const messages: Record<string, string> = {
  INVALID_PASSWORD: "Das Passwort stimmt nicht.",
  INVALID_CODE: "Der Code stimmt nicht oder ist abgelaufen.",
  INVALID_TWO_FACTOR_COOKIE: "Die Anmeldung ist abgelaufen. Melde dich erneut mit Passwort oder Passkey an.",
  INVALID_BACKUP_CODE: "Der Wiederherstellungscode stimmt nicht oder wurde bereits verwendet.",
  TOTP_REUSED: "Dieser Code wurde bereits verwendet. Warte auf den nächsten Code deiner App.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Zu viele Versuche. Beginne die Anmeldung erneut.",
  ACCOUNT_TEMPORARILY_LOCKED: "Zu viele Versuche. Warte 15 Minuten und melde dich erneut an.",
};

export function checkTwoFactorError(error: { code?: string; status?: number } | null) {
  if (error)
    throw new Error(
      messages[error.code ?? ""] ?? (error.status === 429 ? "Zu viele Versuche. Bitte warte etwas." : "Die Aktion ist fehlgeschlagen. Bitte erneut anmelden."),
    );
}
