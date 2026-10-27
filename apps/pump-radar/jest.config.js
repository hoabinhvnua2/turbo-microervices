const path = require('path');

/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: path.resolve(__dirname, 'tsconfig.json') }],
  },
  moduleNameMapper: {
    '^@repo/scoring-core$': path.resolve(__dirname, '../../packages/scoring-core/src/index.ts'),
    '^@repo/scoring-core/(.*)$': path.resolve(__dirname, '../../packages/scoring-core/src/$1'),
    '^@repo/contracts$': path.resolve(__dirname, '../../packages/contracts/src/index.ts'),
    '^@repo/contracts/(.*)$': path.resolve(__dirname, '../../packages/contracts/src/$1'),
    // ESM .js imports inside scoring-core — map sang .ts khi Jest transform
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  collectCoverageFrom: ['**/*.ts', '!**/*.spec.ts', '!**/index.ts', '!**/main.ts'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  passWithNoTests: true,
};
