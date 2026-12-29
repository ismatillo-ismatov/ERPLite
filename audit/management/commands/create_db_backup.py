from django.core.management.base import BaseCommand, CommandError

from audit.backup_service import (
    BackupError,
    create_database_backup,
    get_backup_retention_days,
)
from audit.models import BackupRecord


class Command(BaseCommand):
    help = "PostgreSQL ma'lumotlar bazasining siqilgan (.sql.gz) zaxira nusxasini yaratadi"

    def add_arguments(self, parser):
        parser.add_argument(
            '--scheduled',
            action='store_true',
            default=False,
            help="Avtomatik (kunlik) backup sifatida belgilash (standart holat)",
        )
        parser.add_argument(
            '--manual',
            action='store_true',
            default=False,
            help="Qo‘lda yaratilgan backup sifatida belgilash",
        )
        parser.add_argument(
            '--keep-days',
            type=int,
            default=get_backup_retention_days(),
            help="Backup fayllarni saqlash muddati (kun, standart: 30)",
        )

    def handle(self, *args, **options):
        if options['manual'] and not options['scheduled']:
            trigger_type = BackupRecord.TriggerType.MANUAL
        else:
            trigger_type = BackupRecord.TriggerType.SCHEDULED

        keep_days = options['keep_days']
        try:
            record = create_database_backup(
                trigger_type=trigger_type,
                user=None,
                keep_days=keep_days,
            )
        except BackupError as exc:
            raise CommandError(f"Backup yaratishda xatolik: {exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(
                f"Backup muvaffaqiyatli yaratildi: {record.filename} "
                f"({record.file_size_bytes} bayt, turi: {record.trigger_type})"
            )
        )
