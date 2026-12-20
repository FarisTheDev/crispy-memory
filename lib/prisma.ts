import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { databaseUrl } from "@/lib/runtimeConfig";

const globalForPrisma = globalThis as typeof globalThis & {
  __prisma?: PrismaClient;
  __prismaUrl?: string;
};

function isCloudflareWorkers(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function createClient(url: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: url,
    ...(isCloudflareWorkers() ? { max: 1, maxUses: 1 } : {}),
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

function getPrismaClient(): PrismaClient {
  const url = databaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not configured");
  }

  // On Cloudflare Workers, avoid reusing stale TCP sockets across requests.
  if (isCloudflareWorkers()) {
    return createClient(url);
  }

  if (!globalForPrisma.__prisma || globalForPrisma.__prismaUrl !== url) {
    globalForPrisma.__prisma = createClient(url);
    globalForPrisma.__prismaUrl = url;
  }

  return globalForPrisma.__prisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
