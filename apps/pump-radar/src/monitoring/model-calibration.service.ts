import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_MODEL_CONFIG, type ModelConfig } from '@repo/scoring-core';

export interface ModelConfigDto {
  version: string;
  weights: ModelConfig['weights'];
  thresholds: ModelConfig['thresholds'];
  cooldownDays: number;
  active: boolean;
  createdAt: string;
}

export interface AbComparisonDto {
  versionA: string;
  versionB: string;
  a: { total: number; hits: number; precision: number };
  b: { total: number; hits: number; precision: number };
  winner: string;         // "A" | "B" | "tie"
  liftDelta: number;      // b.precision - a.precision
}

export interface CreateModelConfigInput {
  version: string;
  weights?: Partial<ModelConfig['weights']>;
  thresholds?: Partial<ModelConfig['thresholds']>;
  cooldownDays?: number;
}

@Injectable()
export class ModelCalibrationService {
  constructor(private readonly prisma: PrismaService) {}

  async listConfigs(): Promise<ModelConfigDto[]> {
    const rows = await this.prisma.modelConfig.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(this.toDto);
  }

  /**
   * Create a new ModelConfig version.
   * Merges provided weights/thresholds with defaults so partial overrides work.
   */
  async createConfig(input: CreateModelConfigInput): Promise<ModelConfigDto> {
    const existing = await this.prisma.modelConfig.findUnique({
      where: { version: input.version },
    });
    if (existing) {
      throw new RpcException({ statusCode: HttpStatus.CONFLICT, message: `Version ${input.version} already exists` });
    }

    const weights = { ...DEFAULT_MODEL_CONFIG.weights, ...(input.weights ?? {}) };
    const thresholds = { ...DEFAULT_MODEL_CONFIG.thresholds, ...(input.thresholds ?? {}) };

    const row = await this.prisma.modelConfig.create({
      data: {
        version: input.version,
        weights,
        thresholds,
        cooldownDays: input.cooldownDays ?? DEFAULT_MODEL_CONFIG.cooldownDays,
        active: false,
      },
    });
    return this.toDto(row);
  }

  /**
   * Activate a version: sets it active=true, all others active=false.
   * Returns the newly activated config.
   */
  async activateConfig(version: string): Promise<ModelConfigDto> {
    const target = await this.prisma.modelConfig.findUnique({ where: { version } });
    if (!target) {
      throw new RpcException({ statusCode: HttpStatus.NOT_FOUND, message: `Version ${version} not found` });
    }

    // Deactivate all, then activate target
    await this.prisma.modelConfig.updateMany({ where: {}, data: { active: false } });
    const updated = await this.prisma.modelConfig.update({
      where: { version },
      data: { active: true },
    });
    return this.toDto(updated);
  }

  /**
   * A/B comparison: compare precision of signals scored by versionA vs versionB.
   * Uses the `modelVersion` field on the Score table to join to Signal via date+symbol.
   */
  async compareVersions(versionA: string, versionB: string): Promise<AbComparisonDto> {
    const precisionFor = async (version: string) => {
      // Find all signals for symbols that were scored on this model version
      const scoredSymbolDates = await this.prisma.score.findMany({
        where: { modelVersion: version },
        select: { symbol: true, date: true },
        distinct: ['symbol', 'date'],
      });

      if (scoredSymbolDates.length === 0) return { total: 0, hits: 0, precision: 0 };

      // Signals fired for these symbol-dates within 1 day of scoring
      let total = 0;
      let hits = 0;
      for (const { symbol, date } of scoredSymbolDates) {
        const signals = await this.prisma.signal.findMany({
          where: {
            symbol,
            firedAt: {
              gte: new Date(date.getTime()),
              lt: new Date(date.getTime() + 2 * 86_400_000),
            },
            outcome: { not: null },
          },
          select: { outcome: true },
        });
        total += signals.length;
        hits += signals.filter((s) => s.outcome === 'hit').length;
      }

      return { total, hits, precision: total > 0 ? hits / total : 0 };
    };

    const [a, b] = await Promise.all([precisionFor(versionA), precisionFor(versionB)]);
    const liftDelta = b.precision - a.precision;
    const winner = liftDelta > 0.01 ? 'B' : liftDelta < -0.01 ? 'A' : 'tie';

    return { versionA, versionB, a, b, winner, liftDelta };
  }

  private toDto(row: any): ModelConfigDto {
    return {
      version: row.version,
      weights: row.weights as ModelConfig['weights'],
      thresholds: row.thresholds as ModelConfig['thresholds'],
      cooldownDays: row.cooldownDays,
      active: row.active,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    };
  }
}
