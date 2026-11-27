import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(3000),

  DATABASE_HOST: Joi.string().required(),
  DATABASE_PORT: Joi.number().port().default(5432),
  DATABASE_USER: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().allow('').required(),
  DATABASE_NAME: Joi.string().required(),
  DATABASE_POOL_SIZE: Joi.number().integer().min(1).default(20),
  DATABASE_LOGGING: Joi.boolean().default(false),

  JWT_SECRET: Joi.string().min(16).required(),
  JWT_EXPIRES_IN: Joi.string().default('1h'),

  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis', 'rediss'] })
    .default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: Joi.string().default('pos:'),
  CACHE_PRODUCTS_TTL_SECONDS: Joi.number().integer().min(1).default(300),

  PAYMENT_PROVIDER: Joi.string().valid('mock').default('mock'),
  MOCK_PAYMENT_OUTCOME: Joi.string().valid('AUTO', 'SUCCESS', 'FAILED').default('AUTO'),
  MOCK_PAYMENT_LATENCY_MS: Joi.number().integer().min(0).default(0),
});
