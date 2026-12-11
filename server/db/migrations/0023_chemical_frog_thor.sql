ALTER TABLE "school_email_domains" DROP CONSTRAINT "school_email_domains_school_id_schools_id_fk";
--> statement-breakpoint
ALTER TABLE "school_email_domains" ADD CONSTRAINT "school_email_domains_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;