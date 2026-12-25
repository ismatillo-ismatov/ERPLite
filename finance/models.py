from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class PaymentMethod(models.TextChoices):
    CASH = 'CASH', 'Naqd'
    CARD = 'CARD', 'Karta / Terminal'
    TRANSFER = 'TRANSFER', "O‘tkazma (Click/Payme/Bank)"


class Cashbox(models.Model):
    branch = models.OneToOneField(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='cashbox',
    )
    cash_balance = models.DecimalField(
        max_digits=16,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    card_balance = models.DecimalField(
        max_digits=16,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    transfer_balance = models.DecimalField(
        max_digits=16,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['branch__name', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(cash_balance__gte=Decimal('0.00')),
                name='cashbox_cash_balance_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(card_balance__gte=Decimal('0.00')),
                name='cashbox_card_balance_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(transfer_balance__gte=Decimal('0.00')),
                name='cashbox_transfer_balance_gte_zero',
            ),
        ]

    @property
    def total_balance(self) -> Decimal:
        return self.cash_balance + self.card_balance + self.transfer_balance

    def __str__(self):
        return f'Kassa — {self.branch.name} ({self.total_balance})'


class ExpenseCategory(models.Model):
    name = models.CharField(max_length=100, unique=True)
    is_active = models.BooleanField(default=True)
    description = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']

    def __str__(self):
        return self.name


class Expense(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Faol'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    expense_number = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='expenses',
    )
    cashbox = models.ForeignKey(
        Cashbox,
        on_delete=models.PROTECT,
        related_name='expenses',
    )
    category = models.ForeignKey(
        ExpenseCategory,
        on_delete=models.PROTECT,
        related_name='expenses',
    )
    method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    expense_date = models.DateField(default=timezone.localdate)
    description = models.CharField(max_length=255)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    cancel_reason = models.CharField(max_length=255, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cancelled_expenses',
    )
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_expenses',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-expense_date', '-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0.00')),
                name='expense_amount_gt_zero',
            ),
        ]
        indexes = [
            models.Index(fields=['branch', 'status']),
            models.Index(fields=['expense_date']),
            models.Index(fields=['category']),
            models.Index(fields=['-created_at']),
        ]

    def __str__(self):
        return f'{self.expense_number} ({self.amount} - {self.get_status_display()})'


class Encashment(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Tasdiq kutilmoqda'
        CONFIRMED = 'CONFIRMED', 'Qabul qilindi'
        REJECTED = 'REJECTED', 'Rad etildi'

    encashment_number = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='encashments',
    )
    cashbox = models.ForeignKey(
        Cashbox,
        on_delete=models.PROTECT,
        related_name='encashments',
    )
    method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_encashments',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='confirmed_encashments',
    )
    confirmed_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0.00')),
                name='encashment_amount_gt_zero',
            ),
        ]
        indexes = [
            models.Index(fields=['branch', 'status']),
            models.Index(fields=['status']),
            models.Index(fields=['-created_at']),
        ]

    def __str__(self):
        return f'{self.encashment_number} ({self.amount} - {self.get_status_display()})'


class CashTransaction(models.Model):
    class Direction(models.TextChoices):
        IN = 'IN', 'Kirim'
        OUT = 'OUT', 'Chiqim'

    class SourceType(models.TextChoices):
        CASH_SALE = 'CASH_SALE', 'Naqd savdo'
        CASH_SALE_RETURN = 'CASH_SALE_RETURN', 'Naqd savdo qaytarish'
        CONTRACT_DOWN_PAYMENT = 'CONTRACT_DOWN_PAYMENT', "Shartnoma boshlang‘ich to‘lovi"
        CONTRACT_INSTALLMENT = 'CONTRACT_INSTALLMENT', "Shartnoma oylik to‘lovi"
        CONTRACT_REFUND = 'CONTRACT_REFUND', 'Shartnoma bekor qilish / qaytarish'
        EXPENSE = 'EXPENSE', 'Xarajat'
        EXPENSE_CANCEL = 'EXPENSE_CANCEL', 'Xarajat bekor qilindi'
        ENCASHMENT = 'ENCASHMENT', 'Inkassatsiya'
        MANUAL_IN = 'MANUAL_IN', "Qo‘lda kirim"
        MANUAL_OUT = 'MANUAL_OUT', "Qo‘lda chiqim"

    transaction_number = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='cash_transactions',
    )
    cashbox = models.ForeignKey(
        Cashbox,
        on_delete=models.PROTECT,
        related_name='transactions',
    )
    direction = models.CharField(
        max_length=10,
        choices=Direction.choices,
    )
    method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    balance_after = models.DecimalField(max_digits=16, decimal_places=2)
    source_type = models.CharField(
        max_length=32,
        choices=SourceType.choices,
    )
    cash_sale = models.ForeignKey(
        'sales.CashSale',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cash_transactions',
    )
    contract = models.ForeignKey(
        'contracts.Contract',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cash_transactions',
    )
    expense = models.ForeignKey(
        Expense,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cash_transactions',
    )
    encashment = models.ForeignKey(
        Encashment,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cash_transactions',
    )
    reference = models.CharField(max_length=100, blank=True)
    description = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='cash_transactions',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0.00')),
                name='cash_transaction_amount_gt_zero',
            ),
        ]
        indexes = [
            models.Index(fields=['branch', '-created_at']),
            models.Index(fields=['direction']),
            models.Index(fields=['method']),
            models.Index(fields=['source_type']),
            models.Index(fields=['-created_at']),
        ]

    def __str__(self):
        return f'{self.transaction_number} ({self.direction} {self.amount})'
