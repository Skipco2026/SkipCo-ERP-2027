import { index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { CompanySettings, EntityKind, RecordData } from '@/lib/types';

export const businessRecords = pgTable('business_records', {
  id: text('id').primaryKey(),
  kind: text('kind').$type<EntityKind>().notNull(),
  code: text('code').notNull().unique(),
  data: jsonb('data').$type<RecordData>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [index('business_records_kind_idx').on(table.kind)]);

export const companySettings = pgTable('company_settings', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<CompanySettings>().notNull(),
});

export const codeCounters = pgTable('code_counters', {
  kind: text('kind').primaryKey(),
  value: integer('value').notNull().default(0),
});
