// Keep the chosen name separate from a room's disambiguating suffix.
// Empty means automatic. Invalid input must never be echoed to other players.
export const nicknameHint = '1–8 个汉字、字母或数字，留空自动取名'
export function nickname(value:unknown): string | undefined {
  if(typeof value!=='string')return
  const name=value.trim()
  if(!name || /^[\u3400-\u4dbf\u4e00-\u9fffA-Za-z0-9]{1,8}$/.test(name))return name
}
