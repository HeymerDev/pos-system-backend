import {
  IsInt,
  IsISO8601,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCouponDto {
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message:
      'The name can only contain letters, numbers, hyphens and underscores',
  })
  @MaxLength(30, { message: 'The name cannot be longer than 30 characters' })
  name: string;

  @IsInt({ message: 'The percentage must be an integer' })
  @Min(1, { message: 'The percentage must be at least 1' })
  @Max(100, { message: 'The percentage cannot be greater than 100' })
  percentage: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'The expiration date must have the format YYYY-MM-DD',
  })
  @IsISO8601({ strict: true }, { message: 'The expiration date is invalid' })
  expirationDate: string;
}
