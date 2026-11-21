declare const connect: () => Promise<void>;
declare const set: (key: string, value: string, options?: {
    EX?: number;
}) => Promise<string>;
declare const get: (key: string) => Promise<string | null>;
declare const del: (key: string) => Promise<number>;
declare const redisAdapter: {
    connect: typeof connect;
    isReady: () => boolean;
    set: typeof set;
    get: typeof get;
    del: typeof del;
};
export default redisAdapter;
//# sourceMappingURL=redis.d.ts.map