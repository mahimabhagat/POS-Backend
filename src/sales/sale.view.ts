import { Sale, SaleStatus } from './entities/sale.entity';

export interface SaleView {
  id: string;
  merchantId: string;
  storeId: string;
  cashierId: string;
  status: SaleStatus;
  currency: string;
  totalCents: number;
  failureReason: string | null;
  createdAt: Date;
  completedAt: Date | null;
  items: Array<{
    productId: string;
    sku: string;
    name: string;
    unitPriceCents: number;
    quantity: number;
    lineTotalCents: number;
  }>;
  payment: {
    provider: string;
    method: string;
    status: string;
    providerReference: string | null;
    amountCents: number;
    failureReason: string | null;
  } | null;
}

export function toSaleView(sale: Sale): SaleView {
  return {
    id: sale.id,
    merchantId: sale.merchantId,
    storeId: sale.storeId,
    cashierId: sale.cashierId,
    status: sale.status,
    currency: sale.currency,
    totalCents: sale.totalCents,
    failureReason: sale.failureReason,
    createdAt: sale.createdAt,
    completedAt: sale.completedAt,
    items: (sale.items ?? [])
      .slice()
      .sort((a, b) => a.sku.localeCompare(b.sku))
      .map((item) => ({
        productId: item.productId,
        sku: item.sku,
        name: item.productName,
        unitPriceCents: item.unitPriceCents,
        quantity: item.quantity,
        lineTotalCents: item.lineTotalCents,
      })),
    payment: sale.payment
      ? {
          provider: sale.payment.provider,
          method: sale.payment.method,
          status: sale.payment.status,
          providerReference: sale.payment.providerReference,
          amountCents: sale.payment.amountCents,
          failureReason: sale.payment.failureReason,
        }
      : null,
  };
}
