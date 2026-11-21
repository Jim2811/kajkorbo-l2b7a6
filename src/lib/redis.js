import { createClient } from "redis";
import { env } from "../config/env.js";
const memoryStore = new Map();
const reconnectStrategy = (retries) => retries >= 5 ? new Error("Redis unavailable") : retries * 500;
const redisClient = createClient(env.redis_url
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
            ...(env.redis_tls ? { tls: true } : {}),
            connectTimeout: 8000,
            reconnectStrategy,
        },
    });
redisClient.on("error", (error) => {
    console.error("Redis connection error:", error);
});
const connect = async () => {
    if (!redisClient.isOpen) {
        await redisClient.connect();
    }
};
const set = async (key, value, options) => {
    if (redisClient.isReady) {
        await redisClient.set(key, value, options);
        return "OK";
    }
    memoryStore.set(key, {
        value,
        expiresAt: options?.EX ? Date.now() + options.EX * 1000 : null,
    });
    return "OK";
};
const get = async (key) => {
    if (redisClient.isReady) {
        return redisClient.get(key);
    }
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
const del = async (key) => {
    if (redisClient.isReady) {
        return redisClient.del(key);
    }
    return memoryStore.delete(key) ? 1 : 0;
};
const redisAdapter = {
    connect,
    isReady: () => redisClient.isReady,
    set,
    get,
    del,
};
export default redisAdapter;
//# sourceMappingURL=redis.js.map