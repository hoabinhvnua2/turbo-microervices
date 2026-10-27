import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import { config as base } from './base.js';

/** ESLint config for React libraries. */
export const config = [
  ...base,
  {
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
];

export default config;
