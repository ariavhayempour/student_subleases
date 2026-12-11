CREATE TYPE "public"."report_source" AS ENUM('user', 'system');--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'auto_restricted_user';--> statement-breakpoint
ALTER TYPE "public"."admin_action" ADD VALUE 'lifted_restriction';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "messaging_restricted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "messaging_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "source" "report_source" DEFAULT 'user' NOT NULL;