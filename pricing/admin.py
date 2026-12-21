from django.contrib import admin

from pricing.models import MarkupCategory, PriceType, ProductPrice


@admin.register(PriceType)
class PriceTypeAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'is_default', 'is_active', 'created_at')
    list_filter = ('is_active', 'is_default')
    search_fields = ('name', 'code', 'description')


@admin.register(MarkupCategory)
class MarkupCategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'percentage', 'is_active', 'updated_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'description')


@admin.register(ProductPrice)
class ProductPriceAdmin(admin.ModelAdmin):
    list_display = (
        'product',
        'price_type',
        'price',
        'cost_snapshot',
        'markup_category',
        'markup_percentage_snapshot',
        'is_below_cost',
        'is_active',
        'valid_from',
        'valid_to',
        'created_by',
    )
    list_filter = ('price_type', 'markup_category', 'is_active', 'is_below_cost')
    search_fields = ('product__name', 'product__sku', 'note')
    readonly_fields = (
        'product',
        'price_type',
        'price',
        'cost_snapshot',
        'markup_category',
        'markup_percentage_snapshot',
        'is_below_cost',
        'is_active',
        'valid_from',
        'valid_to',
        'created_by',
        'note',
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
