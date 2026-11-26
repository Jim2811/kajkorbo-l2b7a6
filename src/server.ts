import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import redisClient from "./lib/redis.js";
import { seedSuperAdmin } from "./utils/seed.js";

const main = async () => {
	await prisma.$connect();
	console.log("DB connected successfully");
	await seedSuperAdmin();

	try {
		await redisClient.connect();
		console.log("Redis Client connected");
	} catch (error) {
		console.warn(
			"Redis unavailable. OTP verification will use temporary memory fallback.",
			error,
		);
	}

	app.listen(env.port, "0.0.0.0", () => {
		console.log(`Server running on port ${env.port}`);
	});
};
main().catch((error: unknown) => {
	console.error("Failed to start server", error);
	process.exitCode = 1;
});
