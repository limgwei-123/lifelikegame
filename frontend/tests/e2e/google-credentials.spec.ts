import { blockExternalApi } from './auth-helper';
import { expect, test, type Page, type Locator } from '@playwright/test';

test.beforeEach(async ({page}) => { await blockExternalApi(page); });
import { skipFirstTutorial } from './tutorial-helper';

// Visibility alone is true during RN Web Modal's ancestor fade-in.
async function waitForDialogSettled(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(element => {
    let opacity = 1;
    for (let node: Element | null = element; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
      if (node.getAnimations().some(animation => animation.pending || animation.playState === 'running')) return false;
    }
    return opacity >= 0.999;
  }), {timeout:3000, message:'Dialog fade must finish with fully opaque ancestors before capture'}).toBe(true);
}

// Only API boundaries are simulated; the session, sheets and forms are real.
async function googleOnlyAccount(page: Page, passwordEnabled = false, username: string | null = null) {
  const user = {id:'google-only-ui',email:'google@example.com',username,display_name:'Original nickname',current_value:12,avatar_key:'leaf',timezone:'UTC'};
  await page.route('**/auth/login',route=>route.fulfill({json:{access_token:'app-token'}}));
  await page.route('**/users/me',route=>route.fulfill({json:user}));
  await page.route('**/auth/methods',route=>route.fulfill({json:{google_linked:true,password_enabled:passwordEnabled}}));
  await page.route('**/progress',route=>route.fulfill({json:{today:'2026-12-07',timezone:'UTC',total_completed:0,completed_today:0,total_damage:0,current_streak:0,longest_streak:0,defeated_bosses:0,boss:{id:'slime',name:'史莱姆',round:1,position:1,hp:30,max_hp:30},bosses:[]}}));
  for (const path of ['tasks','task_schedules','goals','scoring_schemes','task_instances**']) {
    await page.route(`**/${path}`,route=>route.fulfill({json:[]}));
  }
  await page.route('**/tasks_instances/generate',route=>route.fulfill({json:{}}));
  await page.goto('/login');
  await page.getByLabel('用户名或邮箱',{exact:true}).fill(user.email);
  await page.getByLabel('密码',{exact:true}).fill('fixture-password');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await skipFirstTutorial(page);
  await page.getByRole('tab',{name:'我的',exact:true}).click();
}

test('Google-only choices require second centered deletion confirmation and preserve session on chooser error',async({page}, testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  await googleOnlyAccount(page);
  let deletes=0;
  await page.route('**/auth/google/delete-account',route=>{deletes++;return route.fulfill({status:204});});
  await page.getByTestId('profile-google-account').click();
  const choices=page.getByRole('dialog',{name:'Google 账号',exact:true});
  await expect(choices.getByRole('button',{name:'创建登录账号',exact:true})).toBeVisible();
  await waitForDialogSettled(choices);
  await page.screenshot({path:testInfo.outputPath('google-only-choices.png'),fullPage:true});
  await choices.getByRole('button',{name:'永久删除账号',exact:true}).click();
  const confirmation=page.getByRole('dialog',{name:'永久删除整个账号？',exact:true});
  await expect(confirmation.getByText(/所有资料、目标、任务、奖励和进度/)).toBeVisible();
  const box=await confirmation.boundingBox();
  expect(Math.abs(box!.y+box!.height/2-844/2)).toBeLessThan(3);
  expect(deletes).toBe(0);
  await waitForDialogSettled(confirmation);
  await page.screenshot({path:testInfo.outputPath('google-delete-confirmation.png'),fullPage:true});
  await confirmation.getByRole('button',{name:'取消',exact:true}).click();
  await expect(choices).toBeVisible();
  await choices.getByRole('button',{name:'永久删除账号',exact:true}).click();
  await confirmation.getByRole('button',{name:'确认永久删除整个账号',exact:true}).click();
  // Web cannot open the native chooser and must preserve the app session.
  await expect(confirmation.getByRole('alert')).toContainText('Android');
  expect(deletes).toBe(0);
  expect(await page.evaluate(()=>sessionStorage.getItem('lifelikegame_access_token'))).toBe('app-token');
});

