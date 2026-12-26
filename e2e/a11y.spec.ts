import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Niveau visé par le projet : WCAG 2.2 AA (voir AGENTS.md).
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const report = violations.flatMap(({ id, help, nodes }) =>
    nodes.map((node) => `${id} : ${help}\n  ${node.target.join(' ')}\n  ${node.failureSummary}`),
  );
  expect(report, report.join('\n\n')).toEqual([]);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  // La page elle-même doit être affichée, pas seulement l'en-tête.
  await expect(page.locator('main router-outlet + *')).toBeVisible();
}

for (const path of ['/auth', '/profile', '/trip-entry', '/map', '/history']) {
  test(`${path} respecte WCAG 2.2 AA`, async ({ page }) => {
    await open(page, path);
    await expectAccessible(page);
  });
}

test('connexion : le formulaire en erreur respecte WCAG 2.2 AA', async ({ page }) => {
  await open(page, '/auth');
  await page.locator('button[type=submit]').click();
  await expect(page.locator('[aria-invalid=true]').first()).toBeVisible();
  await expectAccessible(page);
});

test('inscription : le formulaire en erreur respecte WCAG 2.2 AA', async ({ page }) => {
  await open(page, '/auth');
  await page.getByRole('radio', { name: 'Créer un compte' }).check();
  await page.locator('button[type=submit]').click();
  await expect(page.locator('.consent__error')).toBeVisible();
  await expectAccessible(page);
});

test('profil : le formulaire affiché après le consentement respecte WCAG 2.2 AA', async ({
  page,
}) => {
  await open(page, '/profile');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await expect(page.locator('.profile-group')).toBeVisible();
  await expectAccessible(page);
});
