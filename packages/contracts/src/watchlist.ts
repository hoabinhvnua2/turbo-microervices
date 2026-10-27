// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface WatchlistItemDto {
  id: string;
  userId: string;
  symbol: string;
  createdAt: string;
}

export interface AlertConfigDto {
  id: string;
  userId: string;
  symbol: string;
  minPumpScore: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Inputs ───────────────────────────────────────────────────────────────────

export interface AddWatchlistInput {
  userId: string;
  symbol: string;
}

export interface RemoveWatchlistInput {
  userId: string;
  symbol: string;
}

export interface UpsertAlertConfigInput {
  userId: string;
  symbol: string;
  minPumpScore?: number;
  isActive?: boolean;
}
