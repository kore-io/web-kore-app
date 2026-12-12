import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FROZEN_FIELDS, FROZEN_ROUTES } from './frozen-routes';

type Operation = { 'x-frozen-during-account-deletion'?: unknown };

/** A fonte única é a API (decisão 484(8)): uma rota nova no contrato sem tela aqui quebra. */
describe('rotas congeladas durante a exclusão da conta (Conta RN09)', () => {
  it('a lista do web é a mesma marcada no OpenAPI', () => {
    const spec = JSON.parse(readFileSync(resolve('api/openapi.json'), 'utf8')) as {
      paths: Record<string, Record<string, Operation>>;
    };
    const marked = Object.entries(spec.paths).flatMap(([path, operations]) =>
      Object.entries(operations).flatMap(([method, operation]) => {
        const mark = operation['x-frozen-during-account-deletion'];
        return mark ? [{ route: `${method} ${path}`, mark }] : [];
      }),
    );
    // `true` congela a rota; `{ field }`, só o envio do campo.
    const routes = marked.filter(({ mark }) => mark === true).map(({ route }) => route);
    const fields = Object.fromEntries(
      marked
        .filter(({ mark }) => mark !== true)
        .map(({ route, mark }) => [route, (mark as { field: string }).field]),
    );
    expect(routes.sort()).toEqual(Object.keys(FROZEN_ROUTES).sort());
    expect(fields).toEqual(FROZEN_FIELDS);
  });
});
