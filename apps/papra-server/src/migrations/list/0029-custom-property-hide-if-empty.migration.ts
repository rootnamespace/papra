import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const customPropertyHideIfEmptyMigration = {
  name: 'custom-property-hide-if-empty',

  up: async ({ db }) => {
    const tableInfo = await db.run(sql`PRAGMA table_info(custom_property_definitions)`);
    const existingColumns = tableInfo.rows.map((row) => row.name);

    if (!existingColumns.includes('hide_if_empty')) {
      await db.run(
        sql`ALTER TABLE "custom_property_definitions" ADD "hide_if_empty" integer DEFAULT false NOT NULL;`,
      );
    }
  },

  down: async ({ db }) => {
    await db.run(sql`ALTER TABLE "custom_property_definitions" DROP COLUMN "hide_if_empty";`);
  },
} satisfies Migration;
