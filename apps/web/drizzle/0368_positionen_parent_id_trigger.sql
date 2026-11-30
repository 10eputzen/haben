-- Verweis einer Position auf die Position, zu der sie gehört (#1975, docs/adr/positionen-parent-id.md). Heute gehört
-- nur ein Privatanteil zu einer Position: Die Belegansicht zeigt ihn als Unterzeile „davon privat … %“ seiner Position.
-- Gespeichert bleibt der Betrag; der Verweis ordnet ihn nur zu. Fremdschlüssel, eindeutiger Index und CHECK aus 0367
-- sichern: der Verweis zeigt auf eine vorhandene Position, höchstens ein Anteil je Position, der Anteil ist eine Entnahme
-- und zeigt nicht auf sich selbst. Was zwei Zeilen vergleicht, prüft dieser Trigger: derselbe Beleg, derselbe Satz, und
-- die Ausgangsposition gehört selbst zu keiner und ist keine Entnahme. Er prüft beide Richtungen, auch wenn sich die
-- Ausgangsposition ändert.
--
-- Nach dem Ende der Anweisung (AFTER ROW): Positionen werden in einer Anweisung zusammen geschrieben, der Anteil sieht so
-- auch eine Ausgangsposition, die in derselben Anweisung entsteht. Bestehende Zeilen und Siegel berührt die Migration
-- nicht; die neue Spalte ist an festgeschriebenen Zeilen leer, wie es haben_integrity_problems an älteren Siegeln erwartet.
CREATE FUNCTION haben_check_split_parent_id() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ausgang document_splits;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    -- Fehlt die Ausgangsposition, meldet das der Fremdschlüssel. FOR SHARE: Eine gleichzeitige Änderung ihres Satzes
    -- wartet bis zum Ende dieser Transaktion und prüft dann den Anteil (Gegenrichtung unten), oder diese Abfrage wartet
    -- auf sie und sieht den neuen Satz; die Sperre des Fremdschlüssels (KEY SHARE) hielte sie nicht auf.
    SELECT * INTO ausgang FROM document_splits WHERE id = NEW.parent_id FOR SHARE;
    IF FOUND THEN
      IF ausgang.document_id <> NEW.document_id THEN
        RAISE EXCEPTION 'Position %: Ein Privatanteil verweist nur auf eine Position desselben Belegs', NEW.id USING ERRCODE = 'check_violation';
      END IF;
      IF ausgang.parent_id IS NOT NULL OR ausgang.category IS NOT DISTINCT FROM 'privatentnahme' THEN
        RAISE EXCEPTION 'Position %: Ein Privatanteil verweist nur auf eine Position, die selbst keine Entnahme ist', NEW.id USING ERRCODE = 'check_violation';
      END IF;
      IF ausgang.tax_rate <> NEW.tax_rate THEN
        RAISE EXCEPTION 'Position %: Ein Privatanteil hat den Steuersatz seiner Position', NEW.id USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  -- Die Gegenrichtung: Ändert sich eine Ausgangsposition, muss sie zu ihrem Anteil passen bleiben
  IF EXISTS (
    SELECT 1 FROM document_splits a
     WHERE a.parent_id = NEW.id
       AND (a.document_id <> NEW.document_id OR a.tax_rate <> NEW.tax_rate
            OR NEW.parent_id IS NOT NULL OR NEW.category IS NOT DISTINCT FROM 'privatentnahme')
  ) THEN
    RAISE EXCEPTION 'Position %: Sie hat einen Privatanteil und muss Satz und Beleg mit ihm teilen und selbst keine Entnahme sein', NEW.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER document_splits_parent_id
  AFTER INSERT OR UPDATE OF parent_id, category, tax_rate, document_id ON document_splits
  FOR EACH ROW EXECUTE FUNCTION haben_check_split_parent_id();
