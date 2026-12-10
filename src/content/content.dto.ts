import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreatePageDto {
  @IsString() @MinLength(2) @MaxLength(120) @Transform(trim) title!: string;
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Endereço: letras minúsculas, números e hífens' })
  @MaxLength(60) slug?: string;
  @IsString() @MinLength(1) @MaxLength(20000) body!: string;
  @IsOptional() @IsBoolean() published?: boolean;
}

export class UpdatePageDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) @Transform(trim) title?: string;
  @IsOptional() @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Endereço: letras minúsculas, números e hífens' })
  @MaxLength(60) slug?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20000) body?: string;
  @IsOptional() @IsBoolean() published?: boolean;
}

export class SubscribeDto {
  @IsEmail() @MaxLength(254) @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) email!: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
