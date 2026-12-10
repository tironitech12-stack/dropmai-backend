import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

export class CreateCouponDto {
  @IsString() @Matches(/^[A-Z0-9_-]{3,32}$/, { message: 'Código: 3 a 32 letras, números, - ou _' }) @Transform(upper)
  code!: string;
  @IsIn(['PERCENT', 'FIXED']) type!: 'PERCENT' | 'FIXED';
  @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0.01) @Max(1_000_000)
  value!: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsNumber() @Min(0) @Max(1_000_000)
  minSubtotal?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  maxUses?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() startsAt?: Date | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() expiresAt?: Date | null;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class UpdateCouponDto {
  @IsOptional() @IsIn(['PERCENT', 'FIXED']) type?: 'PERCENT' | 'FIXED';
  @IsOptional() @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0.01) @Max(1_000_000)
  value?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsNumber() @Min(0) @Max(1_000_000)
  minSubtotal?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  maxUses?: number | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() startsAt?: Date | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() expiresAt?: Date | null;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class CheckCouponDto {
  @IsString() @MaxLength(40) @Transform(upper) code!: string;
  @IsString() @MaxLength(60) storeProductId!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) quantity!: number;
}
