-- Gesamt laut Beleg (#1975) in Belegwährung, nur zum Abgleich mit dem Brutto der Positionen. Ohne Standardwert und ohne
-- Nachberechnung: Festgeschriebene Zeilen bleiben leer, wie es haben_integrity_problems an älteren Siegeln erwartet. Siegel,
-- Sperre und Audit nehmen die Spalte ohne eigene Änderung mit (haben_seal_columns liest den Katalog).
ALTER TABLE "documents" ADD COLUMN "stated_gross" bigint;
