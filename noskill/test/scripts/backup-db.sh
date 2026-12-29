#!/usr/bin/env bash
# NFR-15: logical backup of the production database, in addition to the managed provider's
# automated daily backups / point-in-time recovery. Run from a scheduled job (e.g. daily).
# Usage: DATABASE_URL=postgres://... BACKUP_DIR=/backups ./scripts/backup-db.sh
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/gymlog-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$file"
pg_restore --list "$file" > /dev/null   # verify the archive is readable
echo "backup written: $file"
# Record data stays AES-256-GCM encrypted inside the dump. Store dumps in EU, encrypted storage.
find "$BACKUP_DIR" -name 'gymlog-*.dump' -mtime "+$RETENTION_DAYS" -delete
