CREATE TABLE "profile_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"social_account_id" uuid,
	"created_by" text,
	"platform" "platform" DEFAULT 'instagram' NOT NULL,
	"handle" text,
	"score" integer NOT NULL,
	"total" integer DEFAULT 100 NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "swipe_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" text,
	"platform" "platform" DEFAULT 'instagram' NOT NULL,
	"account" text NOT NULL,
	"followers" integer,
	"median_views" bigint,
	"views" bigint NOT NULL,
	"hook" text NOT NULL,
	"url" text,
	"notes" text,
	"formula_id" integer,
	"formula" text,
	"outlier" double precision,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auto_reply_rules" ADD COLUMN "delivery" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "auto_reply_rules" ADD COLUMN "follow_ups" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "format" text DEFAULT 'post' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "craft" jsonb;--> statement-breakpoint
ALTER TABLE "profile_audits" ADD CONSTRAINT "profile_audits_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_audits" ADD CONSTRAINT "profile_audits_social_account_id_social_accounts_id_fk" FOREIGN KEY ("social_account_id") REFERENCES "public"."social_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_audits" ADD CONSTRAINT "profile_audits_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swipe_items" ADD CONSTRAINT "swipe_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swipe_items" ADD CONSTRAINT "swipe_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profile_audits_workspace_idx" ON "profile_audits" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "swipe_items_workspace_idx" ON "swipe_items" USING btree ("workspace_id","captured_at");