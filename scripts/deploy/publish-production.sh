#!/usr/bin/env bash
# Publica o app e o site em produção, só pelo PO (decisões 522(1) e 525). Rollback: o mesmo
# comando com a versão anterior. Publica o pacote que o CI da production construiu e testou;
# nada é construído aqui. Precisa de git, gh (com login), pnpm, unzip e curl.
# Instalar a cópia, uma vez:  scripts/deploy/publish-production.sh --install
# Uso, pela cópia:  ~/.local/share/kore-web/publish <sha completo> [app|site]   (os dois, sem o segundo)
set -euo pipefail
usage() { sed -n '2,7p' "$0" >&2; exit 2; }
fail() { echo "$1" >&2; exit 1; }
# O token só existe depois da confirmação, e só para o Wrangler.
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL

repository=kore-io/web-kore-app
home="${KORE_PUBLISH_HOME:-$HOME/.local/share/kore-web}"
# Os arquivos da cópia, com o caminho que têm no repositório.
tool=(scripts/deploy/publish-production.sh scripts/deploy/wrangler/package.json scripts/deploy/wrangler/pnpm-lock.yaml)

# Um clone próprio: não lê a configuração nem os hooks do repositório de trabalho.
code() { git --no-pager --git-dir="$home/repo.git" "$@"; }
# O nome inteiro do ref: uma tag chamada production não pode entrar no lugar da branch.
production=refs/heads/production
update_code() { code fetch --quiet --no-tags origin "+$production:$production"; }
# Mensagem de commit e diff vêm de fora: sem caractere de controle, que esconderia linhas.
plain() { LC_ALL=C tr -d '\000-\010\013-\037\177'; }
copy_tool() {
  local path
  for path in "${tool[@]}"; do
    mkdir -p "$home/tool/$(dirname "$path")"
    code show "$production:$path" > "$home/tool/$path.new"
    # Arquivo novo no lugar do antigo: o bash ainda está lendo este.
    mv "$home/tool/$path.new" "$home/tool/$path"
  done
  chmod 755 "$home/tool/${tool[0]}"
  ln -sfn "tool/${tool[0]}" "$home/publish"
}

if [[ "${1:-}" == --install ]]; then
  mkdir -p "$home"
  [[ -d "$home/repo.git" ]] || git clone --quiet --bare "${KORE_PUBLISH_ORIGIN:-https://github.com/$repository.git}" "$home/repo.git"
  update_code
  copy_tool
  echo "cópia da production instalada: $home/publish"
  exit 0
fi

version="${1:-}"
[[ "$version" =~ ^[0-9a-f]{40}$ ]] || usage
case "${2:-}" in
  '') targets=(app site) ;;
  app | site) targets=("$2") ;;
  *) usage ;;
esac
[[ "$(readlink -f "$0")" == "$(readlink -f "$home/tool/${tool[0]}")" ]] ||
  fail "rode a cópia instalada, $home/publish (para instalar: $0 --install)"

update_code
changes="$(for path in "${tool[@]}"; do
  code show "$production:$path" 2>/dev/null | diff -u --label "cópia: $path" --label "production: $path" "$home/tool/$path" - || true
done)"
if [[ -n "$changes" ]]; then
  echo "O comando da production é diferente da sua cópia:"
  plain <<<"$changes"
  read -rp "Digite atualizar para trocar a cópia, ou Enter para seguir com a sua: " answer
  if [[ "$answer" == atualizar ]]; then
    copy_tool
    echo "cópia atualizada: rode o comando de novo"
    exit 0
  fi
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
declare -A host=([app]=app.kore.com.br [site]=kore.com.br)
live_version() {
  curl -fsS --max-time 10 "https://${host[$1]}/version.json?$RANDOM" 2>/dev/null |
    sed -n 's/.*"version":"\([0-9a-f]\{40\}\)".*/\1/p' || true
}

# Precisa ter sido a ponta da production. Estar no histórico não basta: um commit do meio de
# um PR, com o ci.yml alterado, e uma tag chamada production fariam um pacote falso.
tips="$(gh api --paginate "repos/$repository/activity?ref=$production&per_page=100" --jq '.[].after')"
grep -qxF "$version" <<<"$tips" || fail "o commit $version nunca foi a ponta da production"
code merge-base --is-ancestor "$version" "$production" 2>/dev/null || fail "o commit $version não está na production"

# O pacote precisa ser do CI verde deste commit. Vale o pacote mais novo: pode haver
# mais de uma corrida, e o "Re-run all jobs" deixa dois na mesma.
runs="$(gh api "repos/$repository/actions/workflows/ci.yml/runs?head_sha=$version&branch=production&event=push&status=success" \
  --jq '.workflow_runs[].id')"
[[ -n "$runs" ]] || fail "o CI da production não está verde para $version"
artifact='' digest=''
for run in $runs; do
  found="$(gh api "repos/$repository/actions/runs/$run/artifacts?name=web-production" \
    --jq '[.artifacts[] | select(.expired | not)] | sort_by(.created_at) | last // empty | "\(.id) \(.digest)"')"
  [[ -n "$found" ]] || continue
  read -r artifact digest <<<"$found"
  break
done
[[ -n "$artifact" ]] || fail "não há pacote de $version (o GitHub guarda por 90 dias): veja Rollback no README"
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
pnpm --dir "$home/tool/scripts/deploy/wrangler" install --ignore-workspace --frozen-lockfile --ignore-scripts --silent
wrangler="$home/tool/scripts/deploy/wrangler/node_modules/.bin/wrangler"

# Tudo o que entra e o que sai em relação ao que está no ar (decisão 525(1)).
show_changes() {
  local from="$1" removed sensitive
  if [[ -z "$from" ]] || ! code cat-file -e "$from^{commit}" 2>/dev/null; then
    echo "    *** ATENÇÃO: não sei que versão está no ar. Não dá para listar o que muda. ***"
    return
  fi
  [[ "$from" != "$version" ]] || { echo "    É a versão que já está no ar."; return; }
  code log --format='    + %h %cs %an: %s' "$from..$version" | plain
  removed="$(code log --format='    - %h %cs %an: %s' "$version..$from" | plain)"
  if [[ -n "$removed" ]]; then
    printf '    *** ATENÇÃO: VOLTA DE VERSÃO. Saem do ar: ***\n%s\n' "$removed"
  fi
  sensitive="$(code diff --name-only --line-prefix='      ' "$from" "$version" -- scripts/deploy .github ':(glob)deploy/*.env' | plain)"
  if [[ -n "$sensitive" ]]; then
    printf '    *** ATENÇÃO: muda como se publica ou os endereços: ***\n%s\n' "$sensitive"
  fi
}
echo "PRODUÇÃO vai para $(code log -1 --format='%h de %cs, %s' "$version" | plain)"
for target in "${targets[@]}"; do
  now="$(live_version "$target")"
  echo "  https://${host[$target]}: ${now:-versão desconhecida} -> $version"
  show_changes "$now"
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
