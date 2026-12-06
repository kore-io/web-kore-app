/** O nome que o app mostra no lugar do grupo apagado a pedido do titular (253(3); 264(A)). */
export const REMOVED_GROUP_NAME = 'Grupo removido';

/**
 * Um nome sem texto é o do grupo removido: a API grava `name: null` nos avisos dele (253(3)),
 * e o `Party.name` vira "Grupo removido".
 */
export function isRemovedGroupName(name: string | null | undefined): boolean {
  return name === null || name === undefined || name === REMOVED_GROUP_NAME;
}

/** O nome para a lista: o do grupo ou "Grupo removido" (o contrato diz `string`, a API grava nulo). */
export function groupDisplayName(name: string | null | undefined): string {
  return isRemovedGroupName(name) ? REMOVED_GROUP_NAME : (name as string);
}

/** Um grupo de resposta de verdade, com o id e o nome (Central RN04); o nome é nulo se removido. */
export interface ResponseGroup {
  partyId: string;
  name: string | null;
}

/**
 * O grupo de resposta. A API também grava na central do casal os avisos de cobrança
 * (Publicar e pagar RN13), com outro formato no payload (ex.: `{ kind: 'payment_confirmed' }`),
 * que o app só desenha no front da F3.
 */
export function isResponseGroup<T>(group: T): group is T & ResponseGroup {
  if (typeof group !== 'object' || group === null) return false;
  const value = group as { partyId?: unknown; name?: unknown };
  return (
    typeof value.partyId === 'string' && (typeof value.name === 'string' || value.name === null)
  );
}

/** Os grupos, se o item é de respostas (ao menos um, todos de resposta); senão, nulo. */
export function responseGroups<T>(groups: readonly T[]): (T & ResponseGroup)[] | null {
  if (groups.length === 0 || !groups.every(isResponseGroup)) return null;
  return groups.filter(isResponseGroup);
}

/** Um item que a central e a Atividade desenham: só grupos de resposta, ao menos um. */
export function isResponseItem(groups: readonly unknown[]): boolean {
  return responseGroups(groups) !== null;
}
