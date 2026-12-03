/** Os limites do Ajustar comissão (decisão 423(13)): de R$ 0,01 a R$ 100.000,00. */
const MAX_CENTS = 10_000_000;

/** "50", "50,4" ou "R$ 1.234,56" em centavos; nulo fora do formato ou dos limites. */
export function parseAdjustment(text: string): number | null {
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text.replace(/R\$|\s/g, ''));
  if (!match) return null;
  const [, reais = '', cents = ''] = match;
  const value = Number(reais.replaceAll('.', '')) * 100 + Number(cents.padEnd(2, '0'));
  return value >= 1 && value <= MAX_CENTS ? value : null;
}
