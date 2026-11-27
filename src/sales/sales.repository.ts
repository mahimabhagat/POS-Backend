import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { SaleItem } from './entities/sale-item.entity';
import { Sale, SaleStatus } from './entities/sale.entity';

export const SALE_IDEMPOTENCY_CONSTRAINT = 'uq_sales_store_idempotency_key';

@Injectable()
export class SalesRepository {
  constructor(private readonly dataSource: DataSource) {}

  findByIdempotencyKey(storeId: string, idempotencyKey: string): Promise<Sale | null> {
    return this.dataSource.getRepository(Sale).findOne({
      where: { storeId, idempotencyKey },
      relations: { items: true, payment: true },
    });
  }

  findByIdScoped(saleId: string, storeId: string, merchantId: string): Promise<Sale | null> {
    return this.dataSource.getRepository(Sale).findOne({
      where: { id: saleId, storeId, merchantId },
      relations: { items: true, payment: true },
    });
  }

  listForStore(
    storeId: string,
    merchantId: string,
    opts: { status?: SaleStatus; limit: number; offset: number },
  ): Promise<[Sale[], number]> {
    return this.dataSource.getRepository(Sale).findAndCount({
      where: { storeId, merchantId, ...(opts.status ? { status: opts.status } : {}) },
      relations: { items: true, payment: true },
      order: { createdAt: 'DESC' },
      take: opts.limit,
      skip: opts.offset,
    });
  }

  insertPending(
    manager: EntityManager,
    data: Pick<
      Sale,
      | 'merchantId'
      | 'storeId'
      | 'cashierId'
      | 'idempotencyKey'
      | 'requestHash'
      | 'currency'
      | 'totalCents'
    >,
  ): Promise<Sale> {
    const repo = manager.getRepository(Sale);
    return repo.save(repo.create({ ...data, status: SaleStatus.PENDING }));
  }

  async insertItems(manager: EntityManager, items: Array<Omit<SaleItem, 'id' | 'sale'>>) {
    await manager.getRepository(SaleItem).insert(items);
  }

  async markCompleted(manager: EntityManager, saleId: string): Promise<boolean> {
    const result = await manager
      .createQueryBuilder()
      .update(Sale)
      .set({ status: SaleStatus.COMPLETED, completedAt: () => 'now()' })
      .where('id = :saleId AND status = :pending', { saleId, pending: SaleStatus.PENDING })
      .execute();
    return (result.affected ?? 0) > 0;
  }

  async markFailed(manager: EntityManager, saleId: string, reason: string): Promise<boolean> {
    const result = await manager
      .createQueryBuilder()
      .update(Sale)
      .set({ status: SaleStatus.FAILED, failureReason: reason })
      .where('id = :saleId AND status = :pending', { saleId, pending: SaleStatus.PENDING })
      .execute();
    return (result.affected ?? 0) > 0;
  }
}
