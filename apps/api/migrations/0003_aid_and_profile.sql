CREATE TABLE `aid_campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`place` text,
	`branch_id` text,
	`notes` text,
	`status` text DEFAULT 'open' NOT NULL,
	`created_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ac_date` ON `aid_campaigns` (`date`);--> statement-breakpoint
CREATE TABLE `aid_recipients` (
	`campaign_id` text NOT NULL,
	`household_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text,
	`notified_at` text,
	`marked_by` text,
	`marked_at` text,
	PRIMARY KEY(`campaign_id`, `household_id`),
	FOREIGN KEY (`campaign_id`) REFERENCES `aid_campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `arc_household` ON `aid_recipients` (`household_id`);--> statement-breakpoint
CREATE TABLE `aid_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`requested_by` text NOT NULL,
	`type` text NOT NULL,
	`description` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`response` text,
	`decided_by` text,
	`decided_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ar_household` ON `aid_requests` (`household_id`);--> statement-breakpoint
CREATE INDEX `ar_status` ON `aid_requests` (`status`);--> statement-breakpoint
CREATE TABLE `household_profile` (
	`household_id` text PRIMARY KEY NOT NULL,
	`phone_primary` text,
	`phone_secondary` text,
	`origin_area` text,
	`abroad_country` text,
	`war_damage` text,
	`priority` integer,
	`admin_notes` text,
	`needs_review` integer DEFAULT 0 NOT NULL,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hp_priority` ON `household_profile` (`priority`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`read_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notif_user` ON `notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `person_health` (
	`person_id` text PRIMARY KEY NOT NULL,
	`chronic_illness` text,
	`disability` text,
	`war_injury` text,
	`pregnant` integer DEFAULT 0 NOT NULL,
	`needs_review` integer DEFAULT 0 NOT NULL,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `persons` ADD `occupation` text;