// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

module.exports = defineConfig([
  {
    ignores: ['src/app/data-access/generated/', 'src/app/domain/generated/'],
  },
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ClassDeclaration:has(Decorator[expression.callee.name='Component']) CallExpression[callee.property.name='subscribe']",
          message: 'Do not call subscribe in a component. Use toSignal (Q-9).',
        },
        {
          selector:
            "ClassDeclaration:has(Decorator[expression.callee.name='Component']) CallExpression[callee.name=/^(first|last)ValueFrom$/]:not([arguments.0.callee.property.name=/^(afterClosed|beforeClosed)$/])",
          message:
            'In a component, use firstValueFrom only on the result of a dialog, such as afterClosed().',
        },
        {
          selector: 'ClassDeclaration[id.name=/Service$/]',
          message: 'Name an injectable class with the suffix Gateway or Store, never Service.',
        },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
]);
