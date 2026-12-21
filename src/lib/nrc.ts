// Zambian NRC: 123456/78/9. Digits only, slashes added automatically.
export const nrcDigits = (v: string) => v.replace(/\D/g, '').slice(0, 9);
export function formatNrc(v: string): string {
  const d = nrcDigits(v);
  if (d.length <= 6) return d;
  if (d.length <= 8) return `${d.slice(0, 6)}/${d.slice(6)}`;
  return `${d.slice(0, 6)}/${d.slice(6, 8)}/${d.slice(8)}`;
}
export const isValidNrc = (v: string) => nrcDigits(v).length === 9 && v.replace(/\D/g, '').length === 9;
