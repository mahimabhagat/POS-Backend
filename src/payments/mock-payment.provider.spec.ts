import { MOCK_DECLINE_TOKEN, MockPaymentProvider } from './mock-payment.provider';
import { PaymentMethod, PaymentStatus } from './payment-provider.interface';

const chargeRequest = (overrides: Partial<Parameters<MockPaymentProvider['charge']>[0]> = {}) => ({
  amountCents: 1000,
  currency: 'USD',
  method: PaymentMethod.CARD,
  reference: 'sale-1',
  ...overrides,
});

describe('MockPaymentProvider', () => {
  it('succeeds for a normal card token', async () => {
    const result = await new MockPaymentProvider().charge(chargeRequest({ token: 'tok_visa' }));
    expect(result.status).toBe(PaymentStatus.SUCCEEDED);
  });

  it('declines the magic decline token', async () => {
    const result = await new MockPaymentProvider().charge(chargeRequest({ token: MOCK_DECLINE_TOKEN }));
    expect(result).toMatchObject({ status: PaymentStatus.FAILED, failureReason: 'CARD_DECLINED' });
  });

  it('can be forced to fail or succeed via config', async () => {
    expect((await new MockPaymentProvider('FAILED').charge(chargeRequest())).status).toBe(PaymentStatus.FAILED);
    expect(
      (await new MockPaymentProvider('SUCCESS').charge(chargeRequest({ token: MOCK_DECLINE_TOKEN }))).status,
    ).toBe(PaymentStatus.SUCCEEDED);
  });

  it('is idempotent per reference, like a real PSP', async () => {
    const provider = new MockPaymentProvider();
    const first = await provider.charge(chargeRequest({ reference: 'sale-42' }));
    const second = await provider.charge(chargeRequest({ reference: 'sale-42' }));
    expect(second).toBe(first);
  });
});
