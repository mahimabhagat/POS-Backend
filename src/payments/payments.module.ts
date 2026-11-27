import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { MockPaymentProvider } from './mock-payment.provider';
import { PAYMENT_PROVIDER, PaymentProvider } from './payment-provider.interface';
import { PaymentsRepository } from './payments.repository';

@Module({
  providers: [
    PaymentsRepository,
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>): PaymentProvider => {
        const payment = config.get('payment', { infer: true });
        switch (payment.provider) {
          case 'mock':
          default:
            return new MockPaymentProvider(payment.mockOutcome, payment.mockLatencyMs);
        }
      },
    },
  ],
  exports: [PAYMENT_PROVIDER, PaymentsRepository],
})
export class PaymentsModule {}
