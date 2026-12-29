# ERPLite — Avtomatik Backup va Tiklash qo‘llanmasi

1. Skriptlarga bajarish huquqini bering: `chmod +x scripts/daily_backup.sh scripts/restore_backup.sh`
2. Cron jadvalini oching: `crontab -e`
3. Har kuni soat 02:00 da avtomatik zaxira nusxa olish uchun qator qo‘shing:
   `0 2 * * * /home/ismatov/Desktop/projects/Django/ERPLite/scripts/daily_backup.sh`
4. Cron loglarini tekshirish: `tail -n 50 backups/cron.log`
5. Bazani zaxira fayldan tiklash: `./scripts/restore_backup.sh backups/erplite_backup_YYYYMMDD_HHMMSS.sql.gz`
