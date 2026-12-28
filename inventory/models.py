from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q


class Branch(models.Model):
    name = models.CharField(max_length=255)
    address = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.name


class Warehouse(models.Model):
    class WarehouseType(models.TextChoices):
        MAIN = 'MAIN', 'Asosiy ombor'
        SHOWROOM = 'SHOWROOM', "Do'kon/Vitrina"
        DEFECT = 'DEFECT', 'Brak/Qaytarilgan'

    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name='warehouses',
    )
    name = models.CharField(max_length=255)
    warehouse_type = models.CharField(
        max_length=20,
        choices=WarehouseType.choices,
        default=WarehouseType.MAIN,
    )
    is_active = models.BooleanField(default=True)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return f'{self.branch} - {self.name}'


class Category(models.Model):
    name = models.CharField(max_length=255)
    parent = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        related_name='children',
        on_delete=models.CASCADE,
    )
    is_active = models.BooleanField(default=True)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.name


class UnitOfMeasure(models.Model):
    name = models.CharField(max_length=50)
    short_name = models.CharField(max_length=10)
    is_active = models.BooleanField(default=True)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.short_name


class Product(models.Model):
    name = models.CharField(max_length=255)
    category = models.ForeignKey(Category, on_delete=models.PROTECT)
    base_unit = models.ForeignKey(
        UnitOfMeasure,
        on_delete=models.PROTECT,
        related_name='+',
    )
    sku = models.CharField(max_length=50, unique=True, blank=True, null=True)
    min_stock = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    is_active = models.BooleanField(default=True)
    is_serialized = models.BooleanField(default=False)
    legacy_id = models.IntegerField(null=True, blank=True, unique=True)

    def __str__(self):
        return self.name


class ProductUnit(models.Model):
    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='units',
    )
    unit = models.ForeignKey(UnitOfMeasure, on_delete=models.PROTECT)
    conversion_factor = models.DecimalField(max_digits=10, decimal_places=4)

    class Meta:
        unique_together = ('product', 'unit')
        constraints = [
            models.CheckConstraint(
                condition=Q(conversion_factor__gt=Decimal('0')),
                name='product_unit_conversion_factor_gt_zero',
            ),
        ]

    def __str__(self):
        return f'{self.product} - {self.unit}'


class Stock(models.Model):
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        related_name='stocks',
    )
    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='stocks',
    )
    quantity = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    avg_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )

    class Meta:
        unique_together = ('warehouse', 'product')
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gte=Decimal('0')),
                name='stock_quantity_gte_zero',
            ),
            models.CheckConstraint(
                condition=Q(avg_cost__gte=Decimal('0')),
                name='stock_avg_cost_gte_zero',
            ),
        ]

    def __str__(self):
        return f'{self.warehouse} - {self.product} : {self.quantity}'


class SerialNumber(models.Model):
    class Status(models.TextChoices):
        IN_STOCK = 'IN_STOCK', 'Omborda'
        RESERVED = 'RESERVED', 'Band qilingan'
        SOLD = 'SOLD', 'Sotilgan'
        DEFECT = 'DEFECT', 'Nuqsonli'
        LOST = 'LOST', "Yo'qolgan"

    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='serial_numbers',
    )
    serial_number = models.CharField(max_length=100, unique=True)
    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='serial_numbers',
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.IN_STOCK,
    )
    cost_price = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.product} - {self.serial_number} ({self.status})'


class StockMovement(models.Model):
    class MovementType(models.TextChoices):
        IN = 'IN', 'Kirim'
        OUT = 'OUT', 'Chiqim'

    class Reason(models.TextChoices):
        PURCHASE = 'PURCHASE', 'Xarid'
        SALE = 'SALE', 'Sotish'
        RETURN = 'RETURN', 'Qaytarish'
        ADJUSTMENT = 'ADJUSTMENT', 'Tuzatish/Inventarizatsiya'
        TRANSFER = 'TRANSFER', "Ko'chirish"

    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT)
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    unit = models.ForeignKey(UnitOfMeasure, on_delete=models.PROTECT)
    quantity = models.DecimalField(max_digits=14, decimal_places=4)
    base_quantity = models.DecimalField(max_digits=14, decimal_places=4)
    unit_cost = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    movement_type = models.CharField(max_length=3, choices=MovementType.choices)
    reason = models.CharField(
        max_length=20,
        choices=Reason.choices,
        default=Reason.ADJUSTMENT,
    )
    serial_number = models.ForeignKey(
        SerialNumber,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
    )
    reference_type = models.CharField(max_length=50, blank=True)
    reference_id = models.PositiveBigIntegerField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=[
                    'warehouse',
                    'product',
                    'movement_type',
                    'reference_type',
                    'reference_id',
                ],
                condition=(
                    ~Q(reference_type='')
                    & Q(reference_id__isnull=False)
                    & Q(serial_number__isnull=True)
                ),
                name='unique_non_serialized_movement_per_reference',
            ),
            models.UniqueConstraint(
                fields=[
                    'warehouse',
                    'product',
                    'movement_type',
                    'serial_number',
                    'reference_type',
                    'reference_id',
                ],
                condition=(
                    ~Q(reference_type='')
                    & Q(reference_id__isnull=False)
                    & Q(serial_number__isnull=False)
                ),
                name='unique_serialized_movement_per_reference',
            ),
        ]

    def __str__(self):
        return f'{self.get_movement_type_display()} - {self.product} ({self.quantity})'


class InventoryCount(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Qoralama'
        IN_PROGRESS = 'IN_PROGRESS', 'Jarayonda'
        COMPLETED = 'COMPLETED', 'Yakunlangan'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        related_name='inventory_counts',
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_inventory_counts',
    )
    completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='completed_inventory_counts',
    )
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['warehouse'],
                condition=Q(status='IN_PROGRESS'),
                name='unique_in_progress_inventory_count_per_warehouse',
            ),
        ]

    def __str__(self):
        return f'Sanoq #{self.pk} - {self.warehouse} ({self.get_status_display()})'


class InventoryCountItem(models.Model):
    inventory_count = models.ForeignKey(
        InventoryCount,
        on_delete=models.CASCADE,
        related_name='items',
    )
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    system_quantity = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    actual_quantity = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        null=True,
        blank=True,
    )
    delta_quantity = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    expected_quantity = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    difference = models.DecimalField(
        max_digits=14,
        decimal_places=4,
        default=Decimal('0'),
    )
    counted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ('inventory_count', 'product')

    def __str__(self):
        return f'{self.inventory_count} - {self.product}'


class InventoryCountSerial(models.Model):
    class MatchStatus(models.TextChoices):
        PENDING = 'PENDING', 'Kutilmoqda'
        MATCHED = 'MATCHED', 'Mos keldi'
        MISSING = 'MISSING', "Yo'qolgan"
        SURPLUS = 'SURPLUS', 'Ortiqcha'
        SOLD_AFTER_SCAN = 'SOLD_AFTER_SCAN', 'Skanerdan keyin sotilgan'

    count_item = models.ForeignKey(
        InventoryCountItem,
        on_delete=models.CASCADE,
        related_name='scanned_serials',
    )
    serial_number = models.CharField(max_length=100)
    scanned_at = models.DateTimeField(auto_now_add=True)
    match_status = models.CharField(
        max_length=20,
        choices=MatchStatus.choices,
        default=MatchStatus.PENDING,
    )

    class Meta:
        unique_together = ('count_item', 'serial_number')

    def __str__(self):
        return f'{self.count_item.product} - {self.serial_number} ({self.match_status})'
