import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

const databasePath = fileURLToPath(
  new URL('./prisma/riffo.sqlite', import.meta.url),
);

export default defineConfig({
  schema: 'src/prisma/schema.prisma',
  migrations: { path: 'src/prisma/migrations' },
  datasource: { url: `file:${databasePath}` },
});
