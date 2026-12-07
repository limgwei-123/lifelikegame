import { signupUsername } from './auth-helper';
import { test, expect } from '@playwright/test';
import { skipFirstTutorial } from './tutorial-helper';

test.skip(process.env.E2E_DISPOSABLE_API !== '1', 'Requires an isolated disposable backend');

test('goal cards overflow horizontally, drag without selecting and still select on click', async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const api = process.env.E2E_API_URL || 'http://localhost:8001';
  const email = `goal-drag-${Date.now()}@example.com`, password = 'Review-only-Password2026!';
  expect((await request.post(api + '/auth/signup', { data: { username: signupUsername(email), email, password } })).status()).toBe(201);
  const login = await request.post(api + '/auth/login', { data: { email, password } }); expect(login.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await login.json()).access_token}` };
  const goals = [];
  for (const title of ['运动', '阅读', '练琴', '学习', '整理', '写作', '散步', '休息']) {
    const result = await request.post(api + '/goals', { headers, data: { title } }); expect(result.ok()).toBeTruthy(); goals.push(await result.json());
  }
  const today = (await (await request.get(api + '/progress', { headers })).json()).today;
  for (const [goal, title] of [[goals[0], '运动热身'], [goals[7], '好好休息']] as const) {
    const result = await request.post(api + '/workflows/tasks', { headers, data: {
      goal_id: goal.id, task: { title }, schedule: { schedule_type: 'once', schedule_value_json: {}, start_date: today },
    } }); expect(result.ok()).toBeTruthy();
  }
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login'); await page.getByLabel('用户名或邮箱', { exact: true }).fill(email); await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click(); await skipFirstTutorial(page);
  await expect(page.getByRole('button', { name: '添加任务', exact: true })).toBeEnabled();
  await expect(page.getByTestId('completion-count')).toHaveCount(0);
  await expect(page.getByText('我的目标', { exact: true })).toBeVisible();
  const strip = page.getByTestId('goal-scroll');
  await expect.poll(() => strip.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(400);
  const box = (await strip.boundingBox())!;
  // Begin on a real card: dragging must not accidentally activate its filter.
  await page.mouse.move(box.x + 170, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 12 }); await page.mouse.up();
  await expect.poll(() => strip.evaluate(element => element.scrollLeft)).toBeGreaterThan(80);
  await expect(page.getByRole('checkbox', { name: '完成 运动热身', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '完成 好好休息', exact: true })).toBeVisible();
  await strip.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  const rest = page.getByRole('button', { name: '筛选目标 休息', exact: true }); await rest.click();
  await expect(rest).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('checkbox', { name: '完成 好好休息', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '完成 运动热身', exact: true })).toBeHidden();
  await page.getByRole('button', { name: '添加任务', exact: true }).click();
  await expect(page.getByRole('combobox', { name: '目标（选填）', exact: true })).toHaveValue(String(goals[7].id));
  await page.getByRole('dialog', { name: '添加任务', exact: true }).getByRole('button', { name: '关闭', exact: true }).click();
  await page.locator('img').evaluateAll(images => Promise.all(images.map(image => (image as HTMLImageElement).decode().catch(() => {}))));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath('goal-cards-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await strip.evaluate(element => { element.scrollLeft = 0; });
  await page.getByRole('button', { name: '筛选全部任务', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: '完成 运动热身', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('goal-cards-desktop.png'), fullPage: true });
  expect(errors).toEqual([]);
});
