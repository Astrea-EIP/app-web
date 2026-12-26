import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4210';

// Contrôle d'accessibilité dans un vrai navigateur (contrastes, taille des cibles, noms des champs) : `pnpm a11y`.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env['CI'],
  reporter: 'list',
  use: { baseURL: url },
  projects: [
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'pnpm start --port 4210', url, timeout: 120_000 },
});
