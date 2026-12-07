#!/bin/sh
# Proves the pre-commit hook with the real gitleaks (ADR 0031): a staged token is refused (red), and the same file
# without it is committed (green). The token is made at run time from random bytes, so no secret is ever in the
# repository. Run by the CI secret-scan job: ECHO_GITLEAKS=<binary> sh scripts/guards/prove-precommit.sh
set -eu
: "${ECHO_GITLEAKS:?set ECHO_GITLEAKS to the gitleaks binary}"
root=$(pwd)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir"
git init -q -b main
mkdir -p scripts/guards
cp -R "$root/scripts/hooks" scripts/
cp "$root/scripts/guards/guards.ts" scripts/guards/
git config user.name ci
git config user.email ci@example.test
node scripts/guards/guards.ts install >/dev/null
token="ghp_$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 36)"
printf 'export const token = "%s";\n' "$token" > leak.ts
git add leak.ts scripts
if git commit -qm leak; then echo "pre-commit proof: RED FAILED, a staged token was committed" >&2; exit 1; fi
echo "pre-commit proof: red, the staged token was refused"
printf 'export const token = process.env.TOKEN;\n' > leak.ts
git add leak.ts
git commit -qm clean
echo "pre-commit proof: green, the same file without the token was committed"
