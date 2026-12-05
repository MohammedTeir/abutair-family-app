CREATE TABLE `login_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `login_codes_user` ON `login_codes` (`user_id`);--> statement-breakpoint
DROP INDEX `users_phone`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_phone_active` ON `users` (`phone`) WHERE status = 'active' AND deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX `users_phone` ON `users` (`phone`);--> statement-breakpoint
ALTER TABLE `join_requests` ADD `kba_score` integer;--> statement-breakpoint
ALTER TABLE `join_requests` ADD `kba_total` integer;