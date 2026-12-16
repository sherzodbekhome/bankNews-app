// Admin panelda "@user", "user", "t.me/user" yoki to'liq havola yozilishi mumkin — hammasi https://t.me/... ga keltiriladi
export function telegramUrl(value: string): string {
  const clean = value.trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://t.me/${clean.replace(/^@/, "").replace(/^(www\.)?t\.me\//i, "")}`;
}
