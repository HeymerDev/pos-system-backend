import {
  Column,
  DeleteDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TransactionContent } from './transaction-content.entity.js';

@Entity()
export class Transaction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column('decimal', { precision: 10, scale: 2 })
  total: number;

  // Copied from the coupon, so editing or deleting it doesn't change past sales
  @Column({ type: 'varchar', length: 30, nullable: true })
  coupon: string | null;

  @Column({ type: 'int', default: 0 })
  discountPercentage: number;

  // Amount already subtracted from total
  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  discount: number;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP(6)' })
  transactionDate: Date;

  @OneToMany(() => TransactionContent, (content) => content.transaction, {
    cascade: true,
  })
  contents: TransactionContent[];

  @DeleteDateColumn({ select: false })
  deletedAt?: Date;
}
