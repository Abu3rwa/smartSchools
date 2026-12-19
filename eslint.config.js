import js from '@eslint/js';
import globals from 'globals';

/** ESLint config for server (Node.js) code. Run: npm run lint */
export default [
  {
    ignores: [
      'client/**', 'node_modules/**', 'scripts/**', '**/node_modules/**',
      'coverage/**', '.tmp_email_previews/**', 'diag-dict.mjs', 'fix_emails.*', 'debug.js',
    ],
  },
  js.configs.recommended,
  {
    files: [
      '*.js',
      'config/**/*.js',
      'controllers/**/*.js',
      'middleware/**/*.js',
      'models/**/*.js',
      'routes/**/*.js',
      'services/**/*.js',
      'utils/**/*.js',
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      'no-console': 'warn',
    },
  },
  {
    // Everything else that runs on Node (tests, seeds, helpers, validators,
    // jobs, migrations) gets the Node globals too.
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    // Unused code is tidy-up work, not a reason to block a deploy.
    rules: {
      'no-unused-vars': 'warn',
      // Several sanitisers strip control characters on purpose.
      'no-control-regex': 'off',
      // A few files declare `/* global process */`, which is harmless.
      'no-redeclare': ['error', { builtinGlobals: false }],
    },
  },
];
