import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { isUniqueViolation } from '../common/errors/postgres-errors';
import { AuthUser } from '../common/types/auth-user';
import { AppConfig } from '../config/configuration';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { Product } from './product.entity';
import { ProductsRepository } from './products.repository';

export const catalogueCacheKey = (merchantId: string) => `catalogue:merchant:${merchantId}`;

@Injectable()
export class ProductsService {
  private readonly cacheTtl: number;

  constructor(
    private readonly products: ProductsRepository,
    private readonly cache: CacheService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.cacheTtl = config.get('cache.productsTtlSeconds', { infer: true });
  }

  listCatalogue(user: AuthUser): Promise<Product[]> {
    return this.cache.getOrLoad(catalogueCacheKey(user.merchantId), this.cacheTtl, () =>
      this.products.listForMerchant(user.merchantId),
    );
  }

  async getById(user: AuthUser, id: string): Promise<Product> {
    const product = await this.products.findByIdForMerchant(id, user.merchantId);
    if (!product) throw AppException.notFound(ErrorCode.PRODUCT_NOT_FOUND, 'Product not found');
    return product;
  }

  async create(user: AuthUser, dto: CreateProductDto): Promise<Product> {
    try {
      const product = await this.products.create({ ...dto, merchantId: user.merchantId });
      await this.cache.invalidate(catalogueCacheKey(user.merchantId));
      return product;
    } catch (err) {
      throw this.mapSkuConflict(err, dto.sku);
    }
  }

  async update(user: AuthUser, id: string, dto: UpdateProductDto): Promise<Product> {
    const product = await this.getById(user, id);
    Object.assign(product, dto);
    try {
      const saved = await this.products.save(product);
      await this.cache.invalidate(catalogueCacheKey(user.merchantId));
      return saved;
    } catch (err) {
      throw this.mapSkuConflict(err, dto.sku);
    }
  }

  private mapSkuConflict(err: unknown, sku?: string): unknown {
    return isUniqueViolation(err, 'uq_products_merchant_sku')
      ? AppException.conflict(ErrorCode.SKU_ALREADY_EXISTS, `SKU "${sku}" already exists`)
      : err;
  }
}
