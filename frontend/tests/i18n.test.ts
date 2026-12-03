import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveLocale } from '../src/i18n/model.ts';

test('device Chinese maps to Simplified Chinese and unsupported device languages fall back to English', () => {
  for (const device of ['zh-CN', 'zh-TW', 'zh-Hant-HK', 'ZH-sg']) assert.equal(resolveLocale('system', device), 'zh-CN');
  for (const device of ['en', 'en-GB', 'fr-FR', 'ja-JP', '', undefined]) assert.equal(resolveLocale('system', device), 'en');
  assert.equal(resolveLocale('en', 'zh-CN'), 'en');
  assert.equal(resolveLocale('zh-CN', 'fr-FR'), 'zh-CN');
});


import { t } from '../src/i18n/index.ts';
import { languageState } from '../src/i18n/store.ts';
import { fullDateLabel, monthLabel, dateLabel } from '../src/features/tasks/dates.ts';

test('translations preserve user content and calendar dates in both languages', () => {
  languageState.setPreference('en');
  assert.equal(t('确定删除「{0}」？', ['目标']), 'Delete “目标”?');
  assert.equal(t('连续行动 {0} 天', [7]), '7-day streak');
  assert.equal(t('第 {0} 轮 · 第 {1} 站', [2, 3]), 'Round 2 · Stage 3');
  assert.equal(monthLabel('2026-12-03'), 'December 2026');
  assert.match(fullDateLabel('2026-12-03'), /Thursday/);
  assert.equal(dateLabel('2026-12-03'), 'Dec 3');
  languageState.setPreference('zh-CN');
  assert.equal(t('确定删除「{0}」？', ['Goals']), '确定删除「Goals」？');
  assert.equal(dateLabel('2026-12-03'), '12月3日');
  assert.match(fullDateLabel('2026-12-03'), /2026年12月3日/);
});

test('late device cache never overwrites a signed-in account preference', async () => {
  let resolve!: (value: string) => void;
  const cached = new Promise<string>(done => { resolve = done; });
  const restoring = languageState.restore(() => cached);
  languageState.setPreference('en');
  resolve(JSON.stringify('zh-CN'));
  await restoring;
  assert.equal(languageState.getSnapshot().preference, 'en');
  languageState.setDeviceLanguage('zh-TW');
  assert.equal(languageState.getSnapshot().locale, 'en');
  languageState.setPreference('system');
  assert.equal(languageState.getSnapshot().locale, 'zh-CN');
  languageState.setDeviceLanguage('fr-FR');
  assert.equal(languageState.getSnapshot().locale, 'en');
  await languageState.restore(async () => 'invalid');
  assert.equal(languageState.getSnapshot().preference, 'system');
});


test('user names and template-looking text remain opaque in translated actions', () => {
  languageState.setPreference('en');
  for (const name of ['休息 3 分', '目标名称', '目标', '{0}', 'A\nB']) {
    assert.equal(t('兑换 {0}', [name]), `Redeem ${name}`);
    assert.equal(t('编辑 {0}', [name]), `Edit ${name}`);
  }
  languageState.setPreference('zh-CN');
});


import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { en } from '../src/i18n/en.ts';

test('all fixed UI translation keys have an English entry', () => {
  const missing: string[] = [];
  function visitDirectory(directory: URL) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
      if (entry.isDirectory()) { visitDirectory(url); continue; }
      if (!/\.tsx?$/.test(entry.name) || entry.name === 'en.ts') continue;
      const source = ts.createSourceFile(fileURLToPath(url), readFileSync(url, 'utf8'), ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && node.arguments.length && ts.isStringLiteral(node.arguments[0])) {
          const key = node.arguments[0].text;
          if (!Object.hasOwn(en, key)) missing.push(`${entry.name}: ${key}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  visitDirectory(new URL('../src/', import.meta.url));
  visitDirectory(new URL('../app/', import.meta.url));
  assert.deepEqual(missing, []);
});
