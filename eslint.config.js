const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const RUNTIME_ONLY = 'The battle engine and shared data run unchanged in the Cloudflare Worker: import types only.';

module.exports = defineConfig([
  expoConfig,
  // server/ is its own package (Cloudflare Worker) with its own TypeScript config.
  { ignores: ['dist/*', 'server/**'] },
  {
    // Boundary: src/game and the shared src/data must stay runnable outside React Native.
    files: ['src/game/**/*.{ts,tsx}', 'src/data/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        patterns: [
          { group: ['react-native', 'react-native/*', 'react-native-*', '@react-native/*', '@react-native-*/*', 'expo', 'expo-*', '@expo/*'], message: RUNTIME_ONLY, allowTypeImports: true },
          { group: ['**/components', '**/components/**'], message: RUNTIME_ONLY, allowTypeImports: true },
        ],
      }],
    },
  },
]);
