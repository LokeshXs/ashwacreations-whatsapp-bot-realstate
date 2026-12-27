CREATE TYPE "public"."home_type" AS ENUM('flat', 'house', 'villa');--> statement-breakpoint
CREATE TYPE "public"."offer" AS ENUM('sale', 'rent');--> statement-breakpoint
CREATE TABLE "listings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "listings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"agency_id" integer NOT NULL,
	"code" text NOT NULL,
	"offer" "offer" NOT NULL,
	"home_type" "home_type" NOT NULL,
	"city" text NOT NULL,
	"area" text NOT NULL,
	"bedrooms" real NOT NULL,
	"price" bigint NOT NULL,
	"size_sq_ft" integer,
	"floor" text,
	"furnishing" text,
	"parking" text,
	"deposit" bigint,
	"available_from" text,
	"notes" text,
	"photo_links" text[] NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	CONSTRAINT "listings_agency_id_code_unique" UNIQUE("agency_id","code")
);
--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE no action ON UPDATE no action;