import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const documentRequestsMigration = {
  name: 'document-requests',

  up: async ({ db }) => {
    await db.batch([
      db.run(sql`CREATE TABLE IF NOT EXISTS "document_requests" (
        "id" text PRIMARY KEY NOT NULL,
        "created_at" integer NOT NULL,
        "updated_at" integer NOT NULL,
        "organization_id" text NOT NULL,
        "created_by" text,
        "title" text NOT NULL,
        "description" text,
        "token" text NOT NULL,
        "expires_at" integer,
        "password_hash" text,
        "max_uploads" integer,
        "uploads_count" integer DEFAULT 0 NOT NULL,
        "is_enabled" integer DEFAULT true NOT NULL,
        "last_upload_at" integer,
        FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON UPDATE cascade ON DELETE cascade,
        FOREIGN KEY ("created_by") REFERENCES "users"("id") ON UPDATE cascade ON DELETE set null
      )`),
      db.run(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "document_requests_token_unique" ON "document_requests" ("token")`,
      ),
      db.run(
        sql`CREATE INDEX IF NOT EXISTS "document_requests_organization_id_index" ON "document_requests" ("organization_id")`,
      ),
      db.run(sql`CREATE TABLE IF NOT EXISTS "document_request_tags" (
        "document_request_id" text NOT NULL,
        "tag_id" text NOT NULL,
        PRIMARY KEY ("document_request_id", "tag_id"),
        FOREIGN KEY ("document_request_id") REFERENCES "document_requests"("id") ON UPDATE cascade ON DELETE cascade,
        FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON UPDATE cascade ON DELETE cascade
      )`),
    ]);
  },

  down: async ({ db }) => {
    await db.batch([
      db.run(sql`DROP TABLE IF EXISTS "document_request_tags"`),
      db.run(sql`DROP TABLE IF EXISTS "document_requests"`),
    ]);
  },
} satisfies Migration;
