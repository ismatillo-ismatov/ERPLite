from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class InstallmentTariff(models.Model):
    name = models.CharField(max_length=100, unique=True)
    months = models.PositiveSmallIntegerField()
    markup_percentage = models.DecimalField(max_digits=6, decimal_places=2)
    is_active = models.BooleanField(default=True)
    description = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['months', 'markup_percentage', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(months__gt=0),
                name='installment_tariff_months_gt_zero',
            ),
            models.CheckConstraint(
                condition=Q(markup_percentage__gte=Decimal('0')),
                name='installment_tariff_markup_gte_zero',
            ),
        ]

    def __str__(self):
        return f'{self.name} ({self.months} oy, +{self.markup_percentage}%)'


class Contract(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Faol'
        COMPLETED = 'COMPLETED', 'Yopilgan'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    contract_number = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.PROTECT,
        related_name='contracts',
    )
    warehouse = models.ForeignKey(
        'inventory.Warehouse',
        on_delete=models.PROTECT,
        related_name='contracts',
    )
    customer = models.ForeignKey(
        'customers.Customer',
        on_delete=models.PROTECT,
        related_name='contracts',
    )
    tariff = models.ForeignKey(
        InstallmentTariff,
        on_delete=models.PROTECT,
        related_name='contracts',
    )
    months_snapshot = models.PositiveSmallIntegerField()
    markup_percentage_snapshot = models.DecimalField(max_digits=6, decimal_places=2)
    contract_date = models.DateField(default=timezone.localdate)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
    )

    # Financial fields (all Decimal, no penalties ever added)
    base_cash_amount = models.DecimalField(max_digits=14, decimal_places=2)
    markup_amount = models.DecimalField(max_digits=14, decimal_places=2)
    total_amount = models.DecimalField(max_digits=14, decimal_places=2)
    down_payment = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    financed_amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    remaining_amount = models.DecimalField(max_digits=14, decimal_places=2)
    total_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )

    # Optional guarantor
    guarantor_name = models.CharField(max_length=150, blank=True)
    guarantor_phone = models.CharField(max_length=30, blank=True)

    note = models.TextField(blank=True)
    cancel_reason = models.CharField(max_length=255, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cancelled_contracts',
    )
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_contracts',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(base_cash_amount__gt=Decimal('0')),
                name='contract_base_cash_amount_gt_zero',
            ),
            models.CheckConstraint(
                condition=Q(total_amount__gte=F('base_cash_amount')),
                name='contract_total_gte_base_cash',
            ),
            models.CheckConstraint(
                condition=Q(down_payment__gte=Decimal('0')),
                name='contract_down_payment_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(down_payment__lt=F('total_amount')),
                name='contract_down_payment_lt_total',
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__gte=Decimal('0')),
                name='contract_paid_amount_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__lte=F('total_amount')),
                name='contract_paid_amount_lte_total',
            ),
            models.CheckConstraint(
                condition=Q(remaining_amount__gte=Decimal('0')),
                name='contract_remaining_amount_gte_zero',
            ),
        ]
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['-created_at']),
            models.Index(fields=['branch', 'status']),
            models.Index(fields=['contract_date']),
        ]

    def __str__(self):
        return f'{self.contract_number} ({self.get_status_display()})'


class ContractItem(models.Model):
    contract = models.ForeignKey(
        Contract,
        on_delete=models.PROTECT,
        related_name='items',
    )
    product = models.ForeignKey(
        'inventory.Product',
        on_delete=models.PROTECT,
        related_name='contract_items',
    )
    unit = models.ForeignKey(
        'inventory.UnitOfMeasure',
        on_delete=models.PROTECT,
        related_name='contract_items',
    )
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cash_price = models.DecimalField(max_digits=14, decimal_places=2)
    unit_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    line_cash_total = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=Decimal('0')),
                name='contract_item_quantity_gt_zero',
            ),
        ]

    def __str__(self):
        return f'{self.contract.contract_number} - {self.product} ({self.quantity})'


class ContractItemSerial(models.Model):
    contract_item = models.ForeignKey(
        ContractItem,
        on_delete=models.PROTECT,
        related_name='item_serials',
    )
    serial_number = models.ForeignKey(
        'inventory.SerialNumber',
        on_delete=models.PROTECT,
        related_name='contract_serials',
    )
    is_returned = models.BooleanField(default=False)

    class Meta:
        ordering = ['id']
        constraints = [
            models.UniqueConstraint(
                fields=['contract_item', 'serial_number'],
                name='unique_contract_item_serial',
            ),
        ]

    def __str__(self):
        return f'{self.contract_item.contract.contract_number} - {self.serial_number.serial_number}'


class PaymentSchedule(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Kutilmoqda'
        PARTIAL = 'PARTIAL', "Qisman to‘langan"
        PAID = 'PAID', "To‘langan"

    contract = models.ForeignKey(
        Contract,
        on_delete=models.PROTECT,
        related_name='schedules',
    )
    installment_number = models.PositiveSmallIntegerField()
    due_date = models.DateField()
    planned_amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['installment_number', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['contract', 'installment_number'],
                name='unique_contract_installment_number',
            ),
            models.CheckConstraint(
                condition=Q(planned_amount__gt=Decimal('0')),
                name='payment_schedule_planned_amount_gt_zero',
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__gte=Decimal('0')),
                name='payment_schedule_paid_amount_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__lte=F('planned_amount')),
                name='payment_schedule_paid_amount_lte_planned',
            ),
        ]
        indexes = [
            models.Index(fields=['contract', 'status']),
            models.Index(fields=['due_date', 'status']),
        ]

    def __str__(self):
        return f'{self.contract.contract_number} #{self.installment_number} ({self.due_date})'


class ContractPayment(models.Model):
    class PaymentKind(models.TextChoices):
        DOWN_PAYMENT = 'DOWN_PAYMENT', "Boshlang‘ich to‘lov"
        INSTALLMENT = 'INSTALLMENT', "Oylik to‘lov"
        REFUND = 'REFUND', "Qaytarish / Bekor qilish"

    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'Naqd'
        CARD = 'CARD', 'Karta / Terminal'
        TRANSFER = 'TRANSFER', "O‘tkazma (Click/Payme/Bank)"

    contract = models.ForeignKey(
        Contract,
        on_delete=models.PROTECT,
        related_name='payments',
    )
    kind = models.CharField(
        max_length=20,
        choices=PaymentKind.choices,
    )
    method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    reference = models.CharField(max_length=100, blank=True)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='contract_payments',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0')),
                name='contract_payment_amount_gt_zero',
            ),
        ]

    def __str__(self):
        return f'{self.contract.contract_number} - {self.get_kind_display()} ({self.amount})'


class ContractPaymentAllocation(models.Model):
    payment = models.ForeignKey(
        ContractPayment,
        on_delete=models.PROTECT,
        related_name='allocations',
    )
    schedule = models.ForeignKey(
        PaymentSchedule,
        on_delete=models.PROTECT,
        related_name='allocations',
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal('0')),
                name='contract_payment_allocation_amount_gt_zero',
            ),
        ]

    def __str__(self):
        return (
            f'Payment #{self.payment_id} -> Schedule #{self.schedule.installment_number}: '
            f'{self.amount}'
        )
