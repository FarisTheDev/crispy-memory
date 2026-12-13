import { PrismaClient } from "@prisma/client";
import { databaseUrl } from "@/lib/runtimeConfig";

const globalForPrisma = globalThis as typeof globalThis & { __prisma?: PrismaClient };

function createClient() {
  const url = databaseUrl();
  return new PrismaClient({
    ...(url ? { datasources: { db: { url } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma = globalForPrisma.__prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__prisma = prisma;
}
