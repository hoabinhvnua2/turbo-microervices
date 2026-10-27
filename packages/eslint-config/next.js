import nextPlugin from '@next/eslint-plugin-next';
import { config as react } from './react.js';

/** ESLint config for Next.js apps. */
export const config = [
  ...react,
  {
    plugins: { '@next/next': nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
];

export default config;
