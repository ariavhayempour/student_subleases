ALTER TYPE "public"."admin_action" ADD VALUE 'viewed_messages';--> statement-breakpoint
CREATE INDEX "messages_created" ON "messages" USING btree ("created_at","id");