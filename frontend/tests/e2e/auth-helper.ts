import type { Page } from '@playwright/test';

// Mocked UI tests must never fall through to a local or cloud API.
// Register this first; each explicit mock added later takes precedence.
export async function blockExternalApi(page: Page, allowedApiOrigins: string[] = []) {
  const webOrigin = new URL(process.env.E2E_WEB_URL || 'http://localhost:5180').origin;
  await page.route('**/*', route => {
    const request = route.request();
    return ['fetch', 'xhr'].includes(request.resourceType()) && ![webOrigin, ...allowedApiOrigins].includes(new URL(request.url()).origin)
      ? route.abort() : route.continue();
  });
}

// Stable, valid and unique for each disposable account email used by E2E tests.
export function signupUsername(email: string) {
  return email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_').slice(-30).toLowerCase();
}
