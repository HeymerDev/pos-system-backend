import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import { TransactionContentsDto } from './dto/transaction-content.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Transaction } from './entities/transaction.entity.js';
import { Between, FindManyOptions, IsNull, Repository } from 'typeorm';
import { TransactionContent } from './entities/transaction-content.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { endOfDay, isValid, parseISO, startOfDay } from 'date-fns';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionRepository: Repository<Transaction>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly couponsService: CouponsService,
  ) {}

  async create(createTransactionDto: CreateTransactionDto) {
    const coupon = createTransactionDto.coupon
      ? await this.couponsService.findValid(createTransactionDto.coupon)
      : null;

    await this.productRepository.manager.transaction(async (entityManager) => {
      const transaction = new Transaction();
      transaction.coupon = coupon?.name ?? null;
      transaction.discountPercentage = coupon?.percentage ?? 0;
      this.applyTotals(transaction, createTransactionDto.contents);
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
      // withDeleted also brings cancelled sales, so they are excluded here
      where: { id, deletedAt: IsNull() },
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

  async update(id: number, updateTransactionDto: UpdateTransactionDto) {
    const { contents } = updateTransactionDto;
    if (!contents) {
      return this.findOne(id);
    }

    await this.transactionRepository.manager.transaction(
      async (entityManager) => {
        // Lock the sale so two edits of the same sale can't overlap
        const transaction = await entityManager.findOne(Transaction, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!transaction) {
          throw new NotFoundException([`Transaction with ID ${id} not found`]);
        }

        const oldContents = await entityManager.find(TransactionContent, {
          where: { transaction: { id } },
          withDeleted: true,
        });

        // Net stock change per product: new quantity minus the quantity already sold
        const changes = new Map<number, number>();
        for (const content of oldContents) {
          const productId = content.product.id;
          changes.set(
            productId,
            (changes.get(productId) ?? 0) - content.quantity,
          );
        }
        for (const item of contents) {
          changes.set(
            item.productId,
            (changes.get(item.productId) ?? 0) + item.quantity,
          );
        }

        // Same lock order as create, so edits and new sales can't deadlock
        const products = new Map<number, Product>();
        const sortedChanges = [...changes].sort(([a], [b]) => a - b);
        for (const [productId, change] of sortedChanges) {
          const product = await entityManager.findOne(Product, {
            where: { id: productId },
            lock: { mode: 'pessimistic_write' },
            // Giving stock back is allowed even if the product was deleted after the sale
            withDeleted: change <= 0,
          });

          if (!product) {
            throw new NotFoundException([
              `Product with ID ${productId} not found`,
            ]);
          }

          if (product.stock < change) {
            throw new BadRequestException([
              `Insufficient stock for product with ID ${productId}`,
            ]);
          }

          if (change !== 0) {
            product.stock -= change;
            await entityManager.save(Product, product);
          }
          products.set(productId, product);
        }

        // delete() instead of remove(): TransactionContent.product has cascade: true,
        // and remove() would cascade to the products themselves
        await entityManager.delete(
          TransactionContent,
          oldContents.map((content) => content.id),
        );

        const newContents = contents.map((item) => {
          const transactionContent = new TransactionContent();
          transactionContent.quantity = item.quantity;
          transactionContent.price = item.price;
          transactionContent.product = products.get(item.productId)!;
          transactionContent.transaction = transaction;
          return transactionContent;
        });
        await entityManager.save(newContents);

        this.applyTotals(transaction, contents);
        await entityManager.save(transaction);
      },
    );

    return this.findOne(id);
  }

  async remove(id: number) {
    await this.transactionRepository.manager.transaction(
      async (entityManager) => {
        // Lock the sale so it can't be edited or cancelled twice at the same time
        const transaction = await entityManager.findOne(Transaction, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!transaction) {
          throw new NotFoundException([`Transaction with ID ${id} not found`]);
        }

        const contents = await entityManager.find(TransactionContent, {
          where: { transaction: { id } },
          withDeleted: true,
        });

        const quantities = new Map<number, number>();
        for (const content of contents) {
          const productId = content.product.id;
          quantities.set(
            productId,
            (quantities.get(productId) ?? 0) + content.quantity,
          );
        }

        // Give the stock back in the same product order as create and update,
        // even for products that were deleted after the sale
        const sortedQuantities = [...quantities].sort(([a], [b]) => a - b);
        for (const [productId, quantity] of sortedQuantities) {
          await entityManager.increment(
            Product,
            { id: productId },
            'stock',
            quantity,
          );
        }

        // Soft delete keeps the sale and its contents as history
        await entityManager.softDelete(Transaction, id);
      },
    );
  }

  private applyTotals(
    transaction: Transaction,
    contents: TransactionContentsDto[],
  ) {
    const subtotal = contents.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    // subtotal * percentage is the discount in cents
    transaction.discount =
      Math.round(subtotal * transaction.discountPercentage) / 100;
    transaction.total = subtotal - transaction.discount;
  }
}
