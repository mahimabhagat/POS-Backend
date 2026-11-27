import { Injectable } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../common/types/role.enum';
import { Store } from './entities/store.entity';
import { StoresRepository } from './stores.repository';

@Injectable()
export class StoresService {
  constructor(private readonly stores: StoresRepository) {}

  async listAccessible(user: AuthUser): Promise<Store[]> {
    const stores = await this.stores.listForMerchant(user.merchantId);
    return user.role === Role.MERCHANT_ADMIN ? stores : stores.filter((s) => s.id === user.storeId);
  }
}
