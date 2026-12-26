// Contrôle d'accessibilité des templates Angular (fichiers .html et templates en ligne).
// La mise en forme reste vérifiée par Prettier et les types par `pnpm type-check`.
import angular from 'angular-eslint';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    files: ['src/**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    processor: angular.processInlineTemplates,
  },
  {
    files: ['src/**/*.html'],
    ignores: ['src/index.html'],
    extends: [angular.configs.templateAccessibility],
  },
);
