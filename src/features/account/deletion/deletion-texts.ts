/** O acesso acaba à meia-noite de Brasília: a data é a de lá, não a do aparelho (S5). */
export const ACCESS_TIMEZONE = 'America/Sao_Paulo';

/** O nome do casal em frase: "Ana e Marcos"; em lista fica "Ana & Marcos" (318(7)). */
export function coupleInSentence(name: string): string {
  return name.replace(' & ', ' e ');
}
