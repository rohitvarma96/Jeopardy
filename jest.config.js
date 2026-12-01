module.exports = {
  preset: 'jest-expo',
  testEnvironment: '<rootDir>/tests/skia-environment.js',
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  testMatch: ['<rootDir>/tests/**/*.test.ts', '<rootDir>/tests/**/*.test.tsx'],
  // The Cloudflare backend is its own package with its own (workerd) test runner.
  modulePathIgnorePatterns: ['<rootDir>/server/'],
  watchPathIgnorePatterns: ['<rootDir>/server/'],
  clearMocks: true,
  testTimeout: 20000,
};
