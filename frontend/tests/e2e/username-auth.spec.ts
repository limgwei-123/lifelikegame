import { blockExternalApi } from './auth-helper';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({page}) => { await blockExternalApi(page); });

test('registration requires valid username and login accepts username in the email wire field', async ({ page }) => {
  let signup: unknown, login: unknown;
  await page.route('**/auth/signup', async route => { signup=route.request().postDataJSON(); await route.fulfill({status:201,json:{}}); });
  await page.route('**/auth/login', async route => { login=route.request().postDataJSON(); await route.fulfill({status:401,json:{}}); });
  await page.goto('/register');
  await page.getByLabel('邮箱',{exact:true}).fill('person@example.com');
  await page.getByLabel('密码',{exact:true}).fill('new-password');
  await page.getByLabel('确认密码',{exact:true}).fill('new-password');
  await page.getByRole('button',{name:'创建账号',exact:true}).click();
  expect(signup).toBeUndefined();
  await expect(page.getByRole('alert')).toContainText('用户名');
  await page.getByLabel('用户名',{exact:true}).fill('Player_1');
  await page.getByRole('button',{name:'创建账号',exact:true}).click();
  await expect(page).toHaveURL(/\/login/);
  expect(signup).toEqual({username:'player_1',email:'person@example.com',password:'new-password'});
  await page.getByLabel('用户名或邮箱',{exact:true}).fill('Player_1');
  await page.getByLabel('密码',{exact:true}).fill('new-password');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('用户名、邮箱或密码不正确。');
  expect(login).toEqual({email:'Player_1',password:'new-password'});
});


test.describe('English mobile auth', () => {
  test.use({locale:'en-US'});
  test('registration and validation fit a small phone', async ({page}) => {
    await page.setViewportSize({width:320,height:640});
    await page.goto('/register');
    await expect(page.getByLabel('Username',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Create account',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('3–30 ASCII letters');
    const google=await page.getByRole('button',{name:'Continue with Google',exact:true}).boundingBox();
    expect(google!.y+google!.height).toBeLessThanOrEqual(640);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
});
