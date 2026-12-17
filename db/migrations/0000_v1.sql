CREATE TABLE `classrooms` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `concept_sources` (
	`concept_id` text NOT NULL,
	`subtopic_id` text DEFAULT '' NOT NULL,
	`chunk_id` text NOT NULL,
	PRIMARY KEY(`concept_id`, `subtopic_id`, `chunk_id`),
	FOREIGN KEY (`concept_id`) REFERENCES `concepts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chunk_id`) REFERENCES `material_chunks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `concept_strength` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`concept_id` text NOT NULL,
	`session_id` text NOT NULL,
	`rating` text NOT NULL,
	`explained_score` integer NOT NULL,
	`questions_score` integer,
	`rationale` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `strength_classroom_idx` ON `concept_strength` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `concepts` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`title` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`position` integer NOT NULL,
	`origin` text NOT NULL,
	`edited` integer DEFAULT false NOT NULL,
	`is_new` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `concepts_classroom_idx` ON `concepts` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `material_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`material_id` text NOT NULL,
	`classroom_id` text NOT NULL,
	`ordinal` integer NOT NULL,
	`locator` text NOT NULL,
	`text` text NOT NULL,
	`token_estimate` integer NOT NULL,
	FOREIGN KEY (`material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chunks_material_idx` ON `material_chunks` (`material_id`);--> statement-breakpoint
CREATE INDEX `chunks_classroom_idx` ON `material_chunks` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `materials` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`filename` text NOT NULL,
	`kind` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`storage_path` text NOT NULL,
	`status` text DEFAULT 'uploaded' NOT NULL,
	`error` text,
	`char_count` integer DEFAULT 0 NOT NULL,
	`concepts_status` text DEFAULT 'pending' NOT NULL,
	`concepts_error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `materials_classroom_idx` ON `materials` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `outlines` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`source` text NOT NULL,
	`filename` text,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `presets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`persona` text NOT NULL,
	`persona_notes` text DEFAULT '' NOT NULL,
	`knowledge_level` integer NOT NULL,
	`voice_id` text
);
--> statement-breakpoint
CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`student_id` text NOT NULL,
	`concept_id` text,
	`parent_question_id` text,
	`trigger` text NOT NULL,
	`is_hint` integer DEFAULT false NOT NULL,
	`text` text NOT NULL,
	`status` text NOT NULL,
	`raised_at` integer NOT NULL,
	`called_on_at` integer,
	`lowered_at` integer,
	`answer_text` text,
	`answered_at` integer,
	`live_resolved` integer,
	`live_confidence` real,
	`live_note` text,
	`final_score` integer,
	`final_feedback` text,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `questions_session_idx` ON `questions` (`session_id`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`overall` integer NOT NULL,
	`accuracy` integer NOT NULL,
	`coverage` integer NOT NULL,
	`resolving` integer NOT NULL,
	`clarity` integer NOT NULL,
	`clarity_notes` text DEFAULT '' NOT NULL,
	`coverage_detail` text NOT NULL,
	`gaps` text NOT NULL,
	`mistakes` text NOT NULL,
	`model` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reports_session_id_unique` ON `reports` (`session_id`);--> statement-breakpoint
CREATE TABLE `saved_students` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`persona` text NOT NULL,
	`persona_notes` text DEFAULT '' NOT NULL,
	`knowledge_level` integer NOT NULL,
	`voice_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `session_concepts` (
	`session_id` text NOT NULL,
	`concept_id` text NOT NULL,
	`position` integer,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`session_id`, `concept_id`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`elapsed_ms` integer NOT NULL,
	`student_id` text,
	`question_id` text,
	`payload` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_session_seq` ON `session_events` (`session_id`,`seq`);--> statement-breakpoint
CREATE TABLE `session_students` (
	`session_id` text NOT NULL,
	`student_id` text NOT NULL,
	`brief_id` text,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`session_id`, `student_id`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`mode` text NOT NULL,
	`timer_minutes` integer NOT NULL,
	`status` text DEFAULT 'live' NOT NULL,
	`started_at` integer NOT NULL,
	`timer_ends_at` integer NOT NULL,
	`timer_zero_at` integer,
	`ended_at` integer,
	`current_concept_index` integer DEFAULT 0 NOT NULL,
	`outline_id` text,
	`scoring_error` text,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`outline_id`) REFERENCES `outlines`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `sessions_classroom_idx` ON `sessions` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `student_briefs` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`classroom_id` text NOT NULL,
	`inputs_hash` text NOT NULL,
	`brief` text,
	`digest` text DEFAULT '' NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `briefs_student_idx` ON `student_briefs` (`student_id`);--> statement-breakpoint
CREATE TABLE `students` (
	`id` text PRIMARY KEY NOT NULL,
	`classroom_id` text NOT NULL,
	`source` text NOT NULL,
	`source_id` text,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`persona` text NOT NULL,
	`persona_notes` text DEFAULT '' NOT NULL,
	`knowledge_level` integer NOT NULL,
	`voice_id` text,
	`seat_index` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`classroom_id`) REFERENCES `classrooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `students_classroom_idx` ON `students` (`classroom_id`);--> statement-breakpoint
CREATE TABLE `subtopics` (
	`id` text PRIMARY KEY NOT NULL,
	`concept_id` text NOT NULL,
	`title` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`position` integer NOT NULL,
	`origin` text NOT NULL,
	`edited` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`concept_id`) REFERENCES `concepts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `subtopics_concept_idx` ON `subtopics` (`concept_id`);