import gzip
import os
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone

from audit.models import AuditLog, BackupRecord


class BackupError(Exception):
    def __init__(self, message: str, record: BackupRecord | None = None):
        super().__init__(message)
        self.record = record


def get_backup_dir() -> Path:
    configured = getattr(settings, 'BACKUP_DIR', None)
    if configured:
        return Path(configured)
    return Path(settings.BASE_DIR) / 'backups'


def get_backup_retention_days() -> int:
    try:
        days = int(getattr(settings, 'BACKUP_RETENTION_DAYS', 30))
        return max(days, 1)
    except (TypeError, ValueError):
        return 30


def resolve_backup_filepath(filename: str) -> Path | None:
    """
    Path traversal himoyasi: faqat BACKUP_DIR ichidagi oddiy fayl nomini qaytaradi.
    """
    if not filename or '/' in filename or '\\' in filename or '..' in filename:
        return None
    safe_name = os.path.basename(filename)
    if safe_name != filename:
        return None

    backup_dir = get_backup_dir().resolve()
    candidate = (backup_dir / safe_name).resolve()
    if candidate.parent != backup_dir:
        return None
    return candidate


def _generate_unique_filename(backup_dir: Path) -> str:
    timestamp = timezone.localtime(timezone.now()).strftime('%Y%m%d_%H%M%S')
    base_name = f'erplite_backup_{timestamp}'
    filename = f'{base_name}.sql.gz'
    counter = 1
    while (backup_dir / filename).exists() or BackupRecord.objects.filter(
        filename=filename
    ).exists():
        filename = f'{base_name}_{counter}.sql.gz'
        counter += 1
    return filename


def _sanitize_error_message(message: str, secret: str = '') -> str:
    cleaned = (message or '').strip()
    if secret:
        cleaned = cleaned.replace(secret, '***')
    return cleaned[:2000]


def _dump_postgresql_to_gzip(db_config: dict, filepath: Path) -> None:
    host = str(db_config.get('HOST') or 'localhost')
    port = str(db_config.get('PORT') or '5432')
    user = str(db_config.get('USER') or '')
    name = str(db_config.get('NAME') or '')
    password = str(db_config.get('PASSWORD') or '')

    cmd = [
        'pg_dump',
        '-h',
        host,
        '-p',
        port,
        '-U',
        user,
        '-d',
        name,
        '--no-owner',
        '--no-acl',
    ]

    env = os.environ.copy()
    if password:
        env['PGPASSWORD'] = password

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    )
    try:
        with gzip.open(filepath, 'wb') as gz_file:
            assert proc.stdout is not None
            while True:
                chunk = proc.stdout.read(65536)
                if not chunk:
                    break
                gz_file.write(chunk)
        stderr_bytes = proc.stderr.read() if proc.stderr is not None else b''
        returncode = proc.wait()
    except Exception:
        proc.kill()
        proc.wait()
        raise
    finally:
        if proc.stdout is not None:
            proc.stdout.close()
        if proc.stderr is not None:
            proc.stderr.close()

    if returncode != 0:
        err_text = _sanitize_error_message(
            stderr_bytes.decode('utf-8', errors='replace'),
            secret=password,
        )
        raise RuntimeError(err_text or f"pg_dump xatolik bilan tugadi (kod: {returncode})")


def _dump_sqlite_to_gzip(db_config: dict, filepath: Path) -> None:
    db_name = str(db_config.get('NAME') or '')
    if db_name and db_name != ':memory:' and os.path.isfile(db_name):
        with open(db_name, 'rb') as src, gzip.open(filepath, 'wb') as dst:
            shutil.copyfileobj(src, dst)
        return

    connection.ensure_connection()
    raw_conn = connection.connection
    with gzip.open(filepath, 'wt', encoding='utf-8') as gz_file:
        for line in raw_conn.iterdump():
            gz_file.write(f'{line}\n')


def cleanup_old_backups(*, keep_days: int, exclude_id: int | None = None) -> int:
    if keep_days is None or keep_days < 0:
        return 0

    cutoff = timezone.now() - timedelta(days=keep_days)
    old_records = BackupRecord.objects.filter(
        status=BackupRecord.Status.SUCCESS,
        is_available=True,
        created_at__lt=cutoff,
    )
    if exclude_id is not None:
        old_records = old_records.exclude(pk=exclude_id)

    cleaned = 0
    for rec in old_records:
        filepath = resolve_backup_filepath(rec.filename)
        if filepath is not None and filepath.is_file():
            try:
                filepath.unlink()
            except OSError:
                continue
        rec.is_available = False
        rec.save(update_fields=['is_available'])
        cleaned += 1

    return cleaned


def create_database_backup(
    *,
    trigger_type: str = BackupRecord.TriggerType.MANUAL,
    user=None,
    keep_days: int | None = None,
    ip_address: str | None = None,
) -> BackupRecord:
    if trigger_type not in BackupRecord.TriggerType.values:
        trigger_type = BackupRecord.TriggerType.MANUAL

    effective_keep_days = (
        get_backup_retention_days() if keep_days is None else int(keep_days)
    )

    backup_dir = get_backup_dir()
    os.makedirs(backup_dir, exist_ok=True)

    filename = _generate_unique_filename(backup_dir)
    filepath = backup_dir / filename

    db_config = settings.DATABASES['default']
    engine = str(db_config.get('ENGINE') or '').lower()
    db_password = str(db_config.get('PASSWORD') or '')
    actor_obj = user if (user is not None and getattr(user, 'pk', None) is not None) else None

    try:
        if 'postgresql' in engine or 'postgis' in engine:
            _dump_postgresql_to_gzip(db_config, filepath)
        elif 'sqlite' in engine:
            _dump_sqlite_to_gzip(db_config, filepath)
        else:
            raise RuntimeError(f"Qo‘llab-quvvatlanmaydigan baza drayveri: {engine}")

        if not filepath.is_file():
            raise RuntimeError("Backup fayli yaratilmadi")

        file_size = filepath.stat().st_size
        if file_size <= 0:
            raise RuntimeError("Backup fayli bo‘sh (0 bayt)")
    except Exception as exc:
        if filepath.exists():
            try:
                filepath.unlink()
            except OSError:
                pass
        safe_error = _sanitize_error_message(str(exc), secret=db_password)
        failed_record = BackupRecord.objects.create(
            filename=filename,
            file_size_bytes=0,
            trigger_type=trigger_type,
            status=BackupRecord.Status.FAILED,
            error_message=safe_error or "Backup yaratishda noma'lum xatolik",
            created_by=actor_obj,
            is_available=False,
        )
        raise BackupError(failed_record.error_message, record=failed_record) from exc

    with transaction.atomic():
        record = BackupRecord.objects.create(
            filename=filename,
            file_size_bytes=file_size,
            trigger_type=trigger_type,
            status=BackupRecord.Status.SUCCESS,
            error_message='',
            created_by=actor_obj,
            is_available=True,
        )

        from audit.services import log_audit

        trigger_label = BackupRecord.TriggerType(trigger_type).label
        log_audit(
            module=AuditLog.Module.BACKUP,
            action='BACKUP_CREATED',
            entity_type='BackupRecord',
            entity_id=record.id,
            entity_label=record.filename,
            summary=f"Baza zaxira nusxasi yaratildi ({trigger_label}): {record.filename}",
            actor=actor_obj,
            after_data={
                'filename': record.filename,
                'file_size_bytes': record.file_size_bytes,
                'trigger_type': record.trigger_type,
                'status': record.status,
            },
            ip_address=ip_address,
        )

    cleanup_old_backups(keep_days=effective_keep_days, exclude_id=record.id)
    return record
