CREATE TABLE `app_texts` (
	`key` text PRIMARY KEY NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `household_status` (
	`household_id` text PRIMARY KEY NOT NULL,
	`governorate` text NOT NULL,
	`area` text,
	`status` text NOT NULL,
	`needs` text DEFAULT '[]' NOT NULL,
	`note` text,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hs_gov` ON `household_status` (`governorate`);--> statement-breakpoint
ALTER TABLE `persons` ADD `education_level` text;--> statement-breakpoint
ALTER TABLE `persons` ADD `major` text;--> statement-breakpoint
ALTER TABLE `persons` ADD `quran_hafiz` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `persons` ADD `tawjihi_year` integer;--> statement-breakpoint
ALTER TABLE `persons` ADD `tawjihi_avg_x10` integer;