#!/usr/bin/env bash
# Publica o app e o site em produção, só pelo PO (decisão 522(1)). Rollback: o mesmo comando
# com a versão anterior. Publica o pacote que o CI da production construiu e testou; nada é
# construído aqui. Precisa de git, gh (com login), pnpm, unzip e curl.
# Uso: scripts/deploy/publish-production.sh <sha completo> [app|site]   (sem o segundo, os dois)
set -euo pipefail
usage() { sed -n '2,6p' "$0" >&2; exit 2; }
fail() { echo "$1" >&2; exit 1; }
version="${1:-}"
[[ "$version" =~ ^[0-9a-f]{40}$ ]] || usage
case "${2:-}" in
  '') targets=(app site) ;;
  app | site) targets=("$2") ;;
  *) usage ;;
esac
repository=kore-io/web-kore-app
root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# O token só existe depois da confirmação, e só para o Wrangler.
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL

declare -A host=([app]=app.kore.com.br [site]=kore.com.br)
live_version() {
  curl -fsS --max-time 10 "https://${host[$1]}/version.json?$RANDOM" 2>/dev/null |
    sed -n 's/.*"version":"\([0-9a-f]\{40\}\)".*/\1/p' || true
}

git -C "$root" fetch --quiet origin production
git -C "$root" merge-base --is-ancestor "$version" origin/production 2>/dev/null ||
  fail "o commit $version não está na production"
git -C "$root" diff --quiet origin/production -- scripts/deploy ||
  fail "scripts/deploy daqui é diferente do da production: use a branch production atualizada"

# O pacote precisa ser do CI verde de um push na production, deste commit.
run="$(gh api "repos/$repository/actions/workflows/ci.yml/runs?head_sha=$version&branch=production&event=push&status=success" \
  --jq '.workflow_runs[0].id // empty')"
[[ "$run" =~ ^[0-9]+$ ]] || fail "o CI da production não está verde para $version"
read -r artifact digest < <(gh api "repos/$repository/actions/runs/$run/artifacts?name=web-production" \
  --jq '[.artifacts[] | select(.expired | not)] | if length == 1 then .[0] | "\(.id) \(.digest)" else empty end') ||
  fail "não há pacote de $version (o GitHub guarda por 90 dias): veja Rollback no README"
gh api "repos/$repository/actions/artifacts/$artifact/zip" > "$work/package.zip"
echo "${digest#sha256:}  $work/package.zip" | sha256sum --check --status || fail "o pacote baixado não confere com o digest"
unzip -q "$work/package.zip" -d "$work/package"
release="$(cat "$work/package/release.json")"
[[ "$release" == "{\"environment\":\"production\",\"version\":\"$version\","* ]] || fail "o pacote não é de produção ou não é de $version"
for target in "${targets[@]}"; do
  [[ -f "$work/package/$target/index.html" ]] || fail "o pacote não tem $target"
  # Sem eles, a linha da empresa some do rodapé sem aviso (decisão 504(8)).
  [[ "$target" == app || "$release" == *'"missingCompanyData":[]'* ]] ||
    fail "faltam os dados da empresa em deploy/production.env: o site não pode ir ao ar (o app pode)"
done

# Antes do token: instala a versão travada, sem rodar script de pacote.
pnpm --dir "$root/scripts/deploy/wrangler" install --ignore-workspace --frozen-lockfile --ignore-scripts --silent
wrangler="$root/scripts/deploy/wrangler/node_modules/.bin/wrangler"

echo "PRODUÇÃO: $(git -C "$root" log -1 --format='%h de %cs, %s' "$version")"
for target in "${targets[@]}"; do
  now="$(live_version "$target")"
  echo "  https://${host[$target]}: ${now:-sem versão conhecida} -> $version"
done
read -rp "Digite production para continuar: " answer
[[ "$answer" == production ]] || fail "nada foi feito"
account="${CLOUDFLARE_ACCOUNT_ID:-}"
[[ -n "$account" ]] || read -rp "Conta da Cloudflare (Account ID): " account
read -rsp "Token da Cloudflare (não aparece): " token
echo

for target in "${targets[@]}"; do
  echo "$target: enviando"
  # De dentro da pasta do pacote: o Wrangler não lê nada do repositório.
  (cd "$work/package" && CLOUDFLARE_ACCOUNT_ID="$account" CLOUDFLARE_API_TOKEN="$token" WRANGLER_SEND_METRICS=false \
    "$wrangler" pages deploy "$target" --project-name "kore-$target-production" --branch production \
    --commit-hash "$version" --commit-message "$version" --commit-dirty=false) ||
    fail "$target: a Cloudflare recusou. O que já apareceu como no ar continua no ar"
  for _ in $(seq "${KORE_LIVE_ATTEMPTS:-30}"); do
    now="$(live_version "$target")"
    [[ "$now" == "$version" ]] && break
    sleep "${KORE_LIVE_SECONDS:-5}"
  done
  [[ "$now" == "$version" ]] || fail "$target: enviado, mas https://${host[$target]} ainda responde ${now:-sem versão}: confira no painel"
  echo "$target: $version no ar"
done
