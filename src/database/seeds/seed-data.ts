import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { Role } from '../../common/types/role.enum';

export const SEED_PASSWORD = 'Password123!';

export const IDS = {
  merchantA: '10000000-0000-4000-8000-00000000000a',
  merchantB: '10000000-0000-4000-8000-00000000000b',

  store1: '20000000-0000-4000-8000-000000000001',
  store2: '20000000-0000-4000-8000-000000000002',
  store3: '20000000-0000-4000-8000-000000000003',

  adminA: '30000000-0000-4000-8000-000000000001',
  managerStore1: '30000000-0000-4000-8000-000000000002',
  cashierStore1: '30000000-0000-4000-8000-000000000003',
  cashierStore2: '30000000-0000-4000-8000-000000000004',
  adminB: '30000000-0000-4000-8000-000000000005',
  cashierStore3: '30000000-0000-4000-8000-000000000006',

  espresso: '40000000-0000-4000-8000-000000000001',
  latte: '40000000-0000-4000-8000-000000000002',
  croissant: '40000000-0000-4000-8000-000000000003',
  muffin: '40000000-0000-4000-8000-000000000004',
  burger: '40000000-0000-4000-8000-000000000101',
  fries: '40000000-0000-4000-8000-000000000102',
  soda: '40000000-0000-4000-8000-000000000103',
} as const;

export const USERS = {
  adminA: 'admin@merchant-a.test',
  managerStore1: 'manager.store1@merchant-a.test',
  cashierStore1: 'cashier.store1@merchant-a.test',
  cashierStore2: 'cashier.store2@merchant-a.test',
  adminB: 'admin@merchant-b.test',
  cashierStore3: 'cashier.store3@merchant-b.test',
} as const;

let cachedHash: string | undefined;
const passwordHash = () => (cachedHash ??= bcrypt.hashSync(SEED_PASSWORD, 10));

export async function seedDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await manager.query(
      'TRUNCATE payments, sale_items, sales, inventory, products, users, stores, merchants RESTART IDENTITY CASCADE',
    );

    await manager.query(`INSERT INTO merchants (id, name, currency) VALUES ($1, $2, 'USD'), ($3, $4, 'USD')`, [
      IDS.merchantA,
      'Bean There Coffee',
      IDS.merchantB,
      'Burger Barn',
    ]);

    await manager.query(
      `INSERT INTO stores (id, merchant_id, code, name) VALUES
        ($1, $4, 'A-DT', 'Downtown'),
        ($2, $4, 'A-UP', 'Uptown'),
        ($3, $5, 'B-MAIN', 'Main Street')`,
      [IDS.store1, IDS.store2, IDS.store3, IDS.merchantA, IDS.merchantB],
    );

    const users: Array<[string, string, string | null, string, Role]> = [
      [IDS.adminA, IDS.merchantA, null, USERS.adminA, Role.MERCHANT_ADMIN],
      [IDS.managerStore1, IDS.merchantA, IDS.store1, USERS.managerStore1, Role.STORE_MANAGER],
      [IDS.cashierStore1, IDS.merchantA, IDS.store1, USERS.cashierStore1, Role.CASHIER],
      [IDS.cashierStore2, IDS.merchantA, IDS.store2, USERS.cashierStore2, Role.CASHIER],
      [IDS.adminB, IDS.merchantB, null, USERS.adminB, Role.MERCHANT_ADMIN],
      [IDS.cashierStore3, IDS.merchantB, IDS.store3, USERS.cashierStore3, Role.CASHIER],
    ];
    for (const [id, merchantId, storeId, email, role] of users) {
      await manager.query(
        `INSERT INTO users (id, merchant_id, store_id, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, merchantId, storeId, email, passwordHash(), role],
      );
    }

    const products: Array<[string, string, string, string, number]> = [
      [IDS.espresso, IDS.merchantA, 'ESP-001', 'Espresso', 350],
      [IDS.latte, IDS.merchantA, 'LAT-001', 'Caffe Latte', 475],
      [IDS.croissant, IDS.merchantA, 'CRO-001', 'Butter Croissant', 325],
      [IDS.muffin, IDS.merchantA, 'MUF-001', 'Blueberry Muffin', 299],
      [IDS.burger, IDS.merchantB, 'BRG-001', 'Classic Burger', 899],
      [IDS.fries, IDS.merchantB, 'FRY-001', 'Fries', 349],
      [IDS.soda, IDS.merchantB, 'SOD-001', 'Soda', 199],
    ];
    for (const [id, merchantId, sku, name, price] of products) {
      await manager.query(
        `INSERT INTO products (id, merchant_id, sku, name, price_cents) VALUES ($1, $2, $3, $4, $5)`,
        [id, merchantId, sku, name, price],
      );
    }

    const inventory: Array<[string, string, string, number]> = [
      [IDS.store1, IDS.espresso, IDS.merchantA, 100],
      [IDS.store1, IDS.latte, IDS.merchantA, 50],
      [IDS.store1, IDS.croissant, IDS.merchantA, 5],
      [IDS.store1, IDS.muffin, IDS.merchantA, 20],
      [IDS.store2, IDS.espresso, IDS.merchantA, 40],
      [IDS.store2, IDS.latte, IDS.merchantA, 30],
      [IDS.store2, IDS.croissant, IDS.merchantA, 12],
      [IDS.store3, IDS.burger, IDS.merchantB, 25],
      [IDS.store3, IDS.fries, IDS.merchantB, 60],
      [IDS.store3, IDS.soda, IDS.merchantB, 80],
    ];
    for (const [storeId, productId, merchantId, quantity] of inventory) {
      await manager.query(
        `INSERT INTO inventory (store_id, product_id, merchant_id, quantity) VALUES ($1, $2, $3, $4)`,
        [storeId, productId, merchantId, quantity],
      );
    }
  });
}
