-- Überschrift, Zwischensumme und ausgeblendeter Preis je Position (#2084), nur für das Blatt. Nur Spalten mit
-- Standardwert: Festgeschriebene Rechnungs- und Angebotspositionen (beide versiegelt, Angebote seit 0353) behalten '' und
-- false, ihr Blatt bleibt gleich, und die Integritätsprüfung für ältere Siegel (0310) findet an ihnen den Standardwert.
ALTER TABLE "invoice_lines" ADD COLUMN "heading" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "subtotal_after" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "hide_price" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD COLUMN "heading" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD COLUMN "subtotal_after" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD COLUMN "hide_price" boolean DEFAULT false NOT NULL;