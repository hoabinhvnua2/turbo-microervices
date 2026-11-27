/** Request/response message patterns (TCP transport). */
export const USER_PATTERNS = {
  CREATE: 'users.create',
  FIND_ALL: 'users.findAll',
  FIND_ONE: 'users.findOne',
  DELETE: 'users.delete',
} as const;

/** Auth patterns — credential verification lives in user-service (TCP). */
export const AUTH_PATTERNS = {
  REGISTER: 'auth.register',
  LOGIN: 'auth.login',
} as const;

/** Pump-radar scoring patterns (TCP). */
export const SCORING_PATTERNS = {
  GET_SCORES: 'scores.getLatest',
  GET_SCORE: 'scores.getOne',
  GET_SIGNALS: 'signals.getAll',
  GET_PRECISION: 'metrics.precision',
} as const;

/** Watchlist + AlertConfig patterns (TCP via user-service). */
export const WATCHLIST_PATTERNS = {
  LIST: 'watchlist.list',
  ADD: 'watchlist.add',
  REMOVE: 'watchlist.remove',
  GET_ALERT_CONFIG: 'watchlist.alertConfig.get',
  UPSERT_ALERT_CONFIG: 'watchlist.alertConfig.upsert',
} as const;

/** Fire-and-forget events (Redis transport). */
export const EVENTS = {
  USER_CREATED: 'user.created',
  USER_DELETED: 'user.deleted',
  /** Collector đã ingest xong → pipeline có thể tiếp tục. */
  DATA_UPDATED: 'data.updated',
  /** Scoring phát hiện coin đáng chú ý → notification gửi alert. */
  COIN_SIGNAL_FIRED: 'coin.signal.fired',
} as const;

/** BullMQ queue/job names — dùng chung để tránh magic string. */
export const QUEUES = {
  PIPELINE: 'pump-radar-pipeline',
} as const;

export const JOB_NAMES = {
  INGEST_MARKET: 'ingest.market',
  INGEST_ONCHAIN: 'ingest.onchain',
  INGEST_SOCIAL: 'ingest.social',
  DERIVE_FEATURES: 'derive.features',
  NORMALIZE: 'normalize',
  SCORE: 'score',
  FIRE_SIGNAL: 'signal.fire',
  EVAL_OUTCOME: 'outcome.eval',
} as const;
