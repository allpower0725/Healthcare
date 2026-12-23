CREATE TABLE "heal_care"."system_reset_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text NOT NULL,
	"file_name" text NOT NULL,
	"file_sha256" text NOT NULL,
	"data_sha256" text NOT NULL,
	"counts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_reset_events_action_check" CHECK ("heal_care"."system_reset_events"."action" in ('exported', 'cleared'))
);
--> statement-breakpoint
ALTER TABLE "heal_care"."system_reset_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "heal_care"."system_reset_events" ADD CONSTRAINT "system_reset_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "heal_care"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "system_reset_events_created_idx" ON "heal_care"."system_reset_events" USING btree ("created_at" DESC NULLS LAST);
--> statement-breakpoint
REVOKE ALL ON TABLE "heal_care"."system_reset_events" FROM PUBLIC;
