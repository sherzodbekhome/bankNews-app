// Lug'atdagi shablon: "{code} kursi" → "USD kursi". Noma'lum kalit o'zgarishsiz qoladi (xato darrov ko'rinsin).
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
