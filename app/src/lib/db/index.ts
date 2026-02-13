// Prisma client singleton for Next.js
// Prevents multiple instances in development due to hot reloading
import { PrismaClient } from "../../generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  // Get database URL from environment, default to SQLite file
  const databaseUrl = process.env.DATABASE_URL || "file:./prisma/dev.db";

  // Create Prisma adapter with libsql config
  const adapter = new PrismaLibSql({ url: databaseUrl });

  // Create and return Prisma client with adapter
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;
