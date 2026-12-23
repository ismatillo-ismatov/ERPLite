from django.contrib import admin

from sales.models import (
    CashSale,
    CashSaleItem,
    CashSaleItemSerial,
    CashSalePayment,
    CashSaleReturn,
)


class CashSaleItemInline(admin.TabularInline):
    model = CashSaleItem
    extra = 0
    readonly_fields = (
        'product',
        'unit',
        'quantity',
        'returned_quantity',
        'unit_price',
        'unit_cost',
        'line_total',
    )

    def has_add_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class CashSalePaymentInline(admin.TabularInline):
    model = CashSalePayment
    extra = 0
    readonly_fields = ('method', 'amount', 'reference', 'created_at')

    def has_add_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class CashSaleReturnInline(admin.TabularInline):
    model = CashSaleReturn
    extra = 0
    readonly_fields = ('refund_amount', 'refund_method', 'reason', 'created_by', 'created_at')

    def has_add_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(CashSale)
class CashSaleAdmin(admin.ModelAdmin):
    list_display = (
        'sale_number',
        'branch',
        'warehouse',
        'customer',
        'status',
        'subtotal_amount',
        'discount_amount',
        'total_amount',
        'is_below_cost',
        'created_by',
        'created_at',
    )
    list_filter = ('status', 'branch', 'is_below_cost')
    search_fields = ('sale_number', 'customer__full_name', 'customer__phone', 'note')
    inlines = [CashSaleItemInline, CashSalePaymentInline, CashSaleReturnInline]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(CashSaleItemSerial)
class CashSaleItemSerialAdmin(admin.ModelAdmin):
    list_display = ('sale_item', 'serial_number', 'is_returned')
    list_filter = ('is_returned',)
    search_fields = ('serial_number__serial_number', 'sale_item__sale__sale_number')

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
