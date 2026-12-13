#!/usr/bin/env bash
# Roda uma suíte E2E do app contra a API preparada pelo preparar-api.sh, em banco novo:
#   rodar-suite.sh <smoke|e2e|f7|f9|agradecimento> [argumentos do playwright]
# Variáveis: API_DIR, PG_CONTAINER e REDIS_CONTAINER (obrigatórias); LOGS_DIR; REDIS_URL
# (obrigatória fora do CI, com o número do banco: ele é apagado).
set -euo pipefail

SUITE=${1:?uso: rodar-suite.sh smoke|e2e|f7|f9|agradecimento [argumentos]}
shift
: "${API_DIR:?}" "${PG_CONTAINER:?}" "${REDIS_CONTAINER:?}"

case $SUITE in
  smoke) APP=5173 SITE=5174 CONFIG=playwright.smoke.config.ts ;;
  e2e) APP=5173 SITE=5174 CONFIG=playwright.config.ts ;;
  f7) APP=5183 SITE=5184 CONFIG=playwright.f7.config.ts ;;
  f9) APP=5193 SITE=5194 CONFIG=playwright.f9.config.ts ;;
  agradecimento) APP=5214 SITE=5215 CONFIG=playwright.agradecimento.config.ts ;;
  *) echo "suíte desconhecida: $SUITE" && exit 2 ;;
esac
API=http://localhost:3000
DB=kore_e2e_ci_$SUITE
WEB_DIR=$(cd "$(dirname "$0")/../.." && pwd)
LOGS_DIR=${LOGS_DIR:-$(mktemp -d)}/$SUITE
mkdir -p "$LOGS_DIR"

# Uma API que já esteja na porta faria os testes passarem contra o banco errado.
if curl -s -o /dev/null -m 2 "$API/"; then
  echo "A porta 3000 já está ocupada." && exit 1
fi

# Variável de ambiente vence o .env da API.
export DATABASE_URL=postgresql://kore_api:kore_api@localhost:5433/$DB
export DATABASE_BACKOFFICE_URL=postgresql://kore_routines:kore_routines@localhost:5433/$DB
export DATABASE_MIGRATION_URL=postgresql://kore:kore@localhost:5433/$DB
# O banco do Redis é apagado: fora do CI, o 0 é o do desenvolvimento.
if [ -z "${REDIS_URL:-}" ]; then
  [ -n "${CI:-}" ] || { echo "Fora do CI, defina REDIS_URL (ex.: redis://localhost:6380/11)." && exit 1; }
  REDIS_URL=redis://localhost:6380/0
fi
export REDIS_URL
export PORT=3000 APP_URL=http://localhost:$APP SITE_URL=http://localhost:$SITE
export ALLOWED_ORIGINS=$APP_URL
# Os testes entram muitas vezes pelo mesmo IP, bem acima do limite do local.
export RATE_LIMIT_GENERAL_PER_MINUTE=1000 RATE_LIMIT_AUTH_PER_MINUTE=200 OTEL_EXPORTER=none

sql() { docker exec "$PG_CONTAINER" psql -q -v ON_ERROR_STOP=1 -U kore -d postgres -c "$1"; }
sql "drop database if exists $DB with (force)"
sql "create database $DB owner kore"
docker exec "$REDIS_CONTAINER" redis-cli -n "${REDIS_URL##*/}" flushdb >/dev/null

cd "$API_DIR"
pnpm db:setup >"$LOGS_DIR/setup.log" 2>&1 || { cat "$LOGS_DIR/setup.log" && exit 1; }
node dist/cli/seed/main >"$LOGS_DIR/seed.log" 2>&1 || { cat "$LOGS_DIR/seed.log" && exit 1; }

# No local, o `node` do Volta é um atalho que cria um filho; o kill precisa do binário.
NODE=$(volta which node 2>/dev/null || command -v node)
"$NODE" dist/main >"$LOGS_DIR/api.log" 2>&1 &
API_PID=$!
"$NODE" dist/worker >"$LOGS_DIR/worker.log" 2>&1 &
WORKER_PID=$!
stop() {
  status=$?
  # O fim dos logs da API vai para o log do job; os arquivos inteiros, para o artefato.
  if [ "$status" -ne 0 ]; then tail -n 40 "$LOGS_DIR/api.log" "$LOGS_DIR/worker.log" || true; fi
  kill "$API_PID" "$WORKER_PID" 2>/dev/null || true
  wait "$API_PID" "$WORKER_PID" 2>/dev/null || true
}
trap stop EXIT
trap 'exit 130' INT TERM

for _ in $(seq 1 90); do
  curl -s -o /dev/null -m 2 "$API/" && break
  sleep 1
done
if ! curl -s -o /dev/null -m 2 "$API/" || ! kill -0 "$API_PID" "$WORKER_PID" 2>/dev/null; then
  echo "A API ou o worker não subiu." && tail -40 "$LOGS_DIR/api.log" "$LOGS_DIR/worker.log"
  exit 1
fi

cd "$WEB_DIR"
# Lidos linha a linha: há valores com espaço, que o `source` perde.
while IFS='=' read -r key value; do
  case $key in VITE_*) export "$key=$value" ;; esac
done <.env.example
export VITE_API_URL=$API VITE_APP_URL=$APP_URL VITE_SITE_URL=$SITE_URL
export E2E_API_URL=$API E2E_SITE_URL=$SITE_URL E2E_DATABASE_BACKOFFICE_URL=$DATABASE_BACKOFFICE_URL
export F7_API_URL=$API F9_API_URL=$API AGRADECIMENTO_API_URL=$API

# Uma pasta por suíte: o Playwright apaga a saída ao começar.
pnpm exec playwright test --config "$CONFIG" --output "test-results/$SUITE" "$@"
