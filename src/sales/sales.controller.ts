import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { IdempotencyKey } from '../common/decorators/idempotency-key.decorator';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { AuthUser } from '../common/types/auth-user';
import { StoreAccessGuard } from '../tenancy/store-access.guard';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ListSalesQuery } from './dto/list-sales.query';
import { SaleStatus } from './entities/sale.entity';
import { SaleView, toSaleView } from './sale.view';
import { SalesService } from './sales.service';

@Controller('stores/:storeId/sales')
@UseGuards(StoreAccessGuard)
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Body() dto: CreateSaleDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SaleView> {
    const { sale, replayed } = await this.sales.createSale(user, storeId, idempotencyKey, dto);
    const view = toSaleView(sale);

    res.setHeader('Idempotency-Key', idempotencyKey);
    if (replayed) res.setHeader('Idempotent-Replayed', 'true');

    if (sale.status === SaleStatus.FAILED) {
      throw new AppException(HttpStatus.PAYMENT_REQUIRED, ErrorCode.PAYMENT_FAILED, 'Payment was declined', {
        sale: view,
      });
    }

    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return view;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: ListSalesQuery,
  ) {
    const page = await this.sales.listSales(user, storeId, query);
    return { ...page, data: page.data.map(toSaleView) };
  }

  @Get(':saleId')
  async get(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('saleId', ParseUUIDPipe) saleId: string,
  ): Promise<SaleView> {
    return toSaleView(await this.sales.getSale(user, storeId, saleId));
  }
}
