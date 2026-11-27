export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export enum PaymentMethod {
  CARD = 'CARD',
  CASH = 'CASH',
}

export enum PaymentStatus {
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
}

export interface ChargeRequest {
  amountCents: number;
  currency: string;
  method: PaymentMethod;
  token?: string;
  reference: string;
}

export type ChargeResult =
  | { status: PaymentStatus.SUCCEEDED; providerReference: string }
  | { status: PaymentStatus.FAILED; providerReference: string | null; failureReason: string };

export interface PaymentProvider {
  readonly name: string;
  charge(request: ChargeRequest): Promise<ChargeResult>;
}
