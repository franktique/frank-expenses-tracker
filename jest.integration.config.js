const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

// Persistence suite: runs against the dedicated test database only.
// The jsdom-only `jest.setup.js` is deliberately not loaded.
const integrationJestConfig = {
  testEnvironment: 'node',
  roots: [
    '<rootDir>/tests/integration/business-projections',
    '<rootDir>/tests/integration/credit-card-statements',
    '<rootDir>/tests/integration/columnar-payment-split',
    '<rootDir>/tests/integration/weekday-expenses',
  ],
  testMatch: ['**/*.int.test.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  // One worker so `CREATE TABLE IF NOT EXISTS` never races on a fresh branch.
  maxWorkers: 1,
  globalSetup:
    '<rootDir>/tests/integration/business-projections/global-setup.ts',
  setupFiles: ['<rootDir>/tests/integration/business-projections/setup-env.ts'],
  setupFilesAfterEnv: [
    '<rootDir>/tests/integration/business-projections/setup-db.ts',
  ],
};

module.exports = createJestConfig(integrationJestConfig);
