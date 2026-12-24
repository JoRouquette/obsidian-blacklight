import tsparser from '@typescript-eslint/parser';
import { defineConfig } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  ...obsidianmd.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: { project: './tsconfig.json' },
    },
  },
  {
    // The core stays pure: no runtime dependency on Obsidian or Dataview.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../*'],
              message: 'src/core must not import code outside itself.',
            },
            {
              group: ['obsidian', 'obsidian/*', 'obsidian-dataview', 'obsidian-dataview/*'],
              message: 'src/core must not depend on Obsidian or Dataview.',
            },
          ],
        },
      ],
      // Dynamic imports would bypass the rule above.
      'no-restricted-syntax': ['error', { selector: 'ImportExpression', message: 'No dynamic import in src/core.' }],
    },
  },
  {
    ignores: ['node_modules/**', 'coverage/**', 'main.js', '*.config.mjs', 'commitlint.config.cjs'],
  },
]);
