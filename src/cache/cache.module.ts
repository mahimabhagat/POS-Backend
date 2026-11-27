import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { CACHE_STORE } from './cache-store.interface';
import { CacheService } from './cache.service';
import { RedisCacheStore } from './redis-cache.store';

@Global()
@Module({
  providers: [
    {
      provide: CACHE_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const redis = config.get('redis', { infer: true });
        return new RedisCacheStore(redis.url, redis.keyPrefix);
      },
    },
    CacheService,
  ],
  exports: [CacheService],
})
export class CacheModule {}
