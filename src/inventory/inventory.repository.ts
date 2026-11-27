import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { InventoryItem } from './inventory-item.entity';

@Injectable()
export class InventoryRepository {
  constructor(private readonly dataSource: DataSource) {}

  listForStore(storeId: string, merchantId: string): Promise<InventoryItem[]> {
    return this.dataSource
      .getRepository(InventoryItem)
      .createQueryBuilder('inv')
      .innerJoinAndSelect('inv.product', 'product')
      .where('inv.store_id = :storeId AND inv.merchant_id = :merchantId', { storeId, merchantId })
      .orderBy('product.name', 'ASC')
      .getMany();
  }

  async getQuantity(
    storeId: string,
    productId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<number | null> {
    const row = await manager.getRepository(InventoryItem).findOne({
      where: { storeId, productId },
      select: { quantity: true, storeId: true, productId: true },
    });
    return row ? row.quantity : null;
  }

  async upsertQuantity(
    merchantId: string,
    storeId: string,
    productId: string,
    quantity: number,
  ): Promise<number> {
    const rows: Array<{ quantity: number }> = await this.dataSource.query(
      `INSERT INTO inventory (store_id, product_id, merchant_id, quantity)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (store_id, product_id)
       DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()
       RETURNING quantity`,
      [storeId, productId, merchantId, quantity],
    );
    return rows[0].quantity;
  }

  async decrementIfAvailable(
    manager: EntityManager,
    storeId: string,
    productId: string,
    quantity: number,
  ): Promise<number | null> {
    return this.applyDelta(manager, storeId, productId, -quantity);
  }

  async increment(
    manager: EntityManager,
    storeId: string,
    productId: string,
    quantity: number,
  ): Promise<void> {
    await this.applyDelta(manager, storeId, productId, quantity);
  }

  adjust(storeId: string, productId: string, delta: number): Promise<number | null> {
    return this.applyDelta(this.dataSource.manager, storeId, productId, delta);
  }

  private async applyDelta(
    manager: EntityManager,
    storeId: string,
    productId: string,
    delta: number,
  ): Promise<number | null> {
    // Check and update in a single statement so two terminals can't both read the
    // same stock and oversell. Returns null when the row is missing or would go negative.
    const result = await manager
      .createQueryBuilder()
      .update(InventoryItem)
      .set({ quantity: () => 'quantity + :delta' })
      .where('store_id = :storeId AND product_id = :productId', { storeId, productId })
      .andWhere('quantity + :delta >= 0')
      .setParameter('delta', delta)
      .returning(['quantity'])
      .execute();

    const rows = result.raw as Array<{ quantity: number }>;
    return rows.length ? rows[0].quantity : null;
  }
}
