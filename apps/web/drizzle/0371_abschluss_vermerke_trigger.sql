-- #2174: Vermerke zum Jahresabschluss (E-Bilanz außerhalb übermittelt, hinterlegt) wie residual_terms: zurücknehmbar, jede
-- Änderung ins Protokoll, gegen TRUNCATE gesperrt.
CREATE TRIGGER abschluss_vermerke_audit AFTER INSERT OR UPDATE OR DELETE ON abschluss_vermerke
  FOR EACH ROW EXECUTE FUNCTION haben_audit();
--> statement-breakpoint
CREATE TRIGGER abschluss_vermerke_no_truncate BEFORE TRUNCATE ON abschluss_vermerke
  FOR EACH STATEMENT EXECUTE FUNCTION haben_reject_truncate();
