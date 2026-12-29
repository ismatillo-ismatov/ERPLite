#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="$PROJECT_DIR/backups"
LOG_FILE="$BACKUP_DIR/cron.log"

mkdir -p "$BACKUP_DIR"

{
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Kunlik backup boshlandi..."
  cd "$PROJECT_DIR"
  docker compose exec -T django-web python manage.py create_db_backup --scheduled
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Kunlik backup yakunlandi."
} >> "$LOG_FILE" 2>&1
