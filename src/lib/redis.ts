import { createClient } from "redis";
import { env } from "../config/env.js";

const reconnectStrategy = (retries: number) =>
	retries >= 5 ? new Error("Redis unavailable") : retries * 500;

const redisClient = createClient(
	env.redis_url
		? {
				url: env.redis_url,
				socket: {
					connectTimeout: 8000,
					reconnectStrategy,
				},
			}
		: {
				...(env.redis_user ? { username: env.redis_user } : {}),
				...(env.redis_password ? { password: env.redis_password } : {}),
				socket: {
					host: env.redis_host,
					port: env.redis_port,
					...(env.redis_tls ? { tls: true as const } : {}),
					connectTimeout: 8000,
					reconnectStrategy,
				},
			},
);

redisClient.on("error", (error: unknown) => {
	console.error("Redis connection error:", error);
});

const connect = async () => {
	if (!redisClient.isOpen) {
		await redisClient.connect();
	}
};

const set = async (
	key: string,
	value: string,
	options?: { EX?: number; NX?: boolean },
): Promise<string | null> => {
	if (!redisClient.isReady) {
		throw new Error("Redis is not connected");
	}
	return redisClient.set(key, value, options);
};

const get = async (key: string): Promise<string | null> => {
	if (!redisClient.isReady) {
		throw new Error("Redis is not connected");
	}
	return redisClient.get(key);
};

const del = async (key: string): Promise<number> => {
	if (!redisClient.isReady) {
		throw new Error("Redis is not connected");
	}
	return redisClient.del(key);
};

const redisAdapter = {
	connect,
	isReady: () => redisClient.isReady,
	set,
	get,
	del,
};

export default redisAdapter;
