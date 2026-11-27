import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CACHE_STORE } from '../../src/cache/cache-store.interface';
import { InMemoryCacheStore } from '../../src/cache/in-memory-cache.store';
import { seedDatabase, SEED_PASSWORD } from '../../src/database/seeds/seed-data';

export interface TestContext {
  app: INestApplication;
  dataSource: DataSource;
  cache: InMemoryCacheStore;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  const cache = new InMemoryCacheStore();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CACHE_STORE)
    .useValue(cache)
    .compile();

  const app = configureApp(moduleRef.createNestApplication({ logger: ['error'] }));
  await app.init();

  const dataSource = app.get(DataSource);
  await dataSource.runMigrations();

  return {
    app,
    dataSource,
    cache,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export async function resetData(ctx: TestContext): Promise<void> {
  await seedDatabase(ctx.dataSource);
  ctx.cache.clear();
}

const tokens = new Map<string, string>();

export async function tokenFor(ctx: TestContext, email: string): Promise<string> {
  const cached = tokens.get(email);
  if (cached) return cached;
  const res = await ctx.http().post('/api/auth/login').send({ email, password: SEED_PASSWORD }).expect(200);
  tokens.set(email, res.body.accessToken);
  return res.body.accessToken;
}

export async function stockOf(ctx: TestContext, storeId: string, productId: string): Promise<number> {
  const rows = await ctx.dataSource.query(
    'SELECT quantity FROM inventory WHERE store_id = $1 AND product_id = $2',
    [storeId, productId],
  );
  return rows[0]?.quantity;
}

export async function setStock(ctx: TestContext, storeId: string, productId: string, qty: number) {
  await ctx.dataSource.query(
    'UPDATE inventory SET quantity = $3 WHERE store_id = $1 AND product_id = $2',
    [storeId, productId, qty],
  );
}

export async function countSales(ctx: TestContext, where = 'TRUE', params: unknown[] = []) {
  const rows = await ctx.dataSource.query(`SELECT count(*)::int AS n FROM sales WHERE ${where}`, params);
  return rows[0].n as number;
}
