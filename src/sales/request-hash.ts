import { createHash } from 'crypto';
import { CreateSaleDto } from './dto/create-sale.dto';

export interface NormalisedLine {
  productId: string;
  quantity: number;
}

export function normaliseLines(dto: CreateSaleDto): NormalisedLine[] {
  const quantities = new Map<string, number>();
  for (const item of dto.items) {
    const id = item.productId.toLowerCase();
    quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
  }
  // sorted so every sale locks inventory rows in the same order (avoids deadlocks)
  return [...quantities.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0));
}

export function hashSaleRequest(lines: NormalisedLine[], dto: CreateSaleDto): string {
  const canonical = JSON.stringify({
    items: lines.map((line) => [line.productId, line.quantity]),
    payment: { method: dto.payment.method, token: dto.payment.token ?? null },
  });
  return createHash('sha256').update(canonical).digest('hex');
}
