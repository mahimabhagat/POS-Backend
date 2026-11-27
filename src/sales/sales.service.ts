import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { isUniqueViolation } from '../common/errors/postgres-errors';
import { AuthUser } from '../common/types/auth-user';
import { InventoryRepository } from '../inventory/inventory.repository';
import {
  ChargeResult,
  PAYMENT_PROVIDER,
  PaymentProvider,
  PaymentStatus,
} from '../payments/payment-provider.interface';
import { PaymentsRepository } from '../payments/payments.repository';
import { ProductsRepository } from '../products/products.repository';
import { StoresRepository } from '../tenancy/stores.repository';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ListSalesQuery } from './dto/list-sales.query';
import { SaleItem } from './entities/sale-item.entity';
import { Sale, SaleStatus } from './entities/sale.entity';
import { hashSaleRequest, NormalisedLine, normaliseLines } from './request-hash';
import { SALE_IDEMPOTENCY_CONSTRAINT, SalesRepository } from './sales.repository';

const MAX_SALE_TOTAL_CENTS = 2_147_483_647;

export interface CreateSaleOutcome {
  sale: Sale;
  replayed: boolean;
}

interface Reservation {
  saleId: string;
  totalCents: number;
  currency: string;
  lines: Array<Omit<SaleItem, 'id' | 'sale'>>;
}

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly sales: SalesRepository,
    private readonly products: ProductsRepository,
    private readonly inventory: InventoryRepository,
    private readonly stores: StoresRepository,
    private readonly payments: PaymentsRepository,
    @Inject(PAYMENT_PROVIDER) private readonly paymentProvider: PaymentProvider,
  ) {}

  async createSale(
    user: AuthUser,
    storeId: string,
    idempotencyKey: string,
    dto: CreateSaleDto,
  ): Promise<CreateSaleOutcome> {
    const lines = normaliseLines(dto);
    const requestHash = hashSaleRequest(lines, dto);

    const existing = await this.sales.findByIdempotencyKey(storeId, idempotencyKey);
    if (existing) return this.replay(existing, requestHash);

    let reservation: Reservation;
    try {
      reservation = await this.dataSource.transaction('READ COMMITTED', (manager) =>
        this.reserveStock(manager, user, storeId, idempotencyKey, requestHash, lines),
      );
    } catch (err) {
      // a concurrent request with the same key got there first, so treat this one as a replay
      if (isUniqueViolation(err, SALE_IDEMPOTENCY_CONSTRAINT)) {
        const firstSale = await this.sales.findByIdempotencyKey(storeId, idempotencyKey);
        if (firstSale) return this.replay(firstSale, requestHash);
      }
      throw err;
    }

    // The charge runs outside any transaction on purpose. Holding inventory row locks
    // while we wait on the payment provider would block every other till selling the same item.
    const charge = await this.chargePayment(reservation, dto);

    await this.dataSource.transaction('READ COMMITTED', (manager) =>
      this.finaliseSale(manager, storeId, reservation, dto, charge),
    );

    const sale = await this.sales.findByIdScoped(reservation.saleId, storeId, user.merchantId);
    this.logger.log(
      `sale ${reservation.saleId} store=${storeId} total=${reservation.totalCents} -> ${sale!.status}`,
    );
    return { sale: sale!, replayed: false };
  }

  async getSale(user: AuthUser, storeId: string, saleId: string): Promise<Sale> {
    const sale = await this.sales.findByIdScoped(saleId, storeId, user.merchantId);
    if (!sale) throw AppException.notFound(ErrorCode.SALE_NOT_FOUND, 'Sale not found');
    return sale;
  }

  async listSales(user: AuthUser, storeId: string, query: ListSalesQuery) {
    const [rows, total] = await this.sales.listForStore(storeId, user.merchantId, query);
    return { data: rows, total, limit: query.limit, offset: query.offset };
  }

  private async reserveStock(
    manager: EntityManager,
    user: AuthUser,
    storeId: string,
    idempotencyKey: string,
    requestHash: string,
    lines: NormalisedLine[],
  ): Promise<Reservation> {
    const store = await this.stores.findByIdForMerchant(storeId, user.merchantId, manager);
    if (!store) throw AppException.notFound(ErrorCode.STORE_NOT_FOUND, 'Store not found');

    const productIds = lines.map((line) => line.productId);
    const products = await this.products.findActiveByIdsForMerchant(manager, productIds, user.merchantId);
    const productsById = new Map(products.map((product) => [product.id, product]));
    const missingIds = productIds.filter((id) => !productsById.has(id));
    if (missingIds.length) {
      throw AppException.notFound(ErrorCode.PRODUCT_NOT_FOUND, 'One or more products were not found', {
        productIds: missingIds,
      });
    }

    const saleLines = lines.map((line) => {
      const product = productsById.get(line.productId)!;
      return {
        saleId: '',
        merchantId: user.merchantId,
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        unitPriceCents: product.priceCents,
        quantity: line.quantity,
        lineTotalCents: product.priceCents * line.quantity,
      };
    });
    const totalCents = saleLines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    if (totalCents > MAX_SALE_TOTAL_CENTS) {
      throw AppException.unprocessable(ErrorCode.SALE_TOTAL_TOO_LARGE, 'Sale total is too large');
    }

    const sale = await this.sales.insertPending(manager, {
      merchantId: user.merchantId,
      storeId,
      cashierId: user.userId,
      idempotencyKey,
      requestHash,
      currency: store.merchant!.currency,
      totalCents,
    });

    for (const line of saleLines) {
      const remaining = await this.inventory.decrementIfAvailable(
        manager,
        storeId,
        line.productId,
        line.quantity,
      );
      if (remaining === null) {
        const available = (await this.inventory.getQuantity(storeId, line.productId, manager)) ?? 0;
        throw AppException.conflict(ErrorCode.INSUFFICIENT_STOCK, `Insufficient stock for ${line.sku}`, {
          productId: line.productId,
          sku: line.sku,
          requested: line.quantity,
          available,
        });
      }
    }

    for (const line of saleLines) line.saleId = sale.id;
    await this.sales.insertItems(manager, saleLines);

    return { saleId: sale.id, totalCents, currency: sale.currency, lines: saleLines };
  }

  private async chargePayment(reservation: Reservation, dto: CreateSaleDto): Promise<ChargeResult> {
    try {
      return await this.paymentProvider.charge({
        amountCents: reservation.totalCents,
        currency: reservation.currency,
        method: dto.payment.method,
        token: dto.payment.token,
        reference: reservation.saleId,
      });
    } catch (err) {
      // TODO: a timeout is ambiguous. Ideally leave the sale PENDING and reconcile with the provider later.
      this.logger.error(`payment provider error for sale ${reservation.saleId}`, (err as Error).stack);
      return { status: PaymentStatus.FAILED, providerReference: null, failureReason: 'PROVIDER_ERROR' };
    }
  }

  private async finaliseSale(
    manager: EntityManager,
    storeId: string,
    reservation: Reservation,
    dto: CreateSaleDto,
    charge: ChargeResult,
  ): Promise<void> {
    const failureReason = charge.status === PaymentStatus.FAILED ? charge.failureReason : null;

    await this.payments.record(manager, {
      saleId: reservation.saleId,
      provider: this.paymentProvider.name,
      method: dto.payment.method,
      providerReference: charge.providerReference,
      amountCents: reservation.totalCents,
      currency: reservation.currency,
      status: charge.status,
      failureReason,
    });

    if (charge.status === PaymentStatus.SUCCEEDED) {
      await this.sales.markCompleted(manager, reservation.saleId);
      return;
    }

    // only give the stock back if we were the ones who moved it out of PENDING
    const markedFailed = await this.sales.markFailed(manager, reservation.saleId, `PAYMENT_${failureReason}`);
    if (markedFailed) {
      for (const line of reservation.lines) {
        await this.inventory.increment(manager, storeId, line.productId, line.quantity);
      }
    }
  }

  private replay(existing: Sale, requestHash: string): CreateSaleOutcome {
    if (existing.requestHash !== requestHash) {
      throw AppException.unprocessable(
        ErrorCode.IDEMPOTENCY_KEY_REUSED,
        'This Idempotency-Key was already used for a different request',
        { saleId: existing.id },
      );
    }
    if (existing.status === SaleStatus.PENDING) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.IDEMPOTENT_REQUEST_IN_PROGRESS,
        'The original request with this Idempotency-Key is still being processed; retry shortly',
        { saleId: existing.id },
      );
    }
    return { sale: existing, replayed: true };
  }
}
