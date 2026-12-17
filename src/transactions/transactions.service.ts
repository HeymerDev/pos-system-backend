import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Transaction } from './entities/transaction.entity.js';
import { Between, FindManyOptions, Repository } from 'typeorm';
import { TransactionContent } from './entities/transaction-content.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { endOfDay, isValid, parseISO, startOfDay } from 'date-fns';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionRepository: Repository<Transaction>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  async create(createTransactionDto: CreateTransactionDto) {
    await this.productRepository.manager.transaction(async (entityManager) => {
      const transaction = new Transaction();
      const total = createTransactionDto.contents.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0,
      );
      transaction.total = total;
      transaction.contents = [];

      // Lock products in a consistent order so concurrent sales can't deadlock
      const items = [...createTransactionDto.contents].sort(
        (a, b) => a.productId - b.productId,
      );

      for (const contents of items) {
        const product = await entityManager.findOne(Product, {
          where: { id: contents.productId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!product) {
          throw new NotFoundException([
            `Product with ID ${contents.productId} not found`,
          ]);
        }

        if (product.stock < contents.quantity) {
          throw new BadRequestException([
            `Insufficient stock for product with ID ${contents.productId}`,
          ]);
        }

        product.stock -= contents.quantity;
        await entityManager.save(Product, product);

        const transactionContent = new TransactionContent();
        transactionContent.quantity = contents.quantity;
        transactionContent.price = contents.price;
        transactionContent.product = product;
        transaction.contents.push(transactionContent);
      }

      // Transaction.contents has cascade: true, so this also inserts the contents
      await entityManager.save(transaction);
    });
  }

  findAll(transactionDate?: string) {
    const options: FindManyOptions<Transaction> = {
      relations: {
        contents: true,
      },
    };

    if (transactionDate) {
      const date = parseISO(transactionDate);
      if (!isValid(date)) {
        throw new BadRequestException(['Invalid date format']);
      }
      const start = startOfDay(date);
      const end = endOfDay(date);

      options.where = {
        transactionDate: Between(start, end),
      };
    }

    return this.transactionRepository.find(options);
  }

  async findOne(id: number) {
    const transaction = await this.transactionRepository.findOne({
      where: { id },
      relations: {
        contents: true,
      },
      // Old sales must still show products that were soft deleted afterwards
      withDeleted: true,
    });

    if (!transaction) {
      throw new NotFoundException([`Transaction with ID ${id} not found`]);
    }

    return transaction;
  }

  update(id: number, updateTransactionDto: UpdateTransactionDto) {
    return `This action updates a #${id} transaction`;
  }

  remove(id: number) {
    return `This action removes a #${id} transaction`;
  }
}
