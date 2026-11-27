import { randomUUID } from 'crypto';
import { IDS, USERS } from '../src/database/seeds/seed-data';
import {
  countSales,
  createTestApp,
  resetData,
  setStock,
  stockOf,
  TestContext,
  tokenFor,
} from './utils/test-app';

const salesUrl = (storeId: string) => `/api/stores/${storeId}/sales`;

describe('Sales (e2e, real PostgreSQL)', () => {
  let ctx: TestContext;
  let cashier: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetData(ctx);
    cashier = await tokenFor(ctx, USERS.cashierStore1);
  });
  beforeEach(() => resetData(ctx));
  afterAll(() => ctx.close());

  const postSale = (body: object, key: string = randomUUID(), token: string = cashier, store: string = IDS.store1) =>
    ctx.http().post(salesUrl(store)).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key).send(body);

  describe('successful sale', () => {
    it('prices on the server, deducts stock and records the payment', async () => {
      const res = await postSale({
        items: [
          { productId: IDS.latte, quantity: 2 },
          { productId: IDS.croissant, quantity: 1 },
          { productId: IDS.latte, quantity: 1 },
        ],
        payment: { method: 'CARD', token: 'tok_success' },
      }).expect(201);

      expect(res.body).toMatchObject({
        status: 'COMPLETED',
        storeId: IDS.store1,
        merchantId: IDS.merchantA,
        currency: 'USD',
        totalCents: 3 * 475 + 325,
        payment: { status: 'SUCCEEDED', provider: 'mock', amountCents: 1750 },
      });
      expect(res.body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ productId: IDS.latte, quantity: 3, unitPriceCents: 475, lineTotalCents: 1425 }),
          expect.objectContaining({ productId: IDS.croissant, quantity: 1, lineTotalCents: 325 }),
        ]),
      );
      expect(await stockOf(ctx, IDS.store1, IDS.latte)).toBe(50 - 3);
      expect(await stockOf(ctx, IDS.store1, IDS.croissant)).toBe(5 - 1);
    });

    it('rejects client-supplied prices instead of trusting them', async () => {
      const res = await postSale({
        items: [{ productId: IDS.latte, quantity: 1, unitPriceCents: 1 }],
        payment: { method: 'CASH' },
      }).expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(await countSales(ctx)).toBe(0);
    });
  });

  describe('failed sale (payment declined)', () => {
    it('returns 402, stores the sale as FAILED and releases the reserved stock', async () => {
      const res = await postSale({
        items: [{ productId: IDS.espresso, quantity: 4 }],
        payment: { method: 'CARD', token: 'tok_fail' },
      }).expect(402);

      expect(res.body.code).toBe('PAYMENT_FAILED');
      expect(res.body.details.sale).toMatchObject({
        status: 'FAILED',
        failureReason: 'PAYMENT_CARD_DECLINED',
        payment: { status: 'FAILED' },
      });
      expect(await stockOf(ctx, IDS.store1, IDS.espresso)).toBe(100);
      expect(await countSales(ctx, `status = 'FAILED'`)).toBe(1);
    });
  });

  describe('insufficient inventory', () => {
    it('returns 409 with details, creates no sale and leaves every stock level untouched', async () => {
      const res = await postSale({
        items: [
          { productId: IDS.espresso, quantity: 2 },
          { productId: IDS.croissant, quantity: 6 },
        ],
        payment: { method: 'CASH' },
      }).expect(409);

      expect(res.body).toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        details: { productId: IDS.croissant, requested: 6, available: 5 },
      });
      expect(await stockOf(ctx, IDS.store1, IDS.espresso)).toBe(100);
      expect(await stockOf(ctx, IDS.store1, IDS.croissant)).toBe(5);
      expect(await countSales(ctx)).toBe(0);
    });

    it('treats a product with no inventory row in this store as out of stock', async () => {
      const token = await tokenFor(ctx, USERS.cashierStore2);
      const res = await postSale(
        { items: [{ productId: IDS.muffin, quantity: 1 }], payment: { method: 'CASH' } },
        randomUUID(),
        token,
        IDS.store2,
      ).expect(409);
      expect(res.body.details).toMatchObject({ available: 0 });
    });
  });

  describe('idempotency (POS retries)', () => {
    const body = { items: [{ productId: IDS.latte, quantity: 2 }], payment: { method: 'CARD', token: 'tok_ok' } };

    it('a retried request returns the original sale and does not sell twice', async () => {
      const key = `pos-1-${randomUUID()}`;
      const first = await postSale(body, key).expect(201);
      const retry = await postSale(body, key).expect(200);

      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(retry.body.id).toBe(first.body.id);
      expect(retry.body).toEqual(first.body);
      expect(await countSales(ctx)).toBe(1);
      expect(await stockOf(ctx, IDS.store1, IDS.latte)).toBe(48);
    });

    it('concurrent duplicates (retry fired before the first returned) still create one sale', async () => {
      const key = `pos-2-${randomUUID()}`;
      const results = await Promise.all([postSale(body, key), postSale(body, key), postSale(body, key)]);
      const statuses = results.map((r) => r.status);

      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      statuses.filter((s) => s !== 201).forEach((s) => expect([200, 409]).toContain(s));
      expect(await countSales(ctx)).toBe(1);
      expect(await stockOf(ctx, IDS.store1, IDS.latte)).toBe(48);
    });

    it('replays a declined payment as 402 rather than charging again', async () => {
      const key = `pos-3-${randomUUID()}`;
      const declined = { items: [{ productId: IDS.latte, quantity: 1 }], payment: { method: 'CARD', token: 'tok_fail' } };
      const first = await postSale(declined, key).expect(402);
      const retry = await postSale(declined, key).expect(402);

      expect(retry.body.details.sale.id).toBe(first.body.details.sale.id);
      expect(await countSales(ctx)).toBe(1);
      expect(await stockOf(ctx, IDS.store1, IDS.latte)).toBe(50);
    });

    it('rejects reusing a key for a different cart with 422', async () => {
      const key = `pos-4-${randomUUID()}`;
      await postSale(body, key).expect(201);
      const res = await postSale({ ...body, items: [{ productId: IDS.latte, quantity: 5 }] }, key).expect(422);

      expect(res.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(await countSales(ctx)).toBe(1);
    });

    it('requires an Idempotency-Key header', async () => {
      const res = await ctx
        .http()
        .post(salesUrl(IDS.store1))
        .set('Authorization', `Bearer ${cashier}`)
        .send(body)
        .expect(400);
      expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    });
  });

  describe('concurrent sales (bonus)', () => {
    it('stock = 5, POS A sells 3 and POS B sells 3 at the same time -> exactly one succeeds', async () => {
      await setStock(ctx, IDS.store1, IDS.croissant, 5);
      const manager = await tokenFor(ctx, USERS.managerStore1);
      const cart = { items: [{ productId: IDS.croissant, quantity: 3 }], payment: { method: 'CASH' } };

      const [a, b] = await Promise.all([postSale(cart, randomUUID(), cashier), postSale(cart, randomUUID(), manager)]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await stockOf(ctx, IDS.store1, IDS.croissant)).toBe(2);
      expect(await countSales(ctx, `status = 'COMPLETED'`)).toBe(1);
    });

    it('20 terminals racing for 10 units never oversell', async () => {
      await setStock(ctx, IDS.store1, IDS.espresso, 10);
      const cart = { items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } };

      const results = await Promise.all(Array.from({ length: 20 }, () => postSale(cart)));

      expect(results.filter((r) => r.status === 201)).toHaveLength(10);
      expect(results.filter((r) => r.status === 409)).toHaveLength(10);
      expect(await stockOf(ctx, IDS.store1, IDS.espresso)).toBe(0);
    });

    it('carts with the same products in opposite order do not deadlock', async () => {
      const ab = { items: [{ productId: IDS.espresso, quantity: 1 }, { productId: IDS.latte, quantity: 1 }], payment: { method: 'CASH' } };
      const ba = { items: [{ productId: IDS.latte, quantity: 1 }, { productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } };

      const results = await Promise.all(Array.from({ length: 10 }, (_, i) => postSale(i % 2 ? ab : ba)));

      results.forEach((r) => expect(r.status).toBe(201));
      expect(await stockOf(ctx, IDS.store1, IDS.espresso)).toBe(90);
      expect(await stockOf(ctx, IDS.store1, IDS.latte)).toBe(40);
    });
  });

  describe('viewing sales', () => {
    it('lists and fetches sales for the store', async () => {
      const created = await postSale({ items: [{ productId: IDS.espresso, quantity: 1 }], payment: { method: 'CASH' } }).expect(201);

      const list = await ctx.http().get(salesUrl(IDS.store1)).set('Authorization', `Bearer ${cashier}`).expect(200);
      expect(list.body.total).toBe(1);
      expect(list.body.data[0].id).toBe(created.body.id);

      const one = await ctx
        .http()
        .get(`${salesUrl(IDS.store1)}/${created.body.id}`)
        .set('Authorization', `Bearer ${cashier}`)
        .expect(200);
      expect(one.body.totalCents).toBe(350);
    });
  });
});
