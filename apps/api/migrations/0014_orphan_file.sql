CREATE TABLE `orphan_file` (
	`person_id` text PRIMARY KEY NOT NULL,
	`pay_method` text,
	`pay_institution` text,
	`account_enc` text,
	`account_holder` text,
	`guardian_phone` text,
	`guardian_phone2` text,
	`guardian_national_id_enc` text,
	`address_current_enc` text,
	`address_origin_enc` text,
	`needs_review` integer DEFAULT false NOT NULL,
	`updated_by` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE cascade
);
