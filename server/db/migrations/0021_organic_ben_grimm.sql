ALTER TYPE "public"."report_reason" ADD VALUE 'repeat_school_email';--> statement-breakpoint
CREATE TABLE "school_email_domains" (
	"domain" text PRIMARY KEY NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "school_email_domains" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "school_email_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" text NOT NULL,
	"user_id" text,
	"report_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "school_email_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "school_email_exempt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "school_email" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "school_email_key" text;--> statement-breakpoint
ALTER TABLE "school_email_domains" ADD CONSTRAINT "school_email_domains_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_email_claims" ADD CONSTRAINT "school_email_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_email_claims" ADD CONSTRAINT "school_email_claims_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "school_email_domains_school" ON "school_email_domains" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "school_email_claims_key_hash" ON "school_email_claims" USING btree ("key_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "users_school_email_key_unique" ON "users" USING btree ("school_email_key") WHERE "users"."school_email_key" is not null;