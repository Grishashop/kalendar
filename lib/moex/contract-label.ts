// У брокера после кода может идти полное описание базового актива.
export function contractLabel(name?: string): string {
  const match = name?.match(/\b([a-zA-Z]{1,6})[-‑–](\d{1,2}\.\d{2})\b/);
  return match ? `${match[1]}-${match[2]}` : "Фьючерс";
}
