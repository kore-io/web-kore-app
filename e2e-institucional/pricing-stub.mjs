// Stub do GET /v1/pricing para o E2E do Site Institucional sem a API (CI). A resposta sai
// dos exemplos do PricingResponse em api/openapi.json, a mesma cópia que gera o client.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const { components } = JSON.parse(
  readFileSync(new URL('../api/openapi.json', import.meta.url), 'utf8'),
);

function exampleOf({ name, schema }) {
  if ('example' in schema) return schema.example;
  const ref = schema.$ref ?? schema.allOf?.[0]?.$ref;
  const target = ref ? components.schemas[ref.split('/').at(-1)] : schema;
  if (!target.properties) throw new Error(`[pricing-stub] sem exemplo no OpenAPI: ${name}`);
  return Object.fromEntries(
    Object.entries(target.properties).map(([key, value]) => [
      key,
      exampleOf({ name: `${name}.${key}`, schema: value }),
    ]),
  );
}

const body = JSON.stringify(
  exampleOf({ name: 'PricingResponse', schema: components.schemas.PricingResponse }),
);
const { port } = new URL(process.env.VITE_API_URL ?? 'http://localhost:3000');

createServer((request, response) => {
  const found = request.method === 'GET' && request.url === '/v1/pricing';
  // Como a API para origens fora do app: `*`, sem credenciais (decisão 377).
  response.writeHead(found ? 200 : 404, {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(found ? body : '{}');
}).listen(Number(port), 'localhost');
