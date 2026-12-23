import re

from django.conf import settings
from django.db import models
from django.db.models import Q


def normalize_phone_value(value: str) -> str:
    if not value:
        return ''
    return re.sub(r'[\s\-()]+', '', str(value).strip())


def normalize_passport_value(value: str) -> str:
    if not value:
        return ''
    return re.sub(r'[\s\-]+', '', str(value).strip()).upper()


def normalize_pinfl_value(value: str) -> str:
    if not value:
        return ''
    return re.sub(r'\s+', '', str(value).strip())


class Customer(models.Model):
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=30, unique=True)
    extra_phone = models.CharField(max_length=30, blank=True)
    passport_series_number = models.CharField(max_length=20, blank=True)
    pinfl = models.CharField(max_length=14, blank=True)
    address = models.TextField(blank=True)
    workplace = models.CharField(max_length=255, blank=True)
    notes = models.TextField(blank=True)

    is_blacklisted = models.BooleanField(default=False)
    blacklist_reason = models.CharField(max_length=255, blank=True)
    blacklisted_at = models.DateTimeField(null=True, blank=True)
    blacklisted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='blacklisted_customers',
    )

    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_customers',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['passport_series_number'],
                condition=~Q(passport_series_number=''),
                name='unique_non_empty_customer_passport',
            ),
            models.UniqueConstraint(
                fields=['pinfl'],
                condition=~Q(pinfl=''),
                name='unique_non_empty_customer_pinfl',
            ),
        ]
        indexes = [
            models.Index(fields=['full_name']),
            models.Index(fields=['is_blacklisted', 'is_active']),
        ]

    def save(self, *args, **kwargs):
        self.full_name = (self.full_name or '').strip()
        self.phone = normalize_phone_value(self.phone)
        self.extra_phone = normalize_phone_value(self.extra_phone)
        self.passport_series_number = normalize_passport_value(
            self.passport_series_number
        )
        self.pinfl = normalize_pinfl_value(self.pinfl)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.full_name} ({self.phone})'
