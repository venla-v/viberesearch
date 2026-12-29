#!/usr/bin/env bash
# Restores a backup made by backup-db.sh into an EMPTY database.
# Usage: DATABASE_URL=postgres://... ./scripts/restore-db.sh backups/gymlog-....dump
# After a restore, apps whose sync cursor is ahead of the restored data automatically re-upload
# their local data (see `resync` in packages/core/src/sync/protocol.ts).
# NOTE: accounts deleted after the backup was taken must be deleted again (see docs/deployment.md).
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${1:?path to .dump file required}"
pg_restore --no-owner --clean --if-exists --exit-on-error --dbname="$DATABASE_URL" "$1"
echo "restore complete"
