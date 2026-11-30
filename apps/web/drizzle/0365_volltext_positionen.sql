CREATE INDEX "document_splits_description_trgm_idx" ON "document_splits" USING gin (haben_unaccent("description") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "documents_note_trgm_idx" ON "documents" USING gin (haben_unaccent("note") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "invoice_lines_text_trgm_idx" ON "invoice_lines" USING gin (haben_unaccent("description" || ' ' || "detail" || ' ' || "item_number") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "invoices_texte_trgm_idx" ON "invoices" USING gin (haben_unaccent("intro" || ' ' || "note" || ' ' || "despatch_advice_reference") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "quote_lines_quote" ON "quote_lines" USING btree ("quote_id");--> statement-breakpoint
CREATE INDEX "quote_lines_text_trgm_idx" ON "quote_lines" USING gin (haben_unaccent("description" || ' ' || "detail" || ' ' || "item_number") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "quotes_texte_trgm_idx" ON "quotes" USING gin (haben_unaccent("intro" || ' ' || "note") gin_trgm_ops);