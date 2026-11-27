import { ConfigService } from '@nestjs/config';
import { CacheStore } from '../cache/cache-store.interface';
import { CacheService } from '../cache/cache.service';
import { InMemoryCacheStore } from '../cache/in-memory-cache.store';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../common/types/role.enum';
import { Product } from './product.entity';
import { ProductsRepository } from './products.repository';
import { catalogueCacheKey, ProductsService } from './products.service';

const user: AuthUser = {
  userId: 'u1',
  email: 'a@a.test',
  role: Role.MERCHANT_ADMIN,
  merchantId: 'm1',
  storeId: null,
};

const product = { id: 'p1', merchantId: 'm1', sku: 'S1', name: 'Tea', priceCents: 200 } as Product;

function setup(store: CacheStore) {
  const repo = {
    listForMerchant: jest.fn().mockResolvedValue([product]),
    create: jest.fn().mockResolvedValue({ ...product, id: 'p2' }),
  } as unknown as jest.Mocked<ProductsRepository>;
  const config = { get: () => 60 } as unknown as ConfigService;
  return { repo, service: new ProductsService(repo, new CacheService(store), config as never) };
}

describe('ProductsService catalogue cache (Redis cache-aside)', () => {
  it('hits the database once, then serves from cache', async () => {
    const { repo, service } = setup(new InMemoryCacheStore());
    await service.listCatalogue(user);
    const second = await service.listCatalogue(user);

    expect(repo.listForMerchant).toHaveBeenCalledTimes(1);
    expect(second).toEqual([product]);
  });

  it('caches per merchant (no cross-tenant cache bleed)', async () => {
    const store = new InMemoryCacheStore();
    const { service } = setup(store);
    await service.listCatalogue(user);

    expect(await store.get(catalogueCacheKey('m1'))).not.toBeNull();
    expect(await store.get(catalogueCacheKey('m2'))).toBeNull();
  });

  it('invalidates the merchant catalogue when a product is created', async () => {
    const { repo, service } = setup(new InMemoryCacheStore());
    await service.listCatalogue(user);
    await service.create(user, { sku: 'S2', name: 'Coffee', priceCents: 300 });
    await service.listCatalogue(user);

    expect(repo.listForMerchant).toHaveBeenCalledTimes(2);
  });

  it('falls back to the database when Redis is down (fail-open)', async () => {
    const broken: CacheStore = {
      get: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      set: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      del: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const { repo, service } = setup(broken);

    await expect(service.listCatalogue(user)).resolves.toEqual([product]);
    expect(repo.listForMerchant).toHaveBeenCalledTimes(1);
  });
});
