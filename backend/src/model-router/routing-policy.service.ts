import { BadRequestException, Injectable } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { DatabaseService } from '../database/database.service';
import { AgentsService } from '../agents/agents.service';

export class RoutingPolicyDto {
  @IsIn(['GPT', 'GEMINI'])
  primary!: 'GPT' | 'GEMINI';

  @IsOptional()
  @IsString()
  @MaxLength(150)
  primaryModelId?: string | null;

  @IsOptional()
  @IsIn(['GPT', 'GEMINI'])
  fallback?: 'GPT' | 'GEMINI' | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  fallbackModelId?: string | null;
}

@Injectable()
export class RoutingPolicyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly agents: AgentsService,
  ) {}

  async get() {
    return (await this.db.modelRoutingPolicy.findUnique({ where: { id: 'owner' } })) ?? {
      id: 'owner',
      primary: 'GEMINI' as const,
      primaryModelId: null,
      fallback: 'GPT' as const,
      fallbackModelId: null,
    };
  }

  async update(dto: RoutingPolicyDto) {
    if (dto.primary === dto.fallback) {
      throw new BadRequestException('Primary and fallback providers must differ');
    }

    const primaryModelId = await this.agents.validateModel({
      model: dto.primary,
      modelId: dto.primaryModelId,
    });
    const fallbackModelId = dto.fallback
      ? await this.agents.validateModel({ model: dto.fallback, modelId: dto.fallbackModelId })
      : null;

    const data = {
      primary: dto.primary,
      primaryModelId,
      fallback: dto.fallback ?? null,
      fallbackModelId,
    };

    return this.db.modelRoutingPolicy.upsert({
      where: { id: 'owner' },
      create: { id: 'owner', ...data },
      update: data,
    });
  }
}
