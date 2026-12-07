import { blockExternalApi } from './auth-helper';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({page}) => { await blockExternalApi(page); });

test('phone sends a code and resets without leaving the recovery screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let attempts = 0;
  await page.route('**/auth/forgot-password', async route => {
    expect(route.request().postDataJSON()).toEqual({ email: 'person@example.com', language: 'zh-CN' });
    await route.fulfill({ status: 202, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/auth/verify-reset-code', async route => {
    expect(route.request().postDataJSON()).toEqual({ email: 'person@example.com', code: '012345' });
    attempts++;
    await route.fulfill(attempts === 1
      ? { status: 400, contentType: 'application/json', body: '{"code":"PASSWORD_RESET_INVALID"}' }
      : { status: 200, contentType: 'application/json', body: JSON.stringify({ reset_token: 'x'.repeat(43) }) });
  });
  await page.route('**/auth/reset-password', async route => {
    expect(route.request().postDataJSON()).toEqual({ email: 'person@example.com', reset_token: 'x'.repeat(43), new_password: 'replacement-password' });
    await route.fulfill({ status: 204 });
  });
  await page.goto('/login');
  await page.getByRole('link', { name: '忘记密码？' }).click();
  await page.getByRole('button', { name: '发送验证码', exact: true }).click();
  await expect(page.getByText('请输入有效的邮箱地址。')).toBeVisible();
  await page.getByRole('textbox', { name: '邮箱', exact: true }).fill('person@example.com');
  await page.getByRole('button', { name: '发送验证码', exact: true }).click();
  await expect(page.getByText('未收到邮件？请检查垃圾邮件（Spam）。')).toBeVisible();
  await expect(page.getByRole('button', { name: /重新发送（.*秒）/ })).toBeDisabled();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByLabel('新密码', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('code-digit-0')).toBeVisible();
  await page.screenshot({ path: '../.superpowers/password-recovery/code-only-mobile.png', fullPage: true });
  await page.getByRole('button', { name: '验证并继续', exact: true }).click();
  await expect(page.getByText('请输入 6 位数字验证码。')).toBeVisible();
  const input = page.getByRole('textbox', { name: '验证码', exact: true });
  await input.fill('012345');
  await expect(page.getByTestId('code-digit-0')).toHaveText('0');
  await input.press('Backspace');
  await expect(input).toHaveValue('01234');
  await input.fill('012345');
  await page.getByRole('button', { name: '验证并继续', exact: true }).click();
  await expect(page.getByText('验证码不正确、已过期或尝试次数过多，请检查或重新发送。')).toBeVisible();
  await expect(page.getByLabel('新密码', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '验证并继续', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '验证码', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/forgot-password$/);
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain('x'.repeat(43));
  await page.screenshot({ path: '../.superpowers/password-recovery/new-password-mobile.png', fullPage: true });
  await page.getByLabel('新密码', { exact: true }).fill('replacement-password');
  await page.getByLabel('确认密码', { exact: true }).fill('different-password');
  await page.getByRole('button', { name: '设置新密码', exact: true }).click();
  await expect(page.getByText('两次输入的密码不一致。')).toBeVisible();
  await page.getByLabel('确认密码', { exact: true }).fill('replacement-password');
  await page.getByRole('button', { name: '设置新密码', exact: true }).click();
  await expect(page.getByText('密码已重置，请使用新密码重新登录。')).toBeVisible();
  await page.getByRole('button', { name: '返回登录' }).click();
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
});

test('resend waits sixty seconds and changing email clears private fields', async ({ page }) => {
  await page.clock.install();
  const emails: string[] = [];
  await page.route('**/auth/forgot-password', async route => {
    emails.push(route.request().postDataJSON().email);
    await route.fulfill({ status: 202, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/forgot-password');
  await page.getByRole('textbox', { name: '邮箱', exact: true }).fill('person@example.com');
  await page.getByRole('button', { name: '发送验证码', exact: true }).click();
  await page.clock.fastForward(61_000);
  await page.getByRole('button', { name: '重新发送', exact: true }).click();
  expect(emails).toEqual(['person@example.com', 'person@example.com']);
  await page.getByRole('textbox', { name: '验证码', exact: true }).fill('012345');
  await page.getByRole('button', { name: '更换邮箱' }).click();
  await expect(page.getByRole('textbox', { name: '验证码', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '邮箱', exact: true })).toBeVisible();
});

test('recovery works with unavailable browser session storage', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.getItem = () => { throw new Error('storage blocked'); }; });
  await page.goto('/forgot-password');
  await expect(page.getByRole('button', { name: '发送验证码', exact: true })).toBeVisible();
});

test.describe('English recovery', () => {
  test.use({ locale: 'en-US' });
  test('shows the code form and spam reminder', async ({ page }) => {
    await page.route('**/auth/forgot-password', route => route.fulfill({ status: 202, contentType: 'application/json', body: '{}' }));
    await page.goto('/forgot-password');
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('person@example.com');
    await page.getByRole('button', { name: 'Send code', exact: true }).click();
    await expect(page.getByText('No email? Please check your spam folder.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Verification code', exact: true })).toBeVisible();
  });
});


test('six cells fit narrow screens and an expired reset grant returns to code entry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route('**/auth/forgot-password', route => route.fulfill({ status: 202, contentType: 'application/json', body: '{}' }));
  await page.route('**/auth/verify-reset-code', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reset_token: 'x'.repeat(43) }) }));
  await page.route('**/auth/reset-password', route => route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"PASSWORD_RESET_EXPIRED"}' }));
  await page.goto('/forgot-password');
  await page.getByRole('textbox', { name: '邮箱', exact: true }).fill('person@example.com');
  await page.getByRole('button', { name: '发送验证码', exact: true }).click();
  const last = await page.getByTestId('code-digit-5').boundingBox();
  expect(last!.x + last!.width).toBeLessThanOrEqual(320);
  await page.getByRole('textbox', { name: '验证码', exact: true }).fill('012345');
  await page.getByRole('button', { name: '验证并继续', exact: true }).click();
  await page.getByLabel('新密码', { exact: true }).fill('replacement-password');
  await page.getByLabel('确认密码', { exact: true }).fill('replacement-password');
  await page.getByRole('button', { name: '设置新密码', exact: true }).click();
  await expect(page.getByText('验证已过期，请重新获取验证码。')).toBeVisible();
  await expect(page.getByRole('textbox', { name: '验证码', exact: true })).toHaveValue('');
  await expect(page.getByLabel('新密码', { exact: true })).toHaveCount(0);
});
