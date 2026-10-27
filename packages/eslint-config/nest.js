import globals from 'globals';
import { config as base } from './base.js';

/** ESLint config for NestJS services. */
export const config = [
  ...base,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
];

export default config;
