import { Module } from '@nestjs/common';
import { StoreAccessGuard } from './store-access.guard';
import { StoresController } from './stores.controller';
import { StoresRepository } from './stores.repository';
import { StoresService } from './stores.service';

@Module({
  controllers: [StoresController],
  providers: [StoresRepository, StoresService, StoreAccessGuard],
  exports: [StoresRepository, StoreAccessGuard],
})
export class TenancyModule {}
