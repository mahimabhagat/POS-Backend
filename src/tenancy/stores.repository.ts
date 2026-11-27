import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Store } from './entities/store.entity';

@Injectable()
export class StoresRepository {
  constructor(private readonly dataSource: DataSource) {}

  findByIdForMerchant(
    storeId: string,
    merchantId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Store | null> {
    return manager.getRepository(Store).findOne({
      where: { id: storeId, merchantId },
      relations: { merchant: true },
    });
  }

  listForMerchant(merchantId: string): Promise<Store[]> {
    return this.dataSource.getRepository(Store).find({
      where: { merchantId },
      order: { code: 'ASC' },
    });
  }
}
