import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { format } from 'date-fns';
import { Repository } from 'typeorm';
import { CreateCouponDto } from './dto/create-coupon.dto.js';
import { UpdateCouponDto } from './dto/update-coupon.dto.js';
import { Coupon } from './entities/coupon.entity.js';

@Injectable()
export class CouponsService {
  constructor(
    @InjectRepository(Coupon)
    private readonly couponRepository: Repository<Coupon>,
  ) {}

  async create(createCouponDto: CreateCouponDto) {
    const name = createCouponDto.name.toUpperCase();
    await this.ensureNameIsAvailable(name);
    // INSERT ... RETURNING adds deletedAt even with select: false
    const { deletedAt: _deletedAt, ...coupon } =
      await this.couponRepository.save({ ...createCouponDto, name });
    return coupon;
  }

  findAll() {
    return this.couponRepository.find({ order: { id: 'DESC' } });
  }

  async findOne(id: number) {
    const coupon = await this.couponRepository.findOneBy({ id });
    if (!coupon) {
      throw new NotFoundException([`Coupon with ID ${id} not found`]);
    }

    return coupon;
  }

  async findValid(name: string) {
    const code = name.trim().toUpperCase();
    const coupon = await this.couponRepository.findOneBy({ name: code });
    if (!coupon) {
      throw new NotFoundException([`Coupon ${code} not found`]);
    }

    // Both are YYYY-MM-DD, so comparing them as text compares the dates
    if (coupon.expirationDate < format(new Date(), 'yyyy-MM-dd')) {
      throw new BadRequestException([`Coupon ${code} has expired`]);
    }

    return coupon;
  }

  async update(id: number, updateCouponDto: UpdateCouponDto) {
    const coupon = await this.findOne(id);
    Object.assign(coupon, updateCouponDto);
    if (updateCouponDto.name) {
      coupon.name = updateCouponDto.name.toUpperCase();
      await this.ensureNameIsAvailable(coupon.name, id);
    }
    await this.couponRepository.save(coupon);

    return coupon;
  }

  async remove(id: number) {
    const coupon = await this.findOne(id);
    await this.couponRepository.softRemove(coupon);
  }

  private async ensureNameIsAvailable(name: string, currentId?: number) {
    const existing = await this.couponRepository.findOneBy({ name });
    if (existing && existing.id !== currentId) {
      throw new ConflictException([`Coupon ${name} already exists`]);
    }
  }
}
