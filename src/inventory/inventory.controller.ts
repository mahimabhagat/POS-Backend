import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types/auth-user';
import { Role } from '../common/types/role.enum';
import { StoreAccessGuard } from '../tenancy/store-access.guard';
import { AdjustInventoryDto, SetInventoryDto } from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('stores/:storeId/inventory')
@UseGuards(StoreAccessGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.inventory.list(user, storeId);
  }

  @Put(':productId')
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER)
  set(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SetInventoryDto,
  ) {
    return this.inventory.setQuantity(user, storeId, productId, dto.quantity);
  }

  @Post(':productId/adjustments')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER)
  adjust(
    @CurrentUser() user: AuthUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: AdjustInventoryDto,
  ) {
    return this.inventory.adjust(user, storeId, productId, dto.delta);
  }
}
