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
    '^@repo/contracts$': path.resolve(__dirname, '../../packages/contracts/src/index.ts'),
  },
  testEnvironment: 'node',
  passWithNoTests: true,
};
