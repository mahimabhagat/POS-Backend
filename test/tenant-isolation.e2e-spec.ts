import { randomUUID } from 'crypto';
import { IDS, USERS } from '../src/database/seeds/seed-data';
import { countSales, createTestApp, resetData, stockOf, TestContext, tokenFor } from './utils/test-app';

describe('Tenant isolation & authorization (e2e)', () => {
  let ctx: TestContext;
  let adminB: string;
  let cashierStore3: string;
  let cashierStore1: string;
  let adminA: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetData(ctx);
    adminB = await tokenFor(ctx, USERS.adminB);
    cashierStore3 = await tokenFor(ctx, USERS.cashierStore3);
    cashierStore1 = await tokenFor(ctx, USERS.cashierStore1);
    adminA = await tokenFor(ctx, USERS.adminA);
  });
  beforeEach(() => resetData(ctx));
  afterAll(() => ctx.close());

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  describe('cross-merchant access is rejected', () => {
    it('cannot read another merchant store inventory (404, existence not revealed)', async () => {
      const res = await ctx.http().get(`/api/stores/${IDS.store1}/inventory`).set(auth(adminB)).expect(404);
      expect(res.body.code).toBe('STORE_NOT_FOUND');
    });

    it('cannot list or read another merchant sales', async () => {
      const sale = await ctx
        .http()
        .post(`/api/stores/${IDS.store1}/sales`)
        .set(auth(cashierStore1))
        .set('Idempotency-Key', randomUUID())
        .send({ items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } })
        .expect(201);

      await ctx.http().get(`/api/stores/${IDS.store1}/sales`).set(auth(adminB)).expect(404);
      await ctx.http().get(`/api/stores/${IDS.store1}/sales/${sale.body.id}`).set(auth(adminB)).expect(404);
      const res = await ctx
        .http()
        .get(`/api/stores/${IDS.store3}/sales/${sale.body.id}`)
        .set(auth(cashierStore3))
        .expect(404);
      expect(res.body.code).toBe('SALE_NOT_FOUND');
    });

    it('cannot create a sale in another merchant store', async () => {
      await ctx
        .http()
        .post(`/api/stores/${IDS.store1}/sales`)
        .set(auth(cashierStore3))
        .set('Idempotency-Key', randomUUID())
        .send({ items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } })
        .expect(404);
      expect(await stockOf(ctx, IDS.store1, IDS.espresso)).toBe(100);
      expect(await countSales(ctx)).toBe(0);
    });

    it("cannot sell another merchant's product in their own store", async () => {
      const res = await ctx
        .http()
        .post(`/api/stores/${IDS.store3}/sales`)
        .set(auth(cashierStore3))
        .set('Idempotency-Key', randomUUID())
        .send({ items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } })
        .expect(404);
      expect(res.body).toMatchObject({ code: 'PRODUCT_NOT_FOUND', details: { productIds: [IDS.espresso] } });
      expect(await countSales(ctx)).toBe(0);
    });

    it('cannot read, update or stock another merchant product', async () => {
      await ctx.http().get(`/api/products/${IDS.espresso}`).set(auth(adminB)).expect(404);
      await ctx.http().patch(`/api/products/${IDS.espresso}`).set(auth(adminB)).send({ priceCents: 1 }).expect(404);
      await ctx
        .http()
        .put(`/api/stores/${IDS.store3}/inventory/${IDS.espresso}`)
        .set(auth(adminB))
        .send({ quantity: 999 })
        .expect(404);

      const price = await ctx.dataSource.query('SELECT price_cents FROM products WHERE id = $1', [IDS.espresso]);
      expect(price[0].price_cents).toBe(350);
    });

    it('only ever lists the caller merchant catalogue and stores', async () => {
      const products = await ctx.http().get('/api/products').set(auth(adminB)).expect(200);
      expect(products.body.map((p: { merchantId: string }) => p.merchantId)).toEqual(
        expect.arrayContaining([IDS.merchantB]),
      );
      expect(products.body.every((p: { merchantId: string }) => p.merchantId === IDS.merchantB)).toBe(true);

      const stores = await ctx.http().get('/api/stores').set(auth(adminB)).expect(200);
      expect(stores.body.map((s: { id: string }) => s.id)).toEqual([IDS.store3]);
    });

    it('a tampered JWT is rejected', async () => {
      const [h, p, s] = adminB.split('.');
      const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
      payload.merchantId = IDS.merchantA;
      const forged = [h, Buffer.from(JSON.stringify(payload)).toString('base64url'), s].join('.');
      await ctx.http().get(`/api/stores/${IDS.store1}/inventory`).set(auth(forged)).expect(401);
    });
  });

  describe('store-level isolation within one merchant', () => {
    it('a store-1 cashier cannot access store 2 (403)', async () => {
      const res = await ctx.http().get(`/api/stores/${IDS.store2}/inventory`).set(auth(cashierStore1)).expect(403);
      expect(res.body.code).toBe('STORE_ACCESS_DENIED');
      await ctx
        .http()
        .post(`/api/stores/${IDS.store2}/sales`)
        .set(auth(cashierStore1))
        .set('Idempotency-Key', randomUUID())
        .send({ items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } })
        .expect(403);
      expect(await stockOf(ctx, IDS.store2, IDS.espresso)).toBe(40);
    });

    it('a merchant admin can access every store of their merchant', async () => {
      await ctx.http().get(`/api/stores/${IDS.store1}/inventory`).set(auth(adminA)).expect(200);
      await ctx.http().get(`/api/stores/${IDS.store2}/inventory`).set(auth(adminA)).expect(200);
    });
  });

  describe('role-based authorization', () => {
    it('requires authentication', async () => {
      await ctx.http().get('/api/products').expect(401);
    });

    it('cashiers cannot change catalogue or inventory', async () => {
      await ctx
        .http()
        .post('/api/products')
        .set(auth(cashierStore1))
        .send({ sku: 'X-1', name: 'X', priceCents: 1 })
        .expect(403);
      await ctx
        .http()
        .put(`/api/stores/${IDS.store1}/inventory/${IDS.espresso}`)
        .set(auth(cashierStore1))
        .send({ quantity: 0 })
        .expect(403);
    });

    it('a store manager can adjust their own store inventory but not below zero', async () => {
      const manager = await tokenFor(ctx, USERS.managerStore1);
      await ctx
        .http()
        .post(`/api/stores/${IDS.store1}/inventory/${IDS.croissant}/adjustments`)
        .set(auth(manager))
        .send({ delta: 10 })
        .expect(200, { storeId: IDS.store1, productId: IDS.croissant, quantity: 15 });
      const res = await ctx
        .http()
        .post(`/api/stores/${IDS.store1}/inventory/${IDS.croissant}/adjustments`)
        .set(auth(manager))
        .send({ delta: -16 })
        .expect(409);
      expect(res.body.code).toBe('INSUFFICIENT_STOCK');
    });
  });
});
