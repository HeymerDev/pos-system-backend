import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity()
export class Coupon {
  @PrimaryGeneratedColumn()
  id: number;

  // Unique only among active coupons, so a deleted code can be reused
  @Index({ unique: true, where: '"deletedAt" IS NULL' })
  @Column({ type: 'varchar', length: 30 })
  name: string;

  @Column({ type: 'int' })
  percentage: number;

  // Last day the coupon can be used (YYYY-MM-DD)
  @Column({ type: 'date' })
  expirationDate: string;

  @DeleteDateColumn({ select: false })
  deletedAt?: Date;
}
