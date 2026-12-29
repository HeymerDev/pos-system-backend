import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';
import { TransactionContentsDto } from './transaction-content.dto.js';

export class CreateTransactionDto {
  @IsNotEmpty({ message: 'Total is not empty' })
  @IsNumber({}, { message: 'Invalid total' })
  total: number;

  @IsOptional()
  @IsString({ message: 'Invalid coupon' })
  coupon?: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Contents is not empty' })
  @ValidateNested()
  @Type(() => TransactionContentsDto)
  contents: TransactionContentsDto[];
}
