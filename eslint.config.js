import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist*/', '.wrangler/', 'public/', 'data/', 'e2e/.world/', 'playwright-report/', 'test-results/', 'coverage/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: globals.node } },
  // page.evaluate callbacks in the benchmark run in the browser
  { files: ['scripts/bench.mjs'], languageOptions: { globals: globals.browser } },
  prettier,
);
