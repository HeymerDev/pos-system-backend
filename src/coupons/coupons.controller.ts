import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { CouponsService } from './coupons.service.js';
import { CreateCouponDto } from './dto/create-coupon.dto.js';
import { UpdateCouponDto } from './dto/update-coupon.dto.js';
import { IdValidationPipe } from '../common/pipes/id-validation-pipe/id-validation-pipe.pipe.js';
import { ResponseMessage } from '../common/decorators/response-message/response-message.decorator.js';

@Controller('coupons')
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  @Post()
  @ResponseMessage('Coupon created successfully')
  create(@Body() createCouponDto: CreateCouponDto) {
    return this.couponsService.create(createCouponDto);
  }

  @Get()
  findAll() {
    return this.couponsService.findAll();
  }

  @Get('validate/:name')
  @ResponseMessage('Coupon is valid')
  validate(@Param('name') name: string) {
    return this.couponsService.findValid(name);
  }

  @Get(':id')
  findOne(@Param('id', IdValidationPipe) id: number) {
    return this.couponsService.findOne(id);
  }

  @Patch(':id')
  @ResponseMessage('Coupon updated successfully')
  update(
    @Param('id', IdValidationPipe) id: number,
    @Body() updateCouponDto: UpdateCouponDto,
  ) {
    return this.couponsService.update(id, updateCouponDto);
  }

  @Delete(':id')
  @ResponseMessage('Coupon deleted successfully')
  remove(@Param('id', IdValidationPipe) id: number) {
    return this.couponsService.remove(id);
  }
}
