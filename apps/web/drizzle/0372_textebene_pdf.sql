CREATE TABLE "file_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid,
	"source" text NOT NULL,
	"text" text,
	"truncated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_texts_document_id_unique" UNIQUE("document_id"),
	CONSTRAINT "file_texts_eine_quelle" CHECK (num_nonnulls("file_texts"."document_id") = 1),
	CONSTRAINT "file_texts_source" CHECK ("file_texts"."source" <> '')
);
--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "file_texts_text_tsv_idx" ON "file_texts" USING gin (to_tsvector('simple', regexp_replace(haben_unaccent("text"), '[[:punct:]]+', ' ', 'g')));