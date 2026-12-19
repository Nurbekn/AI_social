import { Controller, Get } from '@nestjs/common';
import { GeminiService } from './gemini.service';
import { AntigravityService } from './antigravity.service';
import { textQuotaKey } from './model-quota.config';
import { ModelQuotaService } from './model-quota.service';
@Controller('providers')
export class GoogleProvidersController {
  constructor(
    private readonly gemini: GeminiService,
    private readonly antigravity: AntigravityService,
    private readonly quota: ModelQuotaService,
  ) {}
  @Get('gemini/status') geminiStatus() {
    return this.gemini.status();
  }
  @Get('gemini/models') geminiModels() {
    return this.gemini.listModels();
  }
  @Get('gemini/eligible-models') eligibleGeminiModels() {
    return this.gemini.eligibleModels();
  }
  @Get('gemini/usage') async googleUsage() {
    const [usage, models] = await Promise.all([
      this.quota.status(),
      this.gemini.eligibleModels().catch(() => null),
    ]);
    const eligible = new Set(models?.map(textQuotaKey));
    return usage.map(row => ({
      ...row,
      textEligible: models ? eligible.has(row.model) : null,
    }));
  }
  @Get('gemini/engines') engines() {
    const verified = this.gemini.fundingVerified;
    const enabled = (flag: string, allowlist: string, supported: string[]) => {
      const ids = (process.env[allowlist] ?? '').split(',').map(id => id.trim());
      return verified && process.env[flag] === 'true' && supported.some(id => ids.includes(id));
    };
    return [
      { id: 'decision', name: 'Decision Engine', model: 'Gemini Decision 2 / 1', description: 'Yangiliklar va vazifalarni baholash', configured: enabled('ENABLE_GOOGLE_DECISIONS', 'GEMINI_FREE_DECISION_MODELS', ['gemini-decision-2', 'gemini-decision-1']), implemented: true },
      { id: 'embedding', name: 'Memory Engine', model: 'Gemini Embedding 2 / 1', description: 'Ochiq kontentning semantik o‘xshashligi', configured: enabled('ENABLE_GOOGLE_EMBEDDINGS', 'GEMINI_FREE_EMBEDDING_MODELS', ['gemini-embedding-2', 'gemini-embedding-001']), implemented: true },
      { id: 'transcribe', name: 'Transcription Engine', model: 'Gemini Transcribe 1', description: 'Audio va videoni matnga aylantirish', configured: enabled('ENABLE_GOOGLE_TRANSCRIBE', 'GEMINI_FREE_TRANSCRIBE_MODELS', ['gemini-transcribe-1']), implemented: true },
      { id: 'tts', name: 'Voice Engine', model: 'Gemini 3.8 Flash TTS', description: 'Video uchun ovoz generatsiyasi', configured: enabled('ENABLE_GOOGLE_TTS', 'GEMINI_FREE_TTS_MODELS', ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']), implemented: true },
      { id: 'live', name: 'Live Voice', model: 'Gemini 4 Live', description: 'Atlas bilan ovozli muloqot', configured: false, implemented: false },
      { id: 'music', name: 'Music Engine', model: 'Lyria Realtime', description: 'Video uchun original fon musiqasi', configured: false, implemented: false },
      { id: 'antigravity', name: 'External Agent Engine', model: 'Antigravity', description: 'Mustaqil agent vazifalari', configured: false, implemented: false },
    ];
  }
  @Get('antigravity/status') antigravityStatus() {
    return this.antigravity.status();
  }
  @Get('antigravity/models') antigravityModels() {
    return this.antigravity.models();
  }
  @Get('antigravity/quota') antigravityQuota() {
    return this.antigravity.quotaAvailable();
  }
}
