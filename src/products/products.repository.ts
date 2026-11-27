import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Product } from './product.entity';

@Injectable()
export class ProductsRepository {
  constructor(private readonly dataSource: DataSource) {}

  listForMerchant(merchantId: string): Promise<Product[]> {
    return this.dataSource.getRepository(Product).find({
      where: { merchantId },
      order: { name: 'ASC' },
    });
  }

  findByIdForMerchant(id: string, merchantId: string): Promise<Product | null> {
    return this.dataSource.getRepository(Product).findOne({ where: { id, merchantId } });
  }

  findActiveByIdsForMerchant(
    manager: EntityManager,
    ids: string[],
    merchantId: string,
  ): Promise<Product[]> {
    return manager.getRepository(Product).find({
      where: { id: In(ids), merchantId, isActive: true },
    });
  }

  create(data: Pick<Product, 'merchantId' | 'sku' | 'name' | 'priceCents'> & { isActive?: boolean }) {
    const repo = this.dataSource.getRepository(Product);
    return repo.save(repo.create(data));
  }

  save(product: Product): Promise<Product> {
    return this.dataSource.getRepository(Product).save(product);
  }
}
