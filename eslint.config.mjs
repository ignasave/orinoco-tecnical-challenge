import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'drizzle/**', 'data/**', 'examples/**', 'coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  // Pure domain boundary: src/domain must never import UI, server, DB, or LLM SDKs
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-*',
                'fastify',
                '@fastify/*',
                'drizzle-orm',
                'drizzle-orm/*',
                '@libsql/*',
                'openai',
                'openai/*',
                '**/server/**',
                '**/web/**',
                '**/db/**',
                '**/llm/**',
                '**/services/**',
              ],
              message:
                'src/domain must remain pure: no React, Fastify, Drizzle, libSQL, OpenAI, or infrastructure imports.',
            },
          ],
        },
      ],
    },
  },
  // Web layer must never import server, DB, or LLM modules directly
  {
    files: ['src/web/**/*.ts', 'src/web/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'fastify',
                '@fastify/*',
                'drizzle-orm',
                'drizzle-orm/*',
                '@libsql/*',
                'openai',
                '**/server/**',
                '**/db/**',
                '**/llm/**',
                '**/services/**',
              ],
              message:
                'src/web must communicate with the backend via HTTP and shared contracts only.',
            },
          ],
        },
      ],
    },
  },
);
