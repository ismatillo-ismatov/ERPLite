from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import Branch, Category,UnitOfMeasure,Product,ProductUnit,Stack,StackMoment


class ProductUnitInline(admin.TabularInline):
    model = ProductUnit
    extra = 1
@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ('name','address')


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name','parent')
    search_fields = ('name',)


@admin.register(UnitOfMeasure)
class UnitOfMeasureAdmin(admin.ModelAdmin):
    list_display = ('name','short_name')


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('name','category','base_unit','sku')
    list_filter = ('category',)
    search_fields = ('name','sku')
    inlines = [ProductUnitInline]

@admin.register(Stack)
class StockAdmin(admin.ModelAdmin):
    list_display = ('branch','product','quantity')
    list_filter = ('branch',)

@admin.register(StackMoment)
class StackMovementAdmin(admin.ModelAdmin):
    list_display = ('created_at','movement_type','branch','product','quantity','unit','created_by')
    list_filter = ('movement_type','branch')
