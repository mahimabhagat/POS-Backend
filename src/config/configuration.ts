export type MockPaymentOutcome = 'AUTO' | 'SUCCESS' | 'FAILED';

export interface AppConfig {
  app: { env: string; port: number };
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    name: string;
    poolSize: number;
    logging: boolean;
  };
  jwt: { secret: string; expiresIn: string };
  redis: { url: string; keyPrefix: string };
  cache: { productsTtlSeconds: number };
  payment: {
    provider: 'mock';
    mockOutcome: MockPaymentOutcome;
    mockLatencyMs: number;
  };
}

const toInt = (value: string | undefined, fallback: number): number =>
  value === undefined || value === '' ? fallback : parseInt(value, 10);

export default (): AppConfig => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
    port: toInt(process.env.PORT, 3000),
  },
  database: {
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: toInt(process.env.DATABASE_PORT, 5432),
    username: process.env.DATABASE_USER ?? 'pos',
    password: process.env.DATABASE_PASSWORD ?? 'pos',
    name: process.env.DATABASE_NAME ?? 'pos',
    poolSize: toInt(process.env.DATABASE_POOL_SIZE, 20),
    logging: process.env.DATABASE_LOGGING === 'true',
  },
  jwt: {
    secret: process.env.JWT_SECRET as string,
    expiresIn: process.env.JWT_EXPIRES_IN ?? '1h',
  },
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
    keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'pos:',
  },
  cache: {
    productsTtlSeconds: toInt(process.env.CACHE_PRODUCTS_TTL_SECONDS, 300),
  },
  payment: {
    provider: 'mock',
    mockOutcome: (process.env.MOCK_PAYMENT_OUTCOME as MockPaymentOutcome) ?? 'AUTO',
    mockLatencyMs: toInt(process.env.MOCK_PAYMENT_LATENCY_MS, 0),
  },
});
