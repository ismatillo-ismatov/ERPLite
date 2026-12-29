from django.conf import settings
from django.db import models


class AuditLogQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValueError("AuditLog yozuvini o‘zgartirish taqiqlangan")

    def delete(self):
        raise ValueError("AuditLog yozuvini o‘chirish taqiqlangan")


class AuditLogManager(models.Manager):
    def get_queryset(self):
        return AuditLogQuerySet(self.model, using=self._db)

    def update(self, **kwargs):
        raise ValueError("AuditLog yozuvini o‘zgartirish taqiqlangan")

    def delete(self):
        raise ValueError("AuditLog yozuvini o‘chirish taqiqlangan")

    def bulk_update(self, objs, fields, batch_size=None):
        raise ValueError("AuditLog yozuvini o‘zgartirish taqiqlangan")


class AuditLog(models.Model):
    class Module(models.TextChoices):
        ACCOUNTS = 'ACCOUNTS', 'Xodimlar va Huquqlar'
        SETTINGS = 'SETTINGS', 'Sozlamalar'
        INVENTORY = 'INVENTORY', 'Ombor'
        PRICING = 'PRICING', 'Sotish narxlari'
        CUSTOMERS = 'CUSTOMERS', 'Mijozlar'
        SALES = 'SALES', 'Naqd savdo'
        CONTRACTS = 'CONTRACTS', 'Shartnomalar'
        FINANCE = 'FINANCE', 'Kassa va Xarajatlar'
        BACKUP = 'BACKUP', 'Zaxira nusxa (Backup)'

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    actor_name = models.CharField(max_length=150, blank=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    module = models.CharField(
        max_length=32,
        choices=Module.choices,
        db_index=True,
    )
    action = models.CharField(max_length=64, db_index=True)
    entity_type = models.CharField(max_length=64)
    entity_id = models.CharField(max_length=64, blank=True)
    entity_label = models.CharField(max_length=150, blank=True)
    summary = models.CharField(max_length=255)
    before_data = models.JSONField(null=True, blank=True)
    after_data = models.JSONField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    objects = AuditLogManager()

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['module', 'created_at']),
            models.Index(fields=['entity_type', 'entity_id']),
        ]
        verbose_name = 'Audit yozuvi'
        verbose_name_plural = 'Audit jurnali'

    def save(self, *args, **kwargs):
        if not self._state.adding or (
            self.pk is not None and AuditLog.objects.filter(pk=self.pk).exists()
        ):
            raise ValueError("AuditLog yozuvini o‘zgartirish taqiqlangan")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("AuditLog yozuvini o‘chirish taqiqlangan")

    def __str__(self):
        return f'[{self.module}] {self.action} - {self.entity_label or self.entity_type}'


class BackupRecord(models.Model):
    class TriggerType(models.TextChoices):
        MANUAL = 'MANUAL', "Qo‘lda"
        SCHEDULED = 'SCHEDULED', "Avtomatik (Kunlik)"

    class Status(models.TextChoices):
        SUCCESS = 'SUCCESS', 'Muvaffaqiyatli'
        FAILED = 'FAILED', 'Xatolik'

    filename = models.CharField(max_length=255, unique=True)
    file_size_bytes = models.BigIntegerField(default=0)
    trigger_type = models.CharField(
        max_length=20,
        choices=TriggerType.choices,
        default=TriggerType.MANUAL,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.SUCCESS,
    )
    error_message = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='created_backups',
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    is_available = models.BooleanField(default=True)

    class Meta:
        ordering = ['-created_at', '-id']
        verbose_name = 'Zaxira nusxa'
        verbose_name_plural = 'Zaxira nusxalar'

    def __str__(self):
        return f'{self.filename} ({self.status})'
