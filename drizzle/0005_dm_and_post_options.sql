CREATE TABLE "direct_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"social_account_id" uuid NOT NULL,
	"platform" "platform" NOT NULL,
	"contact_external_id" text NOT NULL,
	"contact_handle" text,
	"direction" text NOT NULL,
	"kind" text DEFAULT 'message' NOT NULL,
	"status" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"external_id" text,
	"comment_external_id" text,
	"rule_id" uuid,
	"due_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"error" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_variants" ADD COLUMN "options" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_social_account_id_social_accounts_id_fk" FOREIGN KEY ("social_account_id") REFERENCES "public"."social_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_rule_id_auto_reply_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."auto_reply_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "direct_messages_external_unique" ON "direct_messages" USING btree ("social_account_id","external_id");--> statement-breakpoint
CREATE INDEX "direct_messages_thread_idx" ON "direct_messages" USING btree ("social_account_id","contact_external_id","occurred_at");--> statement-breakpoint
CREATE INDEX "direct_messages_due_idx" ON "direct_messages" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "direct_messages_workspace_idx" ON "direct_messages" USING btree ("workspace_id","occurred_at");