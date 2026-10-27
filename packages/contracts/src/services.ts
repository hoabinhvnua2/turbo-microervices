/** Injection tokens for ClientProxy instances (used with ClientsModule.register). */
export const SERVICES = {
  USER: 'USER_SERVICE',
  EVENT_BUS: 'EVENT_BUS',
  SCORING: 'SCORING_SERVICE',
  NOTIFICATION: 'NOTIFICATION_SERVICE',
} as const;
