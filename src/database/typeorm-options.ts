import { DataSourceOptions } from 'typeorm';
import { AppConfig } from '../config/configuration';
import { InventoryItem } from '../inventory/inventory-item.entity';
import { Payment } from '../payments/payment.entity';
import { Product } from '../products/product.entity';
import { SaleItem } from '../sales/entities/sale-item.entity';
import { Sale } from '../sales/entities/sale.entity';
import { Merchant } from '../tenancy/entities/merchant.entity';
import { Store } from '../tenancy/entities/store.entity';
import { User } from '../users/user.entity';
import { InitSchema1764150000000 } from './migrations/1764150000000-InitSchema';

export const ENTITIES = [Merchant, Store, User, Product, InventoryItem, Sale, SaleItem, Payment];
export const MIGRATIONS = [InitSchema1764150000000];

export function buildDataSourceOptions(db: AppConfig['database']): DataSourceOptions {
  return {
    type: 'postgres',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.name,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    synchronize: false,
    migrationsRun: false,
    logging: db.logging,
    extra: { max: db.poolSize },
  };
}