test('both Google-only entry points open credentials directly and successful setup clears session',async({page}, testInfo)=>{
  await page.setViewportSize({width:320,height:640});
  await googleOnlyAccount(page);
  let setup:unknown;
  await page.route('**/auth/set-password',route=>{setup=route.request().postDataJSON();return route.fulfill({status:204});});
  await page.getByTestId('profile-google-account').click();
  await page.getByRole('button',{name:'创建登录账号',exact:true}).click();
  let form=page.getByRole('dialog',{name:'创建登录账号',exact:true});
  await expect(form.getByLabel('用户名',{exact:true})).toBeVisible();
  await waitForDialogSettled(form);
  const bounds = await form.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(640);
  for (const control of [form.getByLabel('用户名',{exact:true}), form.getByLabel('新密码',{exact:true}),
    form.getByLabel('确认新密码',{exact:true}), form.getByRole('button',{name:'创建登录账号',exact:true})]) {
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(bounds!.x);
    expect(box!.y).toBeGreaterThanOrEqual(bounds!.y);
    expect(box!.x + box!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
  }
  await page.screenshot({path:testInfo.outputPath('google-credentials-320.png'),fullPage:true});
  await form.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'修改密码',exact:true}).click();
  form=page.getByRole('dialog',{name:'创建登录账号',exact:true});
  await expect(form.getByLabel('当前密码',{exact:true})).toHaveCount(0);
  await expect(page).not.toHaveURL(/forgot-password/);
  await form.getByLabel('用户名',{exact:true}).fill('Player_1');
  await form.getByLabel('新密码',{exact:true}).fill('new-password');
  await form.getByLabel('确认新密码',{exact:true}).fill('different-password');
  await form.getByRole('button',{name:'创建登录账号',exact:true}).click();
  expect(setup).toBeUndefined();
  await expect(form.getByRole('alert')).toContainText('不一致');
  await form.getByLabel('确认新密码',{exact:true}).fill('new-password');
  await form.getByRole('button',{name:'创建登录账号',exact:true}).click();
  await expect(page.getByText('登录账号已创建，请重新登录。你的资料和进度已保留。')).toBeVisible();
  expect(setup).toEqual({username:'player_1',new_password:'new-password'});
  expect(await page.evaluate(()=>sessionStorage.getItem('lifelikegame_access_token'))).toBeNull();
});


test('password users keep ordinary unlink and profile username cannot be renamed',async({page}, testInfo)=>{
  await googleOnlyAccount(page,true,'existing_player');
  await page.getByTestId('profile-card').click();
  const profile=page.getByRole('dialog',{name:'个人资料',exact:true});
  await expect(profile.getByText('用户名：existing_player')).toBeVisible();
  await expect(profile.getByLabel('用户名',{exact:true})).toHaveCount(0);
  await expect(profile.getByLabel('昵称（选填）',{exact:true})).toHaveValue('Original nickname');
  await profile.getByRole('button',{name:'关闭',exact:true}).click();
  let unlinks=0;
  await page.route('**/auth/google/link',route=>{
    expect(route.request().method()).toBe('DELETE'); unlinks++;
    return route.fulfill({status:204});
  });
  await page.getByTestId('profile-google-account').click();
  const unlink=page.getByRole('dialog',{name:'解除 Google 绑定？',exact:true});
  await expect(unlink.getByRole('button',{name:'永久删除账号',exact:true})).toHaveCount(0);
  await unlink.getByRole('button',{name:'确认解除绑定',exact:true}).click();
  await expect(unlink).toBeHidden(); expect(unlinks).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem('lifelikegame_access_token'))).toBe('app-token');
});
