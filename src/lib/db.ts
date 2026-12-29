import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const make = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL) || 8 }), transactionOptions: { maxWait: 15_000, timeout: 15_000 } });
const g = globalThis as unknown as { db?: ReturnType<typeof make> };
export const db = g.db ?? make();
if (process.env.NODE_ENV !== "production") g.db = db;
export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
