from decimal import Decimal

from rest_framework import serializers

from finance.models import (
    Cashbox,
    CashTransaction,
    Encashment,
    Expense,
    ExpenseCategory,
    PaymentMethod,
)
from inventory.models import Branch


def _format_user_name(user) -> str | None:
    if not user:
        return None
    full = f'{user.first_name} {user.last_name}'.strip()
    return full or user.username


class CashboxSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    total_balance = serializers.SerializerMethodField()
    pending_encashment_cash = serializers.SerializerMethodField()
    pending_encashment_card = serializers.SerializerMethodField()
    pending_encashment_transfer = serializers.SerializerMethodField()
    pending_encashment_total = serializers.SerializerMethodField()

    class Meta:
        model = Cashbox
        fields = [
            'id',
            'branch',
            'branch_name',
            'cash_balance',
            'card_balance',
            'transfer_balance',
            'total_balance',
            'pending_encashment_cash',
            'pending_encashment_card',
            'pending_encashment_transfer',
            'pending_encashment_total',
            'updated_at',
        ]
        read_only_fields = fields

    def _decimal_str(self, val) -> str:
        if val is None:
            val = Decimal('0.00')
        return f'{Decimal(val):.2f}'

    def get_total_balance(self, obj) -> str:
        return self._decimal_str(obj.total_balance)

    def get_pending_encashment_cash(self, obj) -> str:
        val = getattr(obj, 'pending_encashment_cash', None)
        return self._decimal_str(val)

    def get_pending_encashment_card(self, obj) -> str:
        val = getattr(obj, 'pending_encashment_card', None)
        return self._decimal_str(val)

    def get_pending_encashment_transfer(self, obj) -> str:
        val = getattr(obj, 'pending_encashment_transfer', None)
        return self._decimal_str(val)

    def get_pending_encashment_total(self, obj) -> str:
        cash = Decimal(getattr(obj, 'pending_encashment_cash', None) or Decimal('0.00'))
        card = Decimal(getattr(obj, 'pending_encashment_card', None) or Decimal('0.00'))
        transfer = Decimal(
            getattr(obj, 'pending_encashment_transfer', None) or Decimal('0.00')
        )
        return self._decimal_str(cash + card + transfer)


class CashTransactionSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    direction_display = serializers.CharField(
        source='get_direction_display', read_only=True
    )
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    source_type_display = serializers.CharField(
        source='get_source_type_display', read_only=True
    )
    cash_sale_number = serializers.CharField(
        source='cash_sale.sale_number', read_only=True, default=None
    )
    contract_number = serializers.CharField(
        source='contract.contract_number', read_only=True, default=None
    )
    expense_number = serializers.CharField(
        source='expense.expense_number', read_only=True, default=None
    )
    encashment_number = serializers.CharField(
        source='encashment.encashment_number', read_only=True, default=None
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CashTransaction
        fields = [
            'id',
            'transaction_number',
            'branch',
            'branch_name',
            'cashbox',
            'direction',
            'direction_display',
            'method',
            'method_display',
            'amount',
            'balance_after',
            'source_type',
            'source_type_display',
            'cash_sale',
            'cash_sale_number',
            'contract',
            'contract_number',
            'expense',
            'expense_number',
            'encashment',
            'encashment_number',
            'reference',
            'description',
            'created_by',
            'created_by_name',
            'created_at',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj) -> str | None:
        return _format_user_name(obj.created_by)


class ManualCashTransactionInputSerializer(serializers.Serializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(),
        required=False,
        allow_null=True,
    )
    direction = serializers.ChoiceField(choices=CashTransaction.Direction.choices)
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    amount = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal('0.01'),
    )
    description = serializers.CharField(max_length=255, allow_blank=False)
    reference = serializers.CharField(
        max_length=100, required=False, allow_blank=True, default=''
    )


class EncashmentSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    confirmed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Encashment
        fields = [
            'id',
            'encashment_number',
            'branch',
            'branch_name',
            'cashbox',
            'method',
            'method_display',
            'amount',
            'status',
            'status_display',
            'note',
            'created_by',
            'created_by_name',
            'created_at',
            'confirmed_by',
            'confirmed_by_name',
            'confirmed_at',
            'rejection_reason',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj) -> str | None:
        return _format_user_name(obj.created_by)

    def get_confirmed_by_name(self, obj) -> str | None:
        return _format_user_name(obj.confirmed_by)


class EncashmentCreateSerializer(serializers.Serializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(),
        required=False,
        allow_null=True,
    )
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    amount = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal('0.01'),
    )
    note = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default=''
    )


class EncashmentRejectSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, allow_blank=False)


class ExpenseCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpenseCategory
        fields = [
            'id',
            'name',
            'is_active',
            'description',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ExpenseSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    cancelled_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = [
            'id',
            'expense_number',
            'branch',
            'branch_name',
            'cashbox',
            'category',
            'category_name',
            'method',
            'method_display',
            'amount',
            'expense_date',
            'description',
            'status',
            'status_display',
            'cancel_reason',
            'cancelled_by',
            'cancelled_by_name',
            'cancelled_at',
            'created_by',
            'created_by_name',
            'created_at',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj) -> str | None:
        return _format_user_name(obj.created_by)

    def get_cancelled_by_name(self, obj) -> str | None:
        return _format_user_name(obj.cancelled_by)


class ExpenseCreateSerializer(serializers.Serializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(),
        required=False,
        allow_null=True,
    )
    category = serializers.PrimaryKeyRelatedField(
        queryset=ExpenseCategory.objects.all()
    )
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    amount = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        min_value=Decimal('0.01'),
    )
    expense_date = serializers.DateField(required=False, allow_null=True)
    description = serializers.CharField(max_length=255, allow_blank=False)


class ExpenseCancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, allow_blank=False)
