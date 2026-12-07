export const avatars = [
  { key: 'knight', name: '剑士', gender: '男' }, { key: 'mage', name: '法师', gender: '女' },
  { key: 'ranger', name: '游侠', gender: '女' }, { key: 'cleric', name: '牧师', gender: '男' },
] as const;
export type AvatarKey = typeof avatars[number]['key'];
const legacyAvatars: Record<string, AvatarKey> = { leaf: 'knight', tree: 'ranger', sun: 'cleric', book: 'mage' };
export function resolveAvatarKey(value: string): AvatarKey | null {
  return avatars.find(avatar => avatar.key === value)?.key
    ?? (Object.hasOwn(legacyAvatars, value) ? legacyAvatars[value] : null);
}
export interface ProfileInput { display_name: string | null; avatar_key: AvatarKey; timezone: string }
export interface ProfileForm { name: string; avatar: string; timezone: string }
export class ProfileValidationError extends Error {
  constructor(public fields: Partial<Record<keyof ProfileForm, string>>) { super(Object.values(fields)[0]); }
}
export function profilePayload(form: ProfileForm): ProfileInput {
  const name = form.name.trim(), timezone = form.timezone.trim();
  const fields: ProfileValidationError['fields'] = {};
  if (Array.from(name).length > 30) fields.name = '昵称最多 30 个字。';
  const avatar = resolveAvatarKey(form.avatar);
  if (!avatar) fields.avatar = '请选择一个内置头像。';
  try {
    if (!timezone || timezone.length > 64 || !/^[A-Za-z]/.test(timezone)) throw new Error();
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch { fields.timezone = '请选择有效的时区，例如 Asia/Kuala_Lumpur。'; }
  if (Object.keys(fields).length) throw new ProfileValidationError(fields);
  return { display_name: name || null, avatar_key: avatar!, timezone };
}
export function passwordErrors(current: string, next: string, confirm: string) {
  const fields: Partial<Record<'current' | 'next' | 'confirm', string>> = {};
  if (!current) fields.current = '请输入当前密码。';
  if (Array.from(next).length < 8 || Array.from(next).length > 128 || !next.trim()) fields.next = '新密码需要 8–128 个字符。';
  if (next !== confirm) fields.confirm = '两次输入的新密码不一致。';
  return fields;
}

export function validUsername(username: string) {
  return /^[A-Za-z0-9_]{3,30}$/.test(username.trim());
}
export function credentialErrors(username: string, next: string, confirm: string) {
  const { current: _current, ...fields } = passwordErrors('', next, confirm);
  return { ...(!validUsername(username) ? { username: '用户名需为 3–30 个英文字母、数字或下划线。' } : {}), ...fields };
}
