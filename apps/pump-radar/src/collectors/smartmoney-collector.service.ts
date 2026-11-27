import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpError, httpGetJson } from './http';

interface NansenSmartMoneyData {
  smartBuyVolumeUsd?: number | null;
  smartSellVolumeUsd?: number | null;
}

interface NansenResponse {
  data?: NansenSmartMoneyData;
}

/**
 * Smart Money collector — Nansen API (paid, enterprise tier).
 * Tracks on-chain net accumulation/distribution by labeled "smart money" wallets.
 *
 * Set NANSEN_API_KEY env var. Without key, degrades to empty map (no feature stored).
 *
 * Only EVM-traceable coins are queried (TRACEABLE_SYMBOLS).
 * Non-EVM / privacy coins are skipped — model uses neutral score=50 for that feature.
 *
 * Feature: smartMoneyNetflow ∈ [-1, +1].
 *   +1 = 100% smart money buying. -1 = 100% smart money selling.
 *   Computed as: (smartBuy - smartSell) / (smartBuy + smartSell)
 */
@Injectable()
export class SmartMoneyCollectorService {
  private readonly logger = new Logger(SmartMoneyCollectorService.name);
  private static readonly BASE = 'https://api.nansen.ai/api/pro/v1/token/smart-money-flows';

  /**
   * EVM-traceable symbols — Nansen indexes these on Ethereum/L2 chains.
   * Privacy coins and non-EVM L1s are excluded (no meaningful smart money data).
   */
  static readonly TRACEABLE_SYMBOLS = new Set([
    'ETH',
    'LINK',
    'UNI',
    'AAVE',
    'MKR',
    'SNX',
    'CRV',
    'COMP',
    'BAL',
    'GRT',
    'LDO',
    'RPL',
    'ENS',
    '1INCH',
    'YFI',
    'SUSHI',
    'IMX',
    'APE',
    'INJ',
    'PENDLE',
    'ENA',
    'EIGEN',
    'PEPE',
    'SHIB',
    'TURBO',
    'BLUR',
    'LOOKS',
    'MATIC',
    'OP',
    'ARB',
    'WLD',
  ]);

  constructor(private readonly config: ConfigService) {}

  /** Returns true if smart money tracking is possible for this symbol. */
  isTraceable(symbol: string): boolean {
    return SmartMoneyCollectorService.TRACEABLE_SYMBOLS.has(symbol.toUpperCase());
  }

  /**
   * Fetch 7d smart money net flow score for a single EVM token.
   * Returns normalized value ∈ [-1, +1]: positive = net accumulation.
   * Returns null when no API key, not traceable, or API fails.
   */
  async fetchSmartMoneyNetflow(symbol: string): Promise<number | null> {
    const key = this.config.get<string>('NANSEN_API_KEY');
    if (!key) return null;
    if (!this.isTraceable(symbol)) return null;

    try {
      const body = await httpGetJson<NansenResponse>(
        `${SmartMoneyCollectorService.BASE}?symbol=${encodeURIComponent(symbol.toUpperCase())}&window=7d`,
        { headers: { 'n-api-key': key, 'Content-Type': 'application/json' } },
      );

      const d = body.data;
      if (!d) return null;

      const buy = d.smartBuyVolumeUsd ?? 0;
      const sell = d.smartSellVolumeUsd ?? 0;
      const total = buy + sell;
      if (total <= 0 || !isFinite(total)) return null;

      const netflow = (buy - sell) / total;
      return isFinite(netflow) ? Math.max(-1, Math.min(1, netflow)) : null;
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        this.logger.warn(`Nansen ${symbol}: auth error — check NANSEN_API_KEY`);
      } else {
        this.logger.debug(`Nansen ${symbol}: ${(err as Error).message}`);
      }
      return null;
    }
  }

  /**
   * Fetch smart money netflows for a list of symbols.
   * Only queries traceable EVM coins. Returns Map<symbol, netflow_[-1,+1]>.
   */
  async fetchSmartMoneyNetflows(symbols: string[]): Promise<Map<string, number>> {
    const key = this.config.get<string>('NANSEN_API_KEY');
    if (!key) {
      this.logger.debug('NANSEN_API_KEY not set — skipping smart money netflow');
      return new Map();
    }

    const result = new Map<string, number>();
    const traceable = symbols.filter((s) => this.isTraceable(s));
    const skipped = symbols.length - traceable.length;

    for (const sym of traceable) {
      const val = await this.fetchSmartMoneyNetflow(sym);
      if (val !== null) result.set(sym.toUpperCase(), val);
      await new Promise((r) => setTimeout(r, 200));
    }

    this.logger.log(
      `Nansen: ${result.size}/${traceable.length} traceable coins fetched (${skipped} non-EVM skipped)`,
    );
    return result;
  }
}
