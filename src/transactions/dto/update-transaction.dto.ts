import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateTransactionDto } from './create-transaction.dto.js';

// A sale keeps the coupon it was created with
export class UpdateTransactionDto extends PartialType(
  OmitType(CreateTransactionDto, ['coupon']),
) {}
