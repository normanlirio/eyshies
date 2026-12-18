const js = require('@eslint/js');
const typescript = require('@typescript-eslint/eslint-plugin');
const typescriptParser = require('@typescript-eslint/parser');
const prettierConfig = require('eslint-config-prettier');
const requireTrace = require('./eslint-rules/require-trace');

module.exports = [
  js.configs.recommended,
  prettierConfig,
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    // Plain Node tooling — linted by the block below with the default parser,
    // since the type-aware parser requires membership of the Playwright tsconfig.
    ignores: ['eslint-rules/**', 'scripts/**'],
    languageOptions: {
      parser: typescriptParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname
      },
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        exports: 'writable',
        module: 'writable',
        require: 'readonly',
        global: 'readonly',
        window: 'readonly',
        document: 'readonly'
      }
    },
    plugins: {
      '@typescript-eslint': typescript
    },
    rules: {
      ...typescript.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { 
        argsIgnorePattern: '^_|^e$',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^e$'
      }],
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
      'semi': ['error', 'always'],
      'quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
      'indent': 'off',
      '@typescript-eslint/indent': 'off'
    }
  },
  {
    // CommonJS Node tooling: the custom ESLint rule and the CI gate.
    files: ['eslint-rules/**/*.js', 'scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        console: 'readonly',
        process: 'readonly',
        module: 'writable',
        require: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly'
      }
    },
    rules: {
      'semi': ['error', 'always'],
      'quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }]
    }
  },
  {
    // Traceability is enforced only where the scheme has been adopted, which is
    // per SPEC FILE — the generator works the same way, so a suite can be tagged
    // one file at a time. Add a file here when you tag it; see "Traceability
    // tags" in CLAUDE.md.
    files: [
      'tests/regression/**/*.spec.ts',
      'tests/system/specs/authenticated/sections/article/reviewer-suggestions.spec.ts',
    ],
    plugins: {
      local: { rules: { 'require-trace': requireTrace } }
    },
    rules: {
      'local/require-trace': 'error'
    }
  },
  {
    ignores: [
      'node_modules/**',
      'allure-report/**',
      'allure-results/**',
      'playwright-report/**',
      'dist/**',
      'build/**',
      // Standalone tools (e.g. the asm-submission-filler browser extension) are
      // their own artifacts with a different runtime (chrome.*/DOM) and are not
      // part of the Playwright tsconfig, so the type-aware lint can't resolve
      // them. Exclude them from the test-suite lint.
      'tools/**',
      // Claude Code's local agent/skill install. Gitignored, not part of the
      // Playwright tsconfig, and its vendored JS trips the type-aware parser.
      '.claude/**',
      '*.config.js',
      '*.config.ts'
    ]
  }
];