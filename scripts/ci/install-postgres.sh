#!/usr/bin/env bash
# Installs Postgres 17 and pgvector on the CI runner (Ubuntu 24.04). A warm cache (~/pg-debs, restored by
# actions/cache) installs the saved .deb files directly; a cold one sets up the PGDG repository, downloads the
# packages into ~/pg-debs for the next run, then installs them. If a cached install fails, it falls back to the
# cold path, so a bad cache costs time, never a red build. The cache key names the week (ci.yml), so it is rebuilt
# from PGDG at least weekly; the installed versions are printed at the end.
set -euo pipefail
DEBS="$HOME/pg-debs"
PKGS=(postgresql-17 postgresql-17-pgvector)
cold() {
  sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
  mkdir -p "$DEBS/partial"
  sudo apt-get install -y --no-install-recommends --download-only -o "Dir::Cache::archives=$DEBS" "${PKGS[@]}"
  sudo rm -rf "$DEBS/partial" "$DEBS/lock"
  sudo chown -R "$(id -u):$(id -g)" "$DEBS"
  sudo apt-get install -y --no-install-recommends "${PKGS[@]}"
}
if compgen -G "$DEBS/*.deb" > /dev/null; then
  echo "Installing Postgres 17 from $(ls "$DEBS"/*.deb | wc -l) cached packages"
  sudo apt-get install -y --no-install-recommends "$DEBS"/*.deb || { echo 'cached install failed; installing from PGDG'; rm -rf "$DEBS"; cold; }
else
  cold
fi
test -x /usr/lib/postgresql/17/bin/postgres
/usr/lib/postgresql/17/bin/postgres --version
dpkg-query -W -f='${Package} ${Version}\n' "${PKGS[@]}"
