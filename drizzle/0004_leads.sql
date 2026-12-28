CREATE TABLE "client_listings" (
	"client_id" integer NOT NULL,
	"listing_id" integer NOT NULL,
	CONSTRAINT "client_listings_client_id_listing_id_pk" PRIMARY KEY("client_id","listing_id")
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "name_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "need" jsonb;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "lead_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "client_listings" ADD CONSTRAINT "client_listings_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_listings" ADD CONSTRAINT "client_listings_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;