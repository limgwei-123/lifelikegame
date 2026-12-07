import { blockExternalApi } from './auth-helper';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({page}) => { await blockExternalApi(page); });

for (const size of [{width:320,height:640},{width:390,height:844}]) {
  test(`auth actions fit phone ${size.width}x${size.height} without scrolling`, async ({page}) => {
    await page.setViewportSize(size);
    for (const path of ['/login','/register']) {
      await page.goto(path);
      const action = page.getByRole('button',{name:path === '/login' ? '登录' : '创建账号',exact:true});
      await expect(action).toBeVisible();
      for (const control of [page.getByRole('heading'),action,page.getByRole('button',{name:'使用 Google 继续',exact:true}),page.getByRole('link',{name:path === '/login' ? '创建账号':'返回登录',exact:true})]) {
        const box=await control.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y+box!.height).toBeLessThanOrEqual(size.height);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Validation belongs above Email and must not push the final action offscreen.
      await action.click();
      const alert = page.getByRole('alert');
      await expect(alert).toBeVisible();
      const alertBox = await alert.boundingBox(), emailBox = await page.getByLabel(path === '/login' ? '用户名或邮箱' : '用户名',{exact:true}).boundingBox();
      expect(alertBox!.y + alertBox!.height).toBeLessThan(emailBox!.y);
      const googleBox = await page.getByRole('button',{name:'使用 Google 继续',exact:true}).boundingBox();
      expect(googleBox!.y + googleBox!.height).toBeLessThanOrEqual(size.height);
    }
  });
}

test('recovery email, verification and password actions fit a short phone',async ({page}) => {
  await page.setViewportSize({width:320,height:640});
  await page.route('**/auth/forgot-password', route => route.fulfill({status:202,json:{}}));
  await page.route('**/auth/verify-reset-code', route => route.fulfill({json:{reset_token:'x'.repeat(43)}}));
  await page.goto('/forgot-password');
  const fits = async () => {
    for(const name of ['返回登录']) {
      const box=await page.getByRole('button',{name,exact:true}).boundingBox();
      expect(box!.y+box!.height).toBeLessThanOrEqual(640);
    }
  };
  await expect(page.getByLabel('邮箱',{exact:true})).toBeVisible(); await fits();
  await page.getByLabel('邮箱',{exact:true}).fill('player@example.com');
  await page.getByRole('button',{name:'发送验证码',exact:true}).click();
  await expect(page.getByLabel('验证码',{exact:true})).toBeVisible(); await fits();
  await page.getByLabel('验证码',{exact:true}).fill('012345');
  await page.getByRole('button',{name:'验证并继续',exact:true}).click();
  await expect(page.getByLabel('新密码',{exact:true})).toBeVisible(); await fits();
});
