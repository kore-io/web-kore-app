#!/usr/bin/env bash
# Baixa e constrói o api-kore-api para o E2E do app no CI (decisão 506).
# Ref: em homolog e production, sempre a branch de mesmo nome da API (decisão 512). Nas
# demais, a de mesmo nome se tiver commit fora da de integração; senão a de e2e/api-ref.
# Variáveis: API_DIR (obrigatória), API_REPO, WEB_BRANCH.
set -euo pipefail

: "${API_DIR:?defina API_DIR (pasta, fora do repositório, onde a API será baixada)}"
API_REPO=${API_REPO:-https://github.com/kore-io/api-kore-api.git}
WEB_BRANCH=${WEB_BRANCH:-${GITHUB_REF_NAME:-$(git branch --show-current)}}
WEB_DIR=$(cd "$(dirname "$0")/../.." && pwd)
BASE=$(tr -d '[:space:]' <"$WEB_DIR/e2e/api-ref")

fail() {
  echo "::error::$1"
  exit 1
}

git clone --quiet "$API_REPO" "$API_DIR"
cd "$API_DIR"
git rev-parse --verify --quiet "origin/$BASE" >/dev/null ||
  fail "e2e/api-ref aponta para '$BASE', que não existe na API."

REF=$BASE
case $WEB_BRANCH in
  homolog | production)
    git rev-parse --verify --quiet "origin/$WEB_BRANCH" >/dev/null ||
      fail "A API não tem a branch '$WEB_BRANCH'."
    REF=$WEB_BRANCH
    ;;
  *)
    if [ "$WEB_BRANCH" != "$BASE" ] && git rev-parse --verify --quiet "origin/$WEB_BRANCH" >/dev/null; then
      if [ "$(git rev-list --count "origin/$BASE..origin/$WEB_BRANCH")" -gt 0 ]; then
        REF=$WEB_BRANCH
      fi
    fi
    ;;
esac
git checkout --quiet --detach "origin/$REF"

MESSAGE="API do E2E: $REF em $(git rev-parse HEAD) (web: $WEB_BRANCH, e2e/api-ref: $BASE)"
echo "::notice::$MESSAGE"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$MESSAGE" >>"$GITHUB_STEP_SUMMARY"; fi

# Só summary e description podem diferir (a documentação não muda o client).
node "$WEB_DIR/scripts/e2e-ci/comparar-contrato.mjs" openapi.json "$WEB_DIR/api/openapi.json" ||
  fail "Contrato divergente: api/openapi.json do web difere do openapi.json da API em '$REF'. Rode pnpm api:sync com a API nessa ref, ou ajuste e2e/api-ref."

pnpm install --frozen-lockfile
pnpm build
# Só chaves de desenvolvimento, já públicas; o rodar-suite.sh sobrepõe o que muda.
cp .env.example .env
pnpm storage:setup
