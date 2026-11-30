CREATE TABLE "abschluss_vermerke" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"year" smallint NOT NULL,
	"art" text NOT NULL,
	"datum" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "abschluss_vermerke_art" CHECK ("abschluss_vermerke"."art" in ('ebilanz', 'hinterlegung'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "abschluss_vermerke_jahr_art" ON "abschluss_vermerke" USING btree ("year","art");