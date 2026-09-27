import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CLAIM_ANALYZER } from '../claims/claim-analyzer';
import { FallbackAnalyzer } from '../claims/fallback-analyzer';
import { LlmAnalyzer } from '../claims/llm-analyzer';
import { RuleBasedAnalyzer } from '../claims/rule-based-analyzer';
import { DatabaseModule } from '../database/database.module';
import { AdminController } from './admin.controller';
import { RefundsController } from './refunds.controller';
import { RefundsService } from './refunds.service';
import { LlmReplyGenerator } from './llm-reply-generator';
import { ReplyComposer } from './reply-composer';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [RefundsController, AdminController],
  providers: [
    RefundsService,
    ReplyComposer,
    LlmReplyGenerator,
    RuleBasedAnalyzer,
    LlmAnalyzer,
    FallbackAnalyzer,
    { provide: CLAIM_ANALYZER, useExisting: FallbackAnalyzer },
  ],
})
export class RefundsModule {}
