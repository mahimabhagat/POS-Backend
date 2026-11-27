import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { MockPaymentOutcome } from '../config/configuration';
import {
  ChargeRequest,
  ChargeResult,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
} from './payment-provider.interface';

export const MOCK_DECLINE_TOKEN = 'tok_fail';
export const MOCK_SUCCESS_TOKEN = 'tok_success';

export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  private readonly logger = new Logger(MockPaymentProvider.name);
  private readonly chargesByReference = new Map<string, ChargeResult>();

  constructor(
    private readonly outcome: MockPaymentOutcome = 'AUTO',
    private readonly latencyMs = 0,
  ) {}

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    const previous = this.chargesByReference.get(request.reference);
    if (previous) return previous;

    if (this.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    }

    const providerReference = `mock_ch_${randomUUID()}`;
    const result: ChargeResult = this.shouldSucceed(request)
      ? { status: PaymentStatus.SUCCEEDED, providerReference }
      : { status: PaymentStatus.FAILED, providerReference, failureReason: 'CARD_DECLINED' };

    this.chargesByReference.set(request.reference, result);
    this.logger.debug(
      `charge ${request.reference} ${request.amountCents} ${request.currency} -> ${result.status}`,
    );
    return result;
  }

  private shouldSucceed(request: ChargeRequest): boolean {
    if (this.outcome === 'SUCCESS') return true;
    if (this.outcome === 'FAILED') return false;
    return !(request.method === PaymentMethod.CARD && request.token === MOCK_DECLINE_TOKEN);
  }
}
