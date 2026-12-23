from django.contrib import admin

from customers.models import Customer


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = (
        'full_name',
        'phone',
        'passport_series_number',
        'pinfl',
        'is_blacklisted',
        'is_active',
        'created_by',
        'created_at',
    )
    list_filter = ('is_blacklisted', 'is_active')
    search_fields = ('full_name', 'phone', 'passport_series_number', 'pinfl', 'workplace')
    readonly_fields = ('created_by', 'created_at', 'updated_at', 'blacklisted_by', 'blacklisted_at')

    def has_delete_permission(self, request, obj=None):
        return False
