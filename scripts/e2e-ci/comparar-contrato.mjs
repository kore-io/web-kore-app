// A trava do contrato no E2E (preparar-api.sh): compara o openapi.json da API com a cópia do web.
// Só o texto de documentação (`summary` e `description`) pode diferir; rota, campo, tipo,
// obrigatoriedade e o resto, não. Uso: node comparar-contrato.mjs <da API> <do web>; sai com 1 se diferem.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DOCUMENTATION = new Set(['summary', 'description']);
/** Dentro destes, as chaves são nomes da API: um campo pode se chamar `description`. */
const NAMES = new Set([
  'properties',
  'patternProperties',
  'paths',
  'schemas',
  'responses',
  'parameters',
  'requestBodies',
  'headers',
  'examples',
  'securitySchemes',
  'callbacks',
  'content',
  'mapping',
]);
/** Valores, e não descrições do contrato: comparados inteiros. */
const VALUES = new Set(['example', 'default', 'enum', 'const', 'value']);

/** @typedef {'schema' | 'names' | 'value'} Kind O que são as chaves do objeto. */

/** @param {{ key: string, kind: Kind }} input @returns {Kind} */
function kindOf({ key, kind }) {
  if (kind === 'value') return 'value';
  if (kind === 'names') return 'schema';
  if (VALUES.has(key)) return 'value';
  return NAMES.has(key) ? 'names' : 'schema';
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Os caminhos em que os dois contratos diferem, sem contar a documentação. A ordem das chaves não
 * conta; a das listas, sim.
 * @param {{ api: unknown, web: unknown, path?: string, kind?: Kind }} input
 * @returns {string[]}
 */
export function contractDifferences({ api, web, path = '', kind = 'schema' }) {
  if (isObject(api) && isObject(web)) {
    return [...new Set([...Object.keys(api), ...Object.keys(web)])].flatMap((key) => {
      if (kind === 'schema' && DOCUMENTATION.has(key)) return [];
      const at = path ? `${path} > ${key}` : key;
      if (!Object.hasOwn(api, key)) return [`${at} (só no web)`];
      if (!Object.hasOwn(web, key)) return [`${at} (só na API)`];
      return contractDifferences({
        api: api[key],
        web: web[key],
        path: at,
        kind: kindOf({ key, kind }),
      });
    });
  }
  if (Array.isArray(api) && Array.isArray(web) && api.length === web.length) {
    // Os itens de uma lista (allOf, parameters de uma rota) são objetos do contrato, e não nomes.
    const itemKind = kind === 'names' ? 'schema' : kind;
    return api.flatMap((item, index) =>
      contractDifferences({
        api: item,
        web: web[index],
        path: `${path}[${index}]`,
        kind: itemKind,
      }),
    );
  }
  return JSON.stringify(api) === JSON.stringify(web) ? [] : [path];
}

const SHOWN = 20;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [api, web] = process.argv.slice(2, 4).map((file) => JSON.parse(readFileSync(file, 'utf8')));
  if (!api || !web) {
    console.error('Uso: node comparar-contrato.mjs <openapi.json da API> <openapi.json do web>');
    process.exit(2);
  }
  const differences = contractDifferences({ api, web });
  for (const item of differences.slice(0, SHOWN)) console.error(`- ${item}`);
  if (differences.length > SHOWN) console.error(`… e mais ${differences.length - SHOWN}`);
  process.exit(differences.length > 0 ? 1 : 0);
}
