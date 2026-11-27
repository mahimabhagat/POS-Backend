import { Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { AuthUser } from '../common/types/auth-user';
import { ProductsRepository } from '../products/products.repository';
import { InventoryRepository } from './inventory.repository';

export interface InventoryView {
  storeId: string;
  productId: string;
  sku: string;
  name: string;
  priceCents: number;
  isActive: boolean;
  quantity: number;
  updatedAt: Date;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly inventory: InventoryRepository,
    private readonly products: ProductsRepository,
  ) {}

  async list(user: AuthUser, storeId: string): Promise<InventoryView[]> {
    const rows = await this.inventory.listForStore(storeId, user.merchantId);
    return rows.map((row) => ({
      storeId: row.storeId,
      productId: row.productId,
      sku: row.product!.sku,
      name: row.product!.name,
      priceCents: row.product!.priceCents,
      isActive: row.product!.isActive,
      quantity: row.quantity,
      updatedAt: row.updatedAt,
    }));
  }

  async setQuantity(user: AuthUser, storeId: string, productId: string, quantity: number) {
    await this.ensureProductExists(user, productId);
    const newQuantity = await this.inventory.upsertQuantity(
      user.merchantId,
      storeId,
      productId,
      quantity,
    );
    return { storeId, productId, quantity: newQuantity };
  }

  async adjust(user: AuthUser, storeId: string, productId: string, delta: number) {
    await this.ensureProductExists(user, productId);
    const newQuantity = await this.inventory.adjust(storeId, productId, delta);
    if (newQuantity === null) {
      const current = await this.inventory.getQuantity(storeId, productId);
      if (current === null) {
        throw AppException.notFound(
          ErrorCode.INVENTORY_NOT_FOUND,
          'Product is not stocked in this store',
        );
      }
      throw AppException.conflict(ErrorCode.INSUFFICIENT_STOCK, 'Adjustment would make stock negative', {
        productId,
        available: current,
        delta,
      });
    }
    return { storeId, productId, quantity: newQuantity };
  }

  private async ensureProductExists(user: AuthUser, productId: string): Promise<void> {
    const product = await this.products.findByIdForMerchant(productId, user.merchantId);
    if (!product) throw AppException.notFound(ErrorCode.PRODUCT_NOT_FOUND, 'Product not found');
  }
}
