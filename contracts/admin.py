from django.contrib import admin

from contracts.models import (
    Contract,
    ContractItem,
    ContractItemSerial,
    ContractPayment,
    ContractPaymentAllocation,
    InstallmentTariff,
    PaymentSchedule,
)


@admin.register(InstallmentTariff)
class InstallmentTariffAdmin(admin.ModelAdmin):
    list_display = ('name', 'months', 'markup_percentage', 'is_active', 'updated_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'description')


class ContractItemInline(admin.TabularInline):
    model = ContractItem
    extra = 0
    readonly_fields = (
        'product',
        'unit',
        'quantity',
        'unit_cash_price',
        'unit_cost',
        'line_cash_total',
    )


class PaymentScheduleInline(admin.TabularInline):
    model = PaymentSchedule
    extra = 0
    readonly_fields = (
        'installment_number',
        'due_date',
        'planned_amount',
        'paid_amount',
        'status',
        'paid_at',
    )


class ContractPaymentInline(admin.TabularInline):
    model = ContractPayment
    extra = 0
    readonly_fields = ('kind', 'method', 'amount', 'reference', 'note', 'created_by', 'created_at')


@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = (
        'contract_number',
        'contract_date',
        'branch',
        'customer',
        'tariff',
        'total_amount',
        'paid_amount',
        'remaining_amount',
        'status',
    )
    list_filter = ('status', 'branch', 'tariff')
    search_fields = ('contract_number', 'customer__full_name', 'customer__phone')
    inlines = [ContractItemInline, PaymentScheduleInline, ContractPaymentInline]


@admin.register(ContractItemSerial)
class ContractItemSerialAdmin(admin.ModelAdmin):
    list_display = ('contract_item', 'serial_number', 'is_returned')
    list_filter = ('is_returned',)


@admin.register(ContractPaymentAllocation)
class ContractPaymentAllocationAdmin(admin.ModelAdmin):
    list_display = ('payment', 'schedule', 'amount')
