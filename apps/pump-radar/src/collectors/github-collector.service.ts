import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpError, httpGetJson } from './http';

/** Static map coin symbol → primary GitHub repo (owner/repo). */
export const COIN_REPOS: Record<string, { owner: string; repo: string }> = {
  SOL: { owner: 'solana-labs', repo: 'solana' },
  ADA: { owner: 'input-output-hk', repo: 'cardano-node' },
  DOT: { owner: 'paritytech', repo: 'polkadot-sdk' },
  AVAX: { owner: 'ava-labs', repo: 'avalanchego' },
  MATIC: { owner: '0xPolygon', repo: 'heimdall' },
  POL: { owner: '0xPolygon', repo: 'polygon-edge' },
  LINK: { owner: 'smartcontractkit', repo: 'chainlink' },
  UNI: { owner: 'Uniswap', repo: 'v3-core' },
  AAVE: { owner: 'aave', repo: 'aave-v3-core' },
  ATOM: { owner: 'cosmos', repo: 'cosmos-sdk' },
  NEAR: { owner: 'near', repo: 'nearcore' },
  OP: { owner: 'ethereum-optimism', repo: 'optimism' },
  ARB: { owner: 'OffchainLabs', repo: 'nitro' },
  SUI: { owner: 'MystenLabs', repo: 'sui' },
  APT: { owner: 'aptos-labs', repo: 'aptos-core' },
  INJ: { owner: 'InjectiveLabs', repo: 'injective-chain-releases' },
  SEI: { owner: 'sei-protocol', repo: 'sei-chain' },
  TIA: { owner: 'celestiaorg', repo: 'celestia-node' },
  STX: { owner: 'stacks-network', repo: 'stacks-core' },
  ALGO: { owner: 'algorand', repo: 'go-algorand' },
  ICP: { owner: 'dfinity', repo: 'ic' },
  ROSE: { owner: 'oasisprotocol', repo: 'oasis-core' },
  HBAR: { owner: 'hashgraph', repo: 'hedera-services' },
  XTZ: { owner: 'tezos', repo: 'tezos' },
  VET: { owner: 'vechain', repo: 'thor' },
  EGLD: { owner: 'multiversx', repo: 'mx-chain-go' },
  FLOW: { owner: 'onflow', repo: 'flow-go' },
  OSMO: { owner: 'osmosis-labs', repo: 'osmosis' },
  KAVA: { owner: 'Kava-Labs', repo: 'kava' },
  CRV: { owner: 'curvefi', repo: 'curve-contract' },
  COMP: { owner: 'compound-finance', repo: 'compound-protocol' },
  MKR: { owner: 'makerdao', repo: 'dss' },
  SNX: { owner: 'Synthetixio', repo: 'synthetix' },
  GRT: { owner: 'graphprotocol', repo: 'graph-node' },
  FIL: { owner: 'filecoin-project', repo: 'lotus' },
  AR: { owner: 'ArweaveTeam', repo: 'arweave' },
  TON: { owner: 'ton-blockchain', repo: 'ton' },
  LDO: { owner: 'lidofinance', repo: 'lido-dao' },
  RPL: { owner: 'rocket-pool', repo: 'rocketpool' },
  PYTH: { owner: 'pyth-network', repo: 'pyth-sdk-solidity' },
  JUP: { owner: 'jup-ag', repo: 'space-station' },
  RNDR: { owner: 'rndr-network', repo: 'render-network-docs' },
  FET: { owner: 'fetchai', repo: 'fetchd' },
  WLD: { owner: 'worldcoin', repo: 'world-id-contracts' },
  AKT: { owner: 'akash-network', repo: 'node' },
  THETA: { owner: 'thetatoken', repo: 'theta-protocol-ledger' },
  ZIL: { owner: 'Zilliqa', repo: 'Zilliqa' },
  KSM: { owner: 'paritytech', repo: 'polkadot-sdk' },
  ONE: { owner: 'harmony-one', repo: 'harmony' },
  MANA: { owner: 'decentraland', repo: 'marketplace' },
  SAND: { owner: 'thesandboxgame', repo: 'sandbox-smart-contracts' },
  AXS: { owner: 'axieinfinity', repo: 'ronin-dpos-contract' },
  IMX: { owner: 'immutable', repo: 'imx-core-sdk' },
  CAKE: { owner: 'pancakeswap', repo: 'pancake-frontend' },
  SUSHI: { owner: 'sushiswap', repo: 'sushiswap' },
  '1INCH': { owner: '1inch', repo: '1inch-fusion-sdk' },
  ZRX: { owner: '0xProject', repo: 'protocol' },
  BAT: { owner: 'brave-intl', repo: 'bat-go' },
};

interface CommitActivityWeek {
  total: number;
  week: number; // Unix timestamp of Sunday
}

/** Fetch GitHub commit activity (last 30 days) per coin. */
@Injectable()
export class GithubCollectorService {
  private readonly logger = new Logger(GithubCollectorService.name);

  constructor(private readonly config: ConfigService) {}

  private buildHeaders(): Record<string, string> {
    const token = this.config.get<string>('GITHUB_TOKEN');
    return token
      ? { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` }
      : { Accept: 'application/vnd.github+json' };
  }

  /**
   * Fetch weekly commit activity for one repo. Returns total commits in the
   * last ~4 weeks. GitHub returns 52 weeks of history.
   * Returns null on 404 / rate-limit / any error → degrade gracefully.
   */
  async fetchCommitCount(owner: string, repo: string): Promise<number | null> {
    const url = `https://api.github.com/repos/${owner}/${repo}/stats/commit_activity`;
    try {
      // 202 (GitHub still computing stats) returns an empty body → parses to a
      // non-array and falls through to null below, same as "unavailable".
      const weeks = await httpGetJson<CommitActivityWeek[]>(url, {
        headers: this.buildHeaders(),
      });
      if (!Array.isArray(weeks) || weeks.length === 0) return null;
      // Last 4 weeks ≈ 28 days
      return weeks.slice(-4).reduce((sum, w) => sum + (w.total ?? 0), 0);
    } catch (err) {
      if (err instanceof HttpError) {
        this.logger.debug(`GitHub ${owner}/${repo}: HTTP ${err.status}`);
      } else {
        this.logger.debug(`GitHub ${owner}/${repo}: ${(err as Error).message}`);
      }
      return null;
    }
  }

  /**
   * Fetch commit counts for a list of coin symbols.
   * Coins without a known repo are silently skipped.
   * Returns Map<symbol, commitCount30d>.
   */
  async fetchCommitCounts(symbols: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    for (const sym of symbols) {
      const repoInfo = COIN_REPOS[sym.toUpperCase()];
      if (!repoInfo) continue;
      const count = await this.fetchCommitCount(repoInfo.owner, repoInfo.repo);
      if (count !== null) result.set(sym.toUpperCase(), count);
      // Small delay to stay within rate limits (60 req/hr unauthenticated)
      await new Promise((r) => setTimeout(r, 100));
    }
    this.logger.log(`GitHub: ${result.size}/${symbols.length} coins with commit data`);
    return result;
  }
}
