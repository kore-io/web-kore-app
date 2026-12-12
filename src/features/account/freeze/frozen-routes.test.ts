import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FROZEN_ROUTES } from './frozen-routes';

type Operation = { 'x-frozen-during-account-deletion'?: unknown };

/** A fonte única é a API (decisão 484(8)): uma rota nova no contrato sem tela aqui quebra. */
describe('rotas congeladas durante a exclusão da conta (Conta RN09)', () => {
  it('a lista do web é a mesma marcada no OpenAPI', () => {
    const spec = JSON.parse(readFileSync(resolve('api/openapi.json'), 'utf8')) as {
      paths: Record<string, Record<string, Operation>>;
    };
    const marked = Object.entries(spec.paths).flatMap(([path, operations]) =>
      Object.entries(operations)
        .filter(([, operation]) => operation['x-frozen-during-account-deletion'])
        .map(([method]) => `${method} ${path}`),
    );
    expect(Object.keys(FROZEN_ROUTES).sort()).toEqual(marked.sort());
  });
});
