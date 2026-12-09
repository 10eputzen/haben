ALTER TABLE "invoice_lines" ADD COLUMN "kost1_id" uuid;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "kost2_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "default_kost1_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "default_kost2_id" uuid;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_kost1_id_cost_centers_id_fk" FOREIGN KEY ("kost1_id") REFERENCES "public"."cost_centers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_kost2_id_cost_centers_id_fk" FOREIGN KEY ("kost2_id") REFERENCES "public"."cost_centers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_default_kost1_id_cost_centers_id_fk" FOREIGN KEY ("default_kost1_id") REFERENCES "public"."cost_centers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_default_kost2_id_cost_centers_id_fk" FOREIGN KEY ("default_kost2_id") REFERENCES "public"."cost_centers"("id") ON DELETE no action ON UPDATE no action;