from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class CashSale(models.Model):
    class Status(models.TextChoices):
        PENDING_DISCOUNT = 'PENDING_DISCOUNT', "Chegirma tasdig‘ini kutmoqda"
        COMPLETED = 'COMPLETED', "Yakunlangan"
        REJECTED = 'REJECTED', "Rad etilgan"
        PARTIALLY_RETURNED = 'PARTIALLY_RETURNED', "Qisman qaytarilgan"
        RETURNED = 'RETURNED', "Qaytarilgan"

    sale_number = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='cash_sales',
    )
    warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.PROTECT,
        related_name='cash_sales',
    )
    customer = models.ForeignKey(
        'customers.Customer',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cash_sales',
    )
    status = models.CharField(
        max_length=25,
        choices=Status.choices,
        default=Status.COMPLETED,
    )
    subtotal_amount = models.DecimalField(max_digits=14, decimal_places=2)
    discount_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_amount = models.DecimalField(max_digits=14, decimal_places=2)
    total_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    is_below_cost = models.BooleanField(default=False)
    discount_reason = models.CharField(max_length=255, blank=True)
    discount_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='approved_sales',
    )
    discount_approved_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=255, blank=True)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_sales',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(subtotal_amount__gte=Decimal('0')),
                name='cash_sale_subtotal_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__gte=Decimal('0')),
                name='cash_sale_discount_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(total_amount__gte=Decimal('0')),
                name='cash_sale_total_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__lte=F('subtotal_amount')),
                name='cash_sale_discount_lte_subtotal',
            ),
        ]
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['-created_at']),
            models.Index(fields=['branch', 'status']),
        ]

    def __str__(self):
        return f'{self.sale_number} ({self.get_status_display()})'


class CashSaleItem(models.Model):
    sale = models.ForeignKey(
        CashSale,
        on_delete=models.PROTECT,
        related_name='items',
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.PROTECT,
        related_name='cash_sale_items',
    )
    unit = models.ForeignKey(
        'inventory.UnitOfMeasure',
        on_delete=models.PROTECT,
        related_name='cash_sale_items',
    )
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    returned_quantity = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        default=Decimal('0.000'),
    )
    unit_price = models.DecimalField(max_digits=14, decimal_places=2)
    unit_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    line_total = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=Decimal('0')),
                name='cash_sale_item_quantity_gt_zero',
            ),
            models.CheckConstraint(
                condition=Q(returned_quantity__gte=Decimal('0')),
                name='cash_sale_item_returned_qty_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(returned_quantity__lte=F('quantity')),
                name='cash_sale_item_returned_lte_qty',
            ),
        ]

    def __str__(self):
        return f'{self.sale.sale_number} - {self.product} ({self.quantity})'


class CashSaleItemSerial(models.Model):
    sale_item = models.ForeignKey(
        CashSaleItem,
        on_delete=models.PROTECT,
        related_name='item_serials',
    )
    serial_number = models.ForeignKey(
        'inventory.SerialNumber',
        on_delete=models.PROTECT,
        related_name='cash_sale_serials',
    )
    is_returned = models.BooleanField(default=False)

    class Meta:
        ordering = ['id']
        constraints = [
            models.UniqueConstraint(
                fields=['sale_item', 'serial_number'],
                name='unique_sale_item_serial',
            ),
        ]

    def __str__(self):
        return f'{self.sale_item.sale.sale_number} - {self.serial_number.serial_number}'


class CashSalePayment(models.Model):
    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'Naqd'
        CARD = 'CARD', 'Karta / Terminal'
        TRANSFER = 'TRANSFER', "O‘tkazma (Click/Payme/Bank)"

    sale = models.ForeignKey(
        CashSale,
        on_delete=models.PROTECT,
        related_name='payments',
    )
    method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    reference = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0')),
                name='cash_sale_payment_amount_gt_zero',
            ),
        ]

    def __str__(self):
        return f'{self.sale.sale_number} - {self.get_method_display()}: {self.amount}'


class CashSaleReturn(models.Model):
    sale = models.ForeignKey(
        CashSale,
        on_delete=models.PROTECT,
        related_name='returns',
    )
    refund_amount = models.DecimalField(max_digits=14, decimal_places=2)
    refund_method = models.CharField(
        max_length=20,
        choices=CashSalePayment.PaymentMethod.choices,
    )
    reason = models.CharField(max_length=255)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='cash_sale_returns',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(refund_amount__gte=Decimal('0')),
                name='cash_sale_return_amount_gte_zero',
            ),
        ]

    def __str__(self):
        return f'Vozvrat {self.sale.sale_number} ({self.refund_amount})'
