CREATE TABLE `guides` (
	`id` text PRIMARY KEY NOT NULL,
	`app` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`query` text NOT NULL,
	`visitor` text NOT NULL,
	`started` integer NOT NULL,
	`finished` integer,
	`receipt` text
);
