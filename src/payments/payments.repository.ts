import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Payment } from './payment.entity';

@Injectable()
export class PaymentsRepository {
  record(
    manager: EntityManager,
    data: Omit<Payment, 'id' | 'createdAt' | 'sale'>,
  ): Promise<Payment> {
    const repo = manager.getRepository(Payment);
    return repo.save(repo.create(data));
  }
}
