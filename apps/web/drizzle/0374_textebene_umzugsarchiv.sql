ALTER TABLE "file_texts" DROP CONSTRAINT "file_texts_eine_quelle";--> statement-breakpoint
ALTER TABLE "file_texts" ADD COLUMN "lexoffice_voucher_file_id" uuid;--> statement-breakpoint
ALTER TABLE "file_texts" ADD COLUMN "legacy_order_file_id" uuid;--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_lexoffice_voucher_file_id_lexoffice_voucher_files_id_fk" FOREIGN KEY ("lexoffice_voucher_file_id") REFERENCES "public"."lexoffice_voucher_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_legacy_order_file_id_legacy_order_files_id_fk" FOREIGN KEY ("legacy_order_file_id") REFERENCES "public"."legacy_order_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_lexoffice_voucher_file_id_unique" UNIQUE("lexoffice_voucher_file_id");--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_legacy_order_file_id_unique" UNIQUE("legacy_order_file_id");--> statement-breakpoint
ALTER TABLE "file_texts" ADD CONSTRAINT "file_texts_eine_quelle" CHECK (num_nonnulls("file_texts"."document_id", "file_texts"."lexoffice_voucher_file_id", "file_texts"."legacy_order_file_id") = 1);