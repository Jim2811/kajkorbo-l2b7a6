import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";
import { env } from "../config/env.js";

const adapter = new PrismaPg({
	connectionString: env.databaseUrl,
	max: process.env.VERCEL === "1" ? 1 : 10,
	idleTimeoutMillis: 10_000,
	connectionTimeoutMillis: 5_000,
});

export const prisma = new PrismaClient({ adapter });
