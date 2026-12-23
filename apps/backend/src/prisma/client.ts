import { fileURLToPath } from 'node:url';

import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../generated/prisma/client.ts';

const databasePath = fileURLToPath(
  new URL('../../prisma/riffo.sqlite', import.meta.url),
);
const adapter = new PrismaBetterSqlite3({ url: databasePath });

export const prisma = new PrismaClient({ adapter });

export function disconnectDatabase(): Promise<void> {
  return prisma.$disconnect();
}
