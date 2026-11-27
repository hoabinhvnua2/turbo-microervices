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
  winner: string; // "A" | "B" | "tie" | "inconclusive"
  liftDelta: number; // b.precision - a.precision
  // M-5(a): true when either side has < MIN_AB_SAMPLE evaluated signals → the
  // comparison is statistically meaningless and `winner` is "inconclusive".
  inconclusive: boolean;
  note?: string;
}

/**
 * M-5(a): Minimum evaluated signals per side before declaring an A/B winner.
 * Because `Signal` carries no `modelVersion`, we attribute a signal to a version
 * via Score.modelVersion joined by symbol + firedAt window — this is a
 * "historical precision per version" proxy, NOT a true randomized split. With a
 * tiny sample this proxy is noise, so we refuse to pick a winner.
 */
export const MIN_AB_SAMPLE = 10;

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
      throw new RpcException({
        statusCode: HttpStatus.CONFLICT,
        message: `Version ${input.version} already exists`,
      });
    }

    const weights = { ...DEFAULT_MODEL_CONFIG.weights, ...(input.weights ?? {}) };
    const thresholds = { ...DEFAULT_MODEL_CONFIG.thresholds, ...(input.thresholds ?? {}) };

    // Trọng số nhóm phải cộng lại = 1 (± sai số nhỏ) — nếu không, re-normalize trong
    // scoring sẽ lệch ý định cấu hình. Chặn sớm với lỗi rõ ràng.
    const weightSum = Object.values(weights).reduce((s, w) => s + w, 0);
    if (Math.abs(weightSum - 1) > 1e-6) {
      throw new RpcException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: `weights phải cộng lại = 1 (hiện ${weightSum.toFixed(4)})`,
      });
    }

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
      throw new RpcException({
        statusCode: HttpStatus.NOT_FOUND,
        message: `Version ${version} not found`,
      });
    }

    // Deactivate all + activate target trong 1 transaction — tránh cửa sổ không có
    // config active nào (hoặc 2 active) nếu update thứ hai fail.
    const [, updated] = await this.prisma.$transaction([
      this.prisma.modelConfig.updateMany({ where: {}, data: { active: false } }),
      this.prisma.modelConfig.update({ where: { version }, data: { active: true } }),
    ]);
    return this.toDto(updated);
  }

  /**
   * A/B comparison: compare precision of signals attributed to versionA vs versionB.
   *
   * M-5(a): `Signal` has no `modelVersion`, so we attribute a signal to a version
   * by joining Score.modelVersion → Signal on symbol + firedAt window. This is a
   * "historical precision per version" PROXY, not a true randomized A/B split; a
   * signal fired on a symbol-date scored by BOTH versions can count for both.
   * To avoid acting on noise, we return `winner: "inconclusive"` when either side
   * has fewer than MIN_AB_SAMPLE evaluated signals, and surface a `note`.
   * (Full fix = add `modelVersion` to the Signal schema — deferred: migration cost.)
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

      // Gom cửa sổ chấm điểm theo symbol, rồi fetch TẤT CẢ signal của các symbol đó
      // trong 1 query (thay vì N+1 findMany/symbol-date). Mỗi signal đếm 1 lần nếu rơi
      // vào bất kỳ cửa sổ [date, date+2d) nào của symbol tương ứng.
      const windowsBySymbol = new Map<string, number[]>();
      for (const { symbol, date } of scoredSymbolDates) {
        const arr = windowsBySymbol.get(symbol) ?? [];
        arr.push(date.getTime());
        windowsBySymbol.set(symbol, arr);
      }

      const signals = await this.prisma.signal.findMany({
        where: {
          symbol: { in: [...windowsBySymbol.keys()] },
          outcome: { not: null },
        },
        select: { symbol: true, firedAt: true, outcome: true },
      });

      let total = 0;
      let hits = 0;
      for (const s of signals) {
        const windows = windowsBySymbol.get(s.symbol) ?? [];
        const f = s.firedAt.getTime();
        const inWindow = windows.some((d) => f >= d && f < d + 2 * 86_400_000);
        if (!inWindow) continue;
        total += 1;
        if (s.outcome === 'hit') hits += 1;
      }

      return { total, hits, precision: total > 0 ? hits / total : 0 };
    };

    const [a, b] = await Promise.all([precisionFor(versionA), precisionFor(versionB)]);
    const liftDelta = b.precision - a.precision;

    // M-5(a): refuse to declare a winner on a statistically meaningless sample.
    const inconclusive = a.total < MIN_AB_SAMPLE || b.total < MIN_AB_SAMPLE;
    const winner = inconclusive
      ? 'inconclusive'
      : liftDelta > 0.01
        ? 'B'
        : liftDelta < -0.01
          ? 'A'
          : 'tie';

    const note = inconclusive
      ? `Insufficient evaluated signals (need ≥${MIN_AB_SAMPLE}/side; got A=${a.total}, B=${b.total}). ` +
        `Note: this is historical precision per version (Signal has no modelVersion), not a randomized A/B split.`
      : undefined;

    return { versionA, versionB, a, b, winner, liftDelta, inconclusive, note };
  }

  private toDto(row: any): ModelConfigDto {
    return {
      version: row.version,
      weights: row.weights as ModelConfig['weights'],
      thresholds: row.thresholds as ModelConfig['thresholds'],
      cooldownDays: row.cooldownDays,
      active: row.active,
      createdAt:
        row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    };
  }
}
