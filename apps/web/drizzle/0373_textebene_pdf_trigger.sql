-- Text der Dateien für die Suche (#2160): Anlegen, Füllen und Löschen stehen mit Akteur im Audit-Log, wie bei jeder Tabelle.
-- Der Text ist abgeleitet und gehört in kein Siegel. TRUNCATE gesperrt wie bei jeder Tabelle, deren Löschen das Audit-Log
-- aufzeichnet.
CREATE TRIGGER file_texts_audit AFTER INSERT OR UPDATE OR DELETE ON file_texts
  FOR EACH ROW EXECUTE FUNCTION haben_audit();
--> statement-breakpoint
CREATE TRIGGER file_texts_no_truncate BEFORE TRUNCATE ON file_texts
  FOR EACH STATEMENT EXECUTE FUNCTION haben_reject_truncate();
