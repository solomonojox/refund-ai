import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { SeedService } from '../database/seed.service';
import { AdminGuard } from '../auth/admin.guard';
import { ResolveRefundDto } from './dto';
import { RefundsService } from './refunds.service';

@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private refunds: RefundsService, private seed: SeedService) {}

  @Get('refunds')
  list(
    @Query('decision') decision?: string,
    @Query('status') status?: string,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.refunds.list({ decision, status }, Math.max(page ?? 1, 1), Math.min(Math.max(limit ?? 25, 1), 100));
  }

  @Get('refunds/:requestId')
  get(@Param('requestId') requestId: string) {
    return this.refunds.get(requestId);
  }

  @Post('refunds/:requestId/resolve')
  @HttpCode(200)
  resolve(@Param('requestId') requestId: string, @Body() dto: ResolveRefundDto, @Req() req: { admin: { email: string } }) {
    return this.refunds.resolve(requestId, dto, req.admin.email);
  }

  @Get('stats')
  stats() {
    return this.refunds.stats();
  }

  /** Demo helper: wipe refund history and restore the seed data. */
  @Post('reset')
  @HttpCode(200)
  reset() {
    return this.seed.reset();
  }
}
