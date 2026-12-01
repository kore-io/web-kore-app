import type { WeddingPixKeyResponse } from '../../../shared/api/generated/model';

/**
 * Como a chave Pix está para o site mostrar os presentes (G2 RN08): `active` com chave em
 * vigor, `pending` com a primeira chave esperando o link, `missing` sem chave nem pedido, e
 * `unknown` enquanto carrega ou quando o suporte vê o casal (a chave não aparece: G1 RN12).
 */
export function giftKeyState({
  pixKey,
}: {
  pixKey: WeddingPixKeyResponse | undefined;
}): 'active' | 'pending' | 'missing' | 'unknown' {
  if (!pixKey || pixKey.restricted) return 'unknown';
  if (pixKey.current) return 'active';
  return pixKey.pending ? 'pending' : 'missing';
}
