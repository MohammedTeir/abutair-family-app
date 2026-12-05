CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text NOT NULL,
	`uploader_id` text,
	`bytes` integer NOT NULL,
	`encrypted` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `media_ref` ON `media` (`ref_id`);--> statement-breakpoint
ALTER TABLE `messages` ADD `media_id` text;--> statement-breakpoint
ALTER TABLE `persons` ADD `photo_id` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `announcement_id` text;