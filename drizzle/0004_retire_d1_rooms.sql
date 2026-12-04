DROP TABLE `presence`;--> statement-breakpoint
DROP TABLE `rooms`;--> statement-breakpoint
CREATE INDEX `archived_games_created` ON `archived_games` (`user_id`,`created_at`);