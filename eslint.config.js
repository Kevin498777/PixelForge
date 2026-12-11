import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'skill/pixelforge/scripts/pixelforge.mjs',
      'app/android/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['core/src/**/*.ts'],
    languageOptions: { globals: globals['shared-node-browser'] },
  },
  {
    files: ['core/src/node/**/*.ts', 'core/test/**/*.ts', 'e2e/**/*.ts', '*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['app/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['skill/**/*.{ts,mjs}'],
    languageOptions: { globals: globals.node },
  },
  // Tests index fixtures they just built; `!` is clearer there than guards.
  {
    files: ['skill/test/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    files: ['app/vite.config.ts', 'app/scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['app/sw/**/*.js'],
    languageOptions: { globals: { ...globals.serviceworker, __PIXELFORGE_PRECACHE__: 'readonly' } },
  },
  // Keep /core free of Node imports outside its adapter, so it also runs in the browser.
  {
    files: ['core/src/**/*.ts'],
    ignores: ['core/src/node/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['node:*', 'pngjs', 'fs', 'path'] }],
    },
  },
  // Tests index fixtures they just built; `!` is clearer there than guards.
  {
    files: ['core/test/**/*.ts', 'app/test/**/*.ts', 'e2e/**/*.ts', 'bench/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  prettier,
);
