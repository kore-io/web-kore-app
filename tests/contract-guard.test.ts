import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { contractDifferences } from '../scripts/e2e-ci/comparar-contrato.mjs';

/* A trava do contrato no E2E do CI: só a documentação pode diferir entre a API e o web. */

const contract = () => ({
  openapi: '3.0.0',
  info: { title: 'Kore API', description: 'A API', version: '1' },
  paths: {
    '/v1/health': {
      get: {
        summary: 'A saúde',
        description: 'Texto longo',
        parameters: [
          { name: 'page', in: 'query', description: 'A página', schema: { type: 'number' } },
        ],
        responses: { '200': { description: 'Tudo certo' } as Record<string, unknown> },
      },
    } as Record<string, unknown>,
  } as Record<string, unknown>,
  components: {
    schemas: {
      Gift: {
        type: 'object',
        description: 'Um presente',
        properties: {
          description: { type: 'string', description: 'O texto do presente' },
          cents: { type: 'number', example: { description: 'valor' } },
        } as Record<string, unknown>,
        required: ['description'],
      },
    },
  },
});
type Contract = ReturnType<typeof contract>;

/** As diferenças de um contrato igual, com uma mudança só do lado da API. */
function changed(change: (api: Contract) => void): string[] {
  const api = contract();
  change(api);
  return contractDifferences({ api, web: contract() });
}
const gift = (api: Contract) => api.components.schemas.Gift;

describe('a trava do contrato', () => {
  it('iguais, com outra ordem de chaves ou só com outra documentação: passa', () => {
    expect(changed(() => undefined)).toEqual([]);
    expect(
      changed((api) => {
        api.info.description = 'Outra';
        api.paths['/v1/health'] = {
          get: {
            responses: { '200': { description: 'Outro texto' } },
            parameters: [{ in: 'query', name: 'page', schema: { type: 'number' } }],
            summary: 'Outra saúde',
          },
        };
        gift(api).description = 'Outro';
        gift(api).properties.description = { type: 'string' };
      }),
    ).toEqual([]);
  });

  it.each<[string, (api: Contract) => void, string]>([
    ['rota nova', (api) => (api.paths['/v1/x'] = {}), 'paths > /v1/x (só na API)'],
    ['rota que saiu', (api) => delete api.paths['/v1/health'], 'paths > /v1/health (só no web)'],
    [
      'campo novo',
      (api) => (gift(api).properties.late = { type: 'boolean' }),
      'components > schemas > Gift > properties > late (só na API)',
    ],
    [
      'campo chamado description que saiu',
      (api) => delete gift(api).properties.description,
      'components > schemas > Gift > properties > description (só no web)',
    ],
    [
      'tipo de um campo chamado description',
      (api) => (gift(api).properties.description = { type: 'number' }),
      'components > schemas > Gift > properties > description > type',
    ],
    [
      'obrigatoriedade',
      (api) => gift(api).required.push('cents'),
      'components > schemas > Gift > required',
    ],
    [
      'valor de exemplo',
      (api) => (gift(api).properties.cents = { type: 'number', example: { description: 'outro' } }),
      'components > schemas > Gift > properties > cents > example > description',
    ],
  ])('%s: acusa, com o caminho', (_name, change, path) => {
    expect(changed(change)).toEqual([path]);
  });

  describe('no script do CI', () => {
    const folder = mkdtempSync(join(tmpdir(), 'kore-contrato-'));
    afterAll(() => rmSync(folder, { recursive: true, force: true }));
    const script = resolve('scripts/e2e-ci/comparar-contrato.mjs');
    const web = resolve('api/openapi.json');
    const write = (change: (api: Contract) => void) => {
      const api = JSON.parse(readFileSync(web, 'utf8')) as Contract;
      change(api);
      const file = join(folder, 'openapi.json');
      writeFileSync(file, JSON.stringify(api));
      return file;
    };

    it('o contrato de verdade: outra documentação passa, e um campo a menos reprova', () => {
      const texts = write((api) => {
        api.info.description = 'Outra';
      });
      expect(() => execFileSync('node', [script, texts, web])).not.toThrow();
      const without = write((api) => {
        const schemas = api.components.schemas as unknown as Record<
          string,
          { properties: Record<string, unknown> }
        >;
        delete schemas.CommissionPartsResponse?.properties.late;
      });
      const run = spawnSync('node', [script, without, web], { encoding: 'utf8' });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain(
        'components > schemas > CommissionPartsResponse > properties > late (só no web)',
      );
    });

    it('o preparar-api.sh usa a trava', () => {
      const prepare = readFileSync(resolve('scripts/e2e-ci/preparar-api.sh'), 'utf8');
      expect(prepare).toContain('scripts/e2e-ci/comparar-contrato.mjs" openapi.json');
    });
  });
});
