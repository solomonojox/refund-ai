import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiProvider } from './gemini.provider';
import { LLM_CLIENT } from './llm.types';

@Global()
@Module({
  providers: [
    {
      provide: LLM_CLIENT,
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => {
        const log = new Logger('LlmModule');
        const provider = cfg.get<string>('LLM_PROVIDER', 'gemini');
        const apiKey = (cfg.get<string>('GEMINI_API_KEY', '') ?? '').trim();
        if (provider !== 'gemini') {
          log.warn(`LLM_PROVIDER="${provider}" is not supported (only "gemini"); running rules-only`);
          return null;
        }
        if (!apiKey) {
          log.warn('GEMINI_API_KEY is not set: running in rules-only mode (keyword classifier + template replies)');
          return null;
        }
        const model = cfg.get<string>('LLM_MODEL', 'gemini-3.8-flash');
        log.log(`Gemini enabled (model: ${model})`);
        return new GeminiProvider({
          apiKey,
          model,
          baseUrl: cfg.get<string>('GEMINI_BASE_URL') || undefined,
          timeoutMs: Number(cfg.get('LLM_TIMEOUT_MS', 20000)),
          maxRetries: Number(cfg.get('LLM_MAX_RETRIES', 2)),
          thinkingLevel: cfg.get<string>('LLM_THINKING_LEVEL') || undefined,
          breakerThreshold: Number(cfg.get('LLM_BREAKER_THRESHOLD', 3)),
          breakerCooldownMs: Number(cfg.get('LLM_BREAKER_COOLDOWN_MS', 30000)),
        });
      },
    },
  ],
  exports: [LLM_CLIENT],
})
export class LlmModule {}
