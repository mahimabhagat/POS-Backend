import { config as loadEnv } from 'dotenv';

loadEnv();

const defaults: Record<string, string> = {
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: '5432',
  DATABASE_USER: 'pos',
  DATABASE_PASSWORD: 'pos',
  JWT_SECRET: 'test-secret-at-least-16-chars',
};
for (const [key, value] of Object.entries(defaults)) {
  if (process.env[key] === undefined) process.env[key] = value;
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_NAME = process.env.DATABASE_TEST_NAME ?? 'pos_test';
process.env.DATABASE_POOL_SIZE = '10';
process.env.JWT_EXPIRES_IN = '15m';
process.env.MOCK_PAYMENT_OUTCOME = 'AUTO';
process.env.MOCK_PAYMENT_LATENCY_MS = '20';
