import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import redisClient from "./lib/redis.js";
const main = async () => {
    await prisma.$connect();
    console.log("DB connected successfully");
    try {
        await redisClient.connect();
        console.log("Redis Client connected");
    }
    catch (error) {
        console.warn("Redis unavailable. OTP verification will use temporary memory fallback.", error);
    }
    app.listen(env.port, () => {
        console.log(`Server running on port ${env.port}`);
    });
};
main().catch((error) => {
    console.error("Failed to start server", error);
    process.exitCode = 1;
});
//# sourceMappingURL=server.js.map