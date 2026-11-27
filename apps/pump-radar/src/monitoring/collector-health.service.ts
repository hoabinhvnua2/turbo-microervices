import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { clampWindowDays } from '../scoring/scoring.service';

export interface CollectorHealthReport {
  date: string; // ISO date "YYYY-MM-DD"
  expectedSymbols: number;
  foundSymbols: number;
  coveragePct: number; // foundSymbols / expectedSymbols
  gapSymbols: string[]; // symbols with no feature for this date
  isHealthy: boolean; // coveragePct >= MIN_COVERAGE_PCT
}

/** Minimum fraction of expected symbols that must have at least one feature. */
const MIN_COVERAGE_PCT = 0.8;

@Injectable()
export class CollectorHealthService {
  private readonly logger = new Logger(CollectorHealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Check coverage for a specific ingestion date.
   * A symbol is "covered" if it has ≥1 feature row with eventDate = date.
   *
   * @param date      - The pipeline date to check (day boundary is UTC midnight)
   * @param expected  - Expected symbols for this run
   */
  async checkCoverage(date: Date, expected: string[]): Promise<CollectorHealthReport> {
    const dayStart = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);

    const rows = await this.prisma.feature.findMany({
      where: {
        symbol: { in: expected },
        eventDate: { gte: dayStart, lt: dayEnd },
      },
      distinct: ['symbol'],
      select: { symbol: true },
    });

    const foundSet = new Set(rows.map((r) => r.symbol));
    const gapSymbols = expected.filter((s) => !foundSet.has(s));
    const coveragePct = expected.length > 0 ? foundSet.size / expected.length : 1;
    const isHealthy = coveragePct >= MIN_COVERAGE_PCT;

    const report: CollectorHealthReport = {
      date: dayStart.toISOString().slice(0, 10),
      expectedSymbols: expected.length,
      foundSymbols: foundSet.size,
      coveragePct,
      gapSymbols,
      isHealthy,
    };

    if (!isHealthy) {
      this.logger.warn(
        `Collector health DEGRADED for ${report.date}: ${foundSet.size}/${expected.length} symbols covered (${(coveragePct * 100).toFixed(1)}%). Gaps: ${gapSymbols.slice(0, 5).join(', ')}${gapSymbols.length > 5 ? '…' : ''}`,
      );
    } else {
      this.logger.log(
        `Collector health OK for ${report.date}: ${foundSet.size}/${expected.length} (${(coveragePct * 100).toFixed(1)}%)`,
      );
    }

    return report;
  }

  /**
   * Get health reports for the last N days (one per day).
   * Days with no data at all are reported with foundSymbols=0.
   */
  async getRecentHealth(days = 7, expectedCount = 60): Promise<CollectorHealthReport[]> {
    const results: CollectorHealthReport[] = [];
    const now = new Date();
    // M-2: bound loop so a huge/negative `days` can't DoS (one query per day).
    const safeDays = clampWindowDays(days);

    for (let i = 0; i < safeDays; i++) {
      const date = new Date(now.getTime() - i * 86_400_000);
      const dayStart = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
      );
      const dayEnd = new Date(dayStart.getTime() + 86_400_000);

      const count = await this.prisma.feature.count({
        where: { eventDate: { gte: dayStart, lt: dayEnd } },
      });

      // If zero rows, report as unhealthy with unknown symbols
      if (count === 0) {
        results.push({
          date: dayStart.toISOString().slice(0, 10),
          expectedSymbols: expectedCount,
          foundSymbols: 0,
          coveragePct: 0,
          gapSymbols: [],
          isHealthy: false,
        });
        continue;
      }

      const distinctSymbols = await this.prisma.feature.findMany({
        where: { eventDate: { gte: dayStart, lt: dayEnd } },
        distinct: ['symbol'],
        select: { symbol: true },
      });

      const foundCount = distinctSymbols.length;
      const coveragePct = foundCount / expectedCount;
      results.push({
        date: dayStart.toISOString().slice(0, 10),
        expectedSymbols: expectedCount,
        foundSymbols: foundCount,
        coveragePct,
        gapSymbols: [],
        isHealthy: coveragePct >= MIN_COVERAGE_PCT,
      });
    }

    return results;
  }
}
