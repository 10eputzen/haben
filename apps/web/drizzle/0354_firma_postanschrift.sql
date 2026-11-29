ALTER TABLE "company" ADD COLUMN "postanschrift_adresszusatz" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "postanschrift_strasse" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "postanschrift_plz" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "postanschrift_ort" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_postanschrift_ganz" CHECK (("company"."postanschrift_strasse" = '') = ("company"."postanschrift_plz" = '') and ("company"."postanschrift_plz" = '') = ("company"."postanschrift_ort" = ''));