CREATE TABLE "mini_apps" (
	"id" text PRIMARY KEY NOT NULL,
	"board_id" text NOT NULL,
	"name" text NOT NULL,
	"definition" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mini_apps" ADD CONSTRAINT "mini_apps_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mini_apps_board_idx" ON "mini_apps" USING btree ("board_id");--> statement-breakpoint
CREATE TRIGGER mini_apps_touch BEFORE UPDATE ON "mini_apps" FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
