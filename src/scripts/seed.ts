import { prisma } from "../lib/prisma.js";
import { seedAllAccounts } from "../utils/seed.js";

const main = async () => {
	try {
		await prisma.$connect();
		await seedAllAccounts();
	} finally {
		await prisma.$disconnect();
	}
};

main().catch((error: unknown) => {
	console.error("Failed to seed accounts", error);
	process.exitCode = 1;
});
