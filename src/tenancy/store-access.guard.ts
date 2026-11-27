import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../common/types/role.enum';
import { StoresRepository } from './stores.repository';

@Injectable()
export class StoreAccessGuard implements CanActivate {
  constructor(private readonly stores: StoresRepository) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user: AuthUser = req.user;
    const storeId: string | undefined = req.params.storeId;
    if (!storeId) return true;

    if (!isUUID(storeId)) {
      throw AppException.badRequest(ErrorCode.VALIDATION_ERROR, 'storeId must be a UUID');
    }

    // 404 rather than 403 for another merchant's store, so we don't leak that it exists
    const store = await this.stores.findByIdForMerchant(storeId, user.merchantId);
    if (!store) {
      throw AppException.notFound(ErrorCode.STORE_NOT_FOUND, 'Store not found');
    }
    if (user.role !== Role.MERCHANT_ADMIN && user.storeId !== store.id) {
      throw AppException.forbidden(
        ErrorCode.STORE_ACCESS_DENIED,
        'You are not assigned to this store',
      );
    }

    req.store = store;
    return true;
  }
}
