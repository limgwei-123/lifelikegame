import { expect, type Page } from '@playwright/test';

// Exercise the same first-login dismissal users see; never fake seen flags.
export async function skipFirstTutorial(page: Page) {
  const tutorial = page.getByRole('dialog', { name: '新手教学', exact: true });
  await expect(tutorial).toBeVisible();
  await tutorial.getByRole('button', { name: '跳过教学', exact: true }).click();
  await expect(tutorial).toBeHidden();
}
