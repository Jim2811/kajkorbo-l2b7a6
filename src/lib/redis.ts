import { createClient } from "redis";
import { env } from "../config/env.js";

const memoryStore = new Map<
	string,
	{ value: string; expiresAt: number | null }
>();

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

const setInMemory = (key: string, value: string, ttlSeconds?: number) => {
	memoryStore.set(key, {
		value,
		expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
	});
};

const getFromMemory = (key: string): string | null => {
	const entry = memoryStore.get(key);
	if (!entry) {
		return null;
	}
	if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
		memoryStore.delete(key);
		return null;
	}
	return entry.value;
};

const connect = async () => {
	if (!redisClient.isOpen) {
		await redisClient.connect();
	}
};

const set = async (
	key: string,
	value: string,
	options?: { EX?: number },
): Promise<string> => {
	if (redisClient.isReady) {
		try {
			await redisClient.set(key, value, options);
			memoryStore.delete(key);
			return "OK";
		} catch (error) {
			console.warn("Redis SET failed; storing OTP in process memory.", error);
		}
	}

	setInMemory(key, value, options?.EX);
	return "OK";
};

const get = async (key: string): Promise<string | null> => {
	const fallbackValue = getFromMemory(key);
	if (fallbackValue !== null) {
		return fallbackValue;
	}

	if (redisClient.isReady) {
		try {
			return await redisClient.get(key);
		} catch (error) {
			console.warn(
				"Redis GET failed; checking process memory fallback.",
				error,
			);
		}
	}
	return getFromMemory(key);
};

const del = async (key: string): Promise<number> => {
	const wasInMemory = memoryStore.delete(key);
	if (redisClient.isReady) {
		try {
			const wasInRedis = (await redisClient.del(key)) > 0;
			return wasInRedis || wasInMemory ? 1 : 0;
		} catch (error) {
			console.warn(
				"Redis DEL failed; clearing process memory fallback.",
				error,
			);
		}
	}
	return wasInMemory ? 1 : 0;
};

const redisAdapter = {
	connect,
	isReady: () => redisClient.isReady,
	set,
	get,
	del,
};

export default redisAdapter;
