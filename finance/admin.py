from django.contrib import admin

from finance.models import (
    Cashbox,
    CashTransaction,
    Encashment,
    Expense,
    ExpenseCategory,
)


@admin.register(Cashbox)
class CashboxAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'branch',
        'cash_balance',
        'card_balance',
        'transfer_balance',
        'updated_at',
    )
    readonly_fields = (
        'cash_balance',
        'card_balance',
        'transfer_balance',
        'updated_at',
    )


@admin.register(ExpenseCategory)
class ExpenseCategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'is_active', 'description', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'description')


@admin.register(Expense)
class ExpenseAdmin(admin.ModelAdmin):
    list_display = (
        'expense_number',
        'branch',
        'category',
        'method',
        'amount',
        'expense_date',
        'status',
        'created_by',
    )
    list_filter = ('status', 'method', 'branch', 'category')
    search_fields = ('expense_number', 'description')


@admin.register(Encashment)
class EncashmentAdmin(admin.ModelAdmin):
    list_display = (
        'encashment_number',
        'branch',
        'method',
        'amount',
        'status',
        'created_by',
        'confirmed_by',
        'created_at',
    )
    list_filter = ('status', 'method', 'branch')
    search_fields = ('encashment_number', 'note', 'rejection_reason')


@admin.register(CashTransaction)
class CashTransactionAdmin(admin.ModelAdmin):
    list_display = (
        'transaction_number',
        'branch',
        'direction',
        'method',
        'amount',
        'balance_after',
        'source_type',
        'created_by',
        'created_at',
    )
    list_filter = ('direction', 'method', 'source_type', 'branch')
    search_fields = ('transaction_number', 'reference', 'description')
