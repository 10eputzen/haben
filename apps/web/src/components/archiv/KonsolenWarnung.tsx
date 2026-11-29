import { Icon } from "../Icon.tsx";

export const KONSOLEN_WARNUNG =
  "Füge in die Konsole nur dieses Skript aus deiner eigenen Haben-Instanz ein, nie Code, den dir jemand schickt. Kein Support fragt dich danach.";

/**
 * Warnung an jedem Kasten, dessen Skript in der Browser-Konsole eines Anbieters läuft (#2107): Die Anleitung lässt die Sperre
 * des Browsers gegen eingefügten Code („allow pasting“) wegklicken, die gegen Betrug per Self-XSS schützt.
 */
export function KonsolenWarnung() {
  return (
    <div className="banner banner-warn" role="note">
      <Icon name="alert" />
      <span>{KONSOLEN_WARNUNG}</span>
    </div>
  );
}
