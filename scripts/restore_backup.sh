#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Foydalanish: $0 /path/to/erplite_backup_YYYYMMDD_HHMMSS.sql.gz"
  exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "$BACKUP_FILE" ]; then
  echo "Xatolik: Fayl topilmadi: $BACKUP_FILE"
  exit 1
fi

if [[ "$BACKUP_FILE" != *.gz ]]; then
  echo "Xatolik: Fayl .sql.gz formatida bo'lishi kerak"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "================================================================"
echo "DIQQAT! Ushbu amal mavjud PostgreSQL ma'lumotlar bazasini"
echo "quyidagi zaxira nusxa bilan tiklaydi (o'zgartiradi):"
echo "  Fayl: $BACKUP_FILE"
echo "================================================================"
read -r -p "Davom etish uchun 'HA' deb yozing: " CONFIRM

if [ "$CONFIRM" != "HA" ]; then
  echo "Tiklash bekor qilindi."
  exit 0
fi

echo "Tiklash jarayoni boshlandi..."
cd "$PROJECT_DIR"
gunzip -c "$BACKUP_FILE" | docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
echo "Ma'lumotlar bazasi muvaffaqiyatli tiklandi!"
