from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class PriceType(models.Model):
    name = models.CharField(max_length=100, unique=True)
    code = models.CharField(max_length=50, unique=True)
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    description = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.name} ({self.code})'


class MarkupCategory(models.Model):
    name = models.CharField(max_length=50, unique=True)
    percentage = models.DecimalField(max_digits=6, decimal_places=2)
    is_active = models.BooleanField(default=True)
    description = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(percentage__gte=Decimal('0')),
                name='markup_category_percentage_gte_zero',
            ),
        ]

    def __str__(self):
        return f'{self.name} (+{self.percentage}%)'


class ProductPrice(models.Model):
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.PROTECT,
        related_name='prices',
    )
    price_type = models.ForeignKey(
        PriceType,
        on_delete=models.PROTECT,
        related_name='product_prices',
    )
    price = models.DecimalField(max_digits=14, decimal_places=2)
    cost_snapshot = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    markup_category = models.ForeignKey(
        MarkupCategory,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='product_prices',
    )
    markup_percentage_snapshot = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )
    is_below_cost = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    valid_from = models.DateTimeField(default=timezone.now)
    valid_to = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_prices',
    )
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['-valid_from', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(price__gt=Decimal('0')),
                name='product_price_gt_zero',
            ),
            models.UniqueConstraint(
                fields=['product', 'price_type'],
                condition=Q(is_active=True),
                name='unique_active_product_price',
            ),
        ]
        indexes = [
            models.Index(fields=['product', 'price_type', 'is_active']),
            models.Index(fields=['-valid_from']),
        ]

    def __str__(self):
        status_label = 'Faol' if self.is_active else 'Arxiv'
        return f'{self.product} - {self.price_type.name}: {self.price} ({status_label})'
