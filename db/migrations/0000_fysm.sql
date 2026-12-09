CREATE TABLE `exams` (
	`id` text PRIMARY KEY NOT NULL,
	`learner_id` text NOT NULL,
	`status` text DEFAULT 'live' NOT NULL,
	`minutes` integer NOT NULL,
	`items` text NOT NULL,
	`current_item_id` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`report` text,
	`report_error` text,
	`model` text,
	FOREIGN KEY (`learner_id`) REFERENCES `learners`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `exams_learner_idx` ON `exams` (`learner_id`);--> statement-breakpoint
CREATE TABLE `learners` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`items` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `turns` (
	`id` text PRIMARY KEY NOT NULL,
	`exam_id` text NOT NULL,
	`seq` integer NOT NULL,
	`role` text NOT NULL,
	`item_id` text,
	`kind` text,
	`text` text NOT NULL,
	`note` text,
	`at` integer NOT NULL,
	FOREIGN KEY (`exam_id`) REFERENCES `exams`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `turns_exam_seq` ON `turns` (`exam_id`,`seq`);