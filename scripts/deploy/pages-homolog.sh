#!/usr/bin/env bash
# O build que a Cloudflare roda a cada push na homolog (decisão 523). Os dois projetos de
# homologação chamam este arquivo; produção é só pelo publish-production.sh.
# Variáveis do projeto: SKIP_DEPENDENCY_INSTALL=1 e o segredo NODE_AUTH_TOKEN, só leitura
# dos pacotes (@kore-io/design).
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "${CF_PAGES_BRANCH:-}" == homolog ]] || { echo "só a branch homolog é publicada por aqui" >&2; exit 1; }
: "${NODE_AUTH_TOKEN:?falta o segredo NODE_AUTH_TOKEN no projeto da Cloudflare}"
env "npm_config_//npm.pkg.github.com/:_authToken=$NODE_AUTH_TOKEN" pnpm install --frozen-lockfile
unset NODE_AUTH_TOKEN
node scripts/deploy/build.mts homolog
