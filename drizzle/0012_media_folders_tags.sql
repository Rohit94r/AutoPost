ALTER TABLE "media_assets" ADD COLUMN "folder" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;