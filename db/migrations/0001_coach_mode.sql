ALTER TABLE `exams` ADD `mode` text DEFAULT 'coach' NOT NULL;--> statement-breakpoint
ALTER TABLE `turns` ADD `coaching` text;