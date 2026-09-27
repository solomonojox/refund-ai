import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CreateRefundDto } from './dto';
import { RefundsService } from './refunds.service';

@Controller('refunds')
export class RefundsController {
  constructor(private refunds: RefundsService) {}

  /** Customer submits a refund request (order + optional items + free-text message). */
  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: Number(process.env.REFUND_RATE_LIMIT ?? 10), ttl: 60_000 } })
  submit(@Body() dto: CreateRefundDto) {
    return this.refunds.submit(dto);
  }
}
