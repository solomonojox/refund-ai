import { Controller, Get, Inject } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { LLM_CLIENT, LlmProvider } from './llm/llm.types';

@Controller('health')
export class HealthController {
  constructor(
    @InjectConnection() private readonly conn: Connection,
    @Inject(LLM_CLIENT) private readonly llm: LlmProvider | null,
  ) {}

  @Get()
  check() {
    return {
      status: 'ok',
      mongo: this.conn.readyState === 1 ? 'connected' : 'disconnected',
      llm: this.llm
        ? { mode: 'llm', provider: this.llm.name, model: this.llm.model, circuitOpen: this.llm.status().circuitOpen }
        : { mode: 'rules-only' },
    };
  }
}
