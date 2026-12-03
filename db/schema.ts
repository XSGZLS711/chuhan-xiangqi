import {sqliteTable,text,integer,primaryKey,index} from 'drizzle-orm/sqlite-core';
// Friend rooms live in Durable Objects (worker/room-object.ts); the D1 tables they used before
// November 2026 (rooms, presence) were dropped in 0004.
// An account; each way of signing in to it is one row in identities (only Google for now).
export const users=sqliteTable('users',{id:text('id').primaryKey(),name:text('name').notNull(),createdAt:integer('created_at').notNull()});
export const identities=sqliteTable('identities',{provider:text('provider').notNull(),subject:text('subject').notNull(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),email:text('email').notNull().default(''),createdAt:integer('created_at').notNull()},(t)=>[primaryKey({columns:[t.provider,t.subject]}),index('identities_user').on(t.userId)]);
// Keyed by the hash of the session cookie, like anonymous players.
export const sessions=sqliteTable('sessions',{id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull()},(t)=>[index('sessions_user').on(t.userId)]);
// A signed-in player's finished games: the compact ArchivedGame JSON, newest 200 per account.
// `created_at` is when the account received a game: a page asks for those since its last look.
export const archivedGames=sqliteTable('archived_games',{userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),id:text('id').notNull(),playedAt:integer('played_at').notNull(),data:text('data').notNull(),createdAt:integer('created_at').notNull()},(t)=>[primaryKey({columns:[t.userId,t.id]}),index('archived_games_newest').on(t.userId,t.playedAt,t.id),index('archived_games_created').on(t.userId,t.createdAt)]);
// A signed-in player's 残局闯关 progress: one EndgameProgress JSON per account, merged on each write.
export const endgameProgress=sqliteTable('endgame_progress',{userId:text('user_id').primaryKey().references(()=>users.id,{onDelete:'cascade'}),data:text('data').notNull(),version:integer('version').notNull().default(0),updatedAt:integer('updated_at').notNull()});
