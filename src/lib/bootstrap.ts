import { prisma } from "./prisma.js";
import redisClient from "./redis.js";
import { seedSuperAdmin } from "../utils/seed.js";

let initialization: Promise<void> | undefined;

export const initializeServices = async () => {
	if (!initialization) {
		initialization = (async () => {
			await prisma.$connect();
			await seedSuperAdmin();
			await redisClient.connect();
		})();
	}

	const currentInitialization = initialization;
	try {
		await currentInitialization;
	} catch (error) {
		if (initialization === currentInitialization) {
			initialization = undefined;
		}
		throw error;
	}
};
