import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const guides=sqliteTable('guides',{
 id:text('id').primaryKey(), app:text('app').notNull(), data:text('data').notNull()
});
export const runs=sqliteTable('runs',{
 id:text('id').primaryKey(), query:text('query').notNull(), visitor:text('visitor').notNull(),
 started:integer('started').notNull(), finished:integer('finished'), receipt:text('receipt')
});
