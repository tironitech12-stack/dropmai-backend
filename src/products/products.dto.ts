import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * Import request. Only what the seller decides is accepted: which supplier
 * product, how to price it and whether to publish. Cost, stock, title, images
 * and description are always read from the supplier (extra fields are stripped
 * by the global whitelist ValidationPipe).
 */
export class ImportProductDto {
  @IsOptional() @IsString() @MaxLength(120) @Transform(trim) externalId?: string;
  @IsOptional() @IsString() @MaxLength(120) @Transform(trim) productId?: string;
  @IsOptional() @IsIn(['markup', 'fixed']) priceMode?: 'markup' | 'fixed';
  @IsOptional() @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(1_000_000)
  sellPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(10_000)
  markupPercent?: number;
  @IsOptional() @IsBoolean() publishedOnSite?: boolean;
}

/** Per-store customization. Supplier data (cost, stock, SKU) is not editable here. */
export class EditListingDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(200) @Transform(trim)
  title?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(5000)
  description?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '')
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(2000) @Transform(trim)
  imageUrl?: string | null;
  @IsOptional() @IsIn(['markup', 'fixed']) priceMode?: 'markup' | 'fixed';
  @IsOptional() @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(1_000_000)
  sellPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(10_000)
  markupPercent?: number;
  @IsOptional() @IsBoolean() publishedOnSite?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ListProductsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['all', 'published', 'draft', 'inactive']) status?: 'all' | 'published' | 'draft' | 'inactive';
}
