import { IsInt, Max, Min, NotEquals } from 'class-validator';

export class SetInventoryDto {
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity: number;
}

export class AdjustInventoryDto {
  @IsInt()
  @NotEquals(0)
  @Min(-1_000_000)
  @Max(1_000_000)
  delta: number;
}
