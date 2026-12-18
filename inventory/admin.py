from django.contrib import admin

from .models import (
    Branch,
    Category,
    InventoryCount,
    InventoryCountItem,
    InventoryCountSerial,
    Product,
    ProductUnit,
    SerialNumber,
    Stock,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)


class ProductUnitInline(admin.TabularInline):
    model = ProductUnit
    extra = 1


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ('name', 'address')
    search_fields = ('name',)


@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ('name', 'branch', 'warehouse_type', 'is_active')
    list_filter = ('branch', 'warehouse_type', 'is_active')
    search_fields = ('name', 'branch__name')


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'parent')
    search_fields = ('name',)


@admin.register(UnitOfMeasure)
class UnitOfMeasureAdmin(admin.ModelAdmin):
    list_display = ('name', 'short_name')
    search_fields = ('name', 'short_name')


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('name', 'category', 'base_unit', 'sku', 'is_serialized', 'is_active')
    list_filter = ('category', 'is_serialized', 'is_active')
    search_fields = ('name', 'sku')
    inlines = [ProductUnitInline]


@admin.register(Stock)
class StockAdmin(admin.ModelAdmin):
    list_display = ('warehouse', 'product', 'quantity', 'avg_cost')
    list_filter = ('warehouse',)
    search_fields = ('product__name', 'warehouse__name')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SerialNumber)
class SerialNumberAdmin(admin.ModelAdmin):
    list_display = ('serial_number', 'product', 'warehouse', 'status', 'cost_price', 'created_at')
    list_filter = ('status', 'warehouse')
    search_fields = ('serial_number', 'product__name')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = (
        'created_at',
        'movement_type',
        'reason',
        'warehouse',
        'product',
        'quantity',
        'unit',
        'unit_cost',
        'serial_number',
        'created_by',
    )
    list_filter = ('movement_type', 'reason', 'warehouse')
    search_fields = ('product__name', 'serial_number__serial_number', 'note')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class InventoryCountItemInline(admin.TabularInline):
    model = InventoryCountItem
    extra = 0
    readonly_fields = (
        'product',
        'system_quantity',
        'actual_quantity',
        'delta_quantity',
        'expected_quantity',
        'difference',
        'counted_at',
    )


@admin.register(InventoryCount)
class InventoryCountAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'warehouse',
        'category',
        'status',
        'started_at',
        'completed_at',
        'created_by',
        'completed_by',
    )
    list_filter = ('status', 'warehouse', 'category')
    search_fields = ('warehouse__name', 'note')
    inlines = [InventoryCountItemInline]


@admin.register(InventoryCountSerial)
class InventoryCountSerialAdmin(admin.ModelAdmin):
    list_display = ('count_item', 'serial_number', 'match_status', 'scanned_at')
    list_filter = ('match_status',)
    search_fields = ('serial_number',)
