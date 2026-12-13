/** Os caminhos em que os dois contratos diferem, sem contar `summary` e `description`. */
export function contractDifferences(input: { api: unknown; web: unknown }): string[];
