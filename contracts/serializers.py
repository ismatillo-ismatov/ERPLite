from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from contracts.models import (
    Contract,
    ContractItem,
    ContractItemSerial,
    ContractPayment,
    ContractPaymentAllocation,
    InstallmentTariff,
    PaymentSchedule,
)
from customers.models import Customer
from inventory.models import Product, UnitOfMeasure, Warehouse


def _format_user_name(user):
    if not user:
        return ''
    full_name = f'{user.first_name} {user.last_name}'.strip()
    return full_name or user.username


def _can_view_cost(context) -> bool:
    request = context.get('request') if context else None
    user = getattr(request, 'user', None)
    return bool(user and user.is_authenticated and user.has_erp_perm('pricing.view'))


def _compute_contract_schedule_metrics(contract: Contract, today=None) -> dict:
    if today is None:
        today = timezone.localdate()

    if contract.status != Contract.Status.ACTIVE:
        return {
            'is_overdue': False,
            'overdue_days': 0,
            'overdue_amount': Decimal('0.00'),
            'next_due_date': None,
            'next_due_amount': None,
        }

    # schedules are prefetched in ContractViewSet queryset
    schedules = sorted(
        contract.schedules.all(),
        key=lambda s: (s.installment_number, s.id),
    )

    overdue_days = 0
    overdue_amount = Decimal('0.00')
    next_due_date = None
    next_due_amount = None

    for sched in schedules:
        if sched.status == PaymentSchedule.Status.PAID:
            continue
        remaining = sched.planned_amount - sched.paid_amount
        if next_due_date is None:
            next_due_date = sched.due_date
            next_due_amount = remaining
        if sched.due_date < today:
            days = (today - sched.due_date).days
            if days > overdue_days:
                overdue_days = days
            overdue_amount += remaining

    return {
        'is_overdue': overdue_days > 0,
        'overdue_days': overdue_days,
        'overdue_amount': overdue_amount,
        'next_due_date': next_due_date,
        'next_due_amount': next_due_amount,
    }


class InstallmentTariffSerializer(serializers.ModelSerializer):
    class Meta:
        model = InstallmentTariff
        fields = [
            'id',
            'name',
            'months',
            'markup_percentage',
            'is_active',
            'description',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ContractItemSerialSerializer(serializers.ModelSerializer):
    serial_number_id = serializers.IntegerField(source='serial_number.id', read_only=True)
    serial_number = serializers.CharField(
        source='serial_number.serial_number', read_only=True
    )
    status = serializers.CharField(source='serial_number.status', read_only=True)

    class Meta:
        model = ContractItemSerial
        fields = [
            'id',
            'serial_number_id',
            'serial_number',
            'status',
            'is_returned',
        ]
        read_only_fields = fields


class ContractItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    is_serialized = serializers.BooleanField(
        source='product.is_serialized', read_only=True
    )
    unit_name = serializers.CharField(source='unit.name', read_only=True)
    unit_short_name = serializers.CharField(source='unit.short_name', read_only=True)
    item_serials = ContractItemSerialSerializer(many=True, read_only=True)
    serial_numbers = serializers.SerializerMethodField()

    class Meta:
        model = ContractItem
        fields = [
            'id',
            'product',
            'product_name',
            'product_sku',
            'is_serialized',
            'unit',
            'unit_name',
            'unit_short_name',
            'quantity',
            'unit_cash_price',
            'unit_cost',
            'line_cash_total',
            'item_serials',
            'serial_numbers',
        ]
        read_only_fields = fields

    def get_serial_numbers(self, obj):
        return [s.serial_number.serial_number for s in obj.item_serials.all()]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not _can_view_cost(self.context):
            data.pop('unit_cost', None)
        return data


class PaymentScheduleSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    remaining_amount = serializers.SerializerMethodField()
    is_overdue = serializers.SerializerMethodField()
    overdue_days = serializers.SerializerMethodField()

    class Meta:
        model = PaymentSchedule
        fields = [
            'id',
            'installment_number',
            'due_date',
            'planned_amount',
            'paid_amount',
            'remaining_amount',
            'status',
            'status_display',
            'paid_at',
            'is_overdue',
            'overdue_days',
        ]
        read_only_fields = fields

    def _today(self):
        return self.context.get('today') or timezone.localdate()

    def get_remaining_amount(self, obj):
        return f'{(obj.planned_amount - obj.paid_amount):.2f}'

    def get_is_overdue(self, obj):
        if obj.contract.status != Contract.Status.ACTIVE:
            return False
        if obj.status == PaymentSchedule.Status.PAID:
            return False
        return obj.due_date < self._today()

    def get_overdue_days(self, obj):
        if not self.get_is_overdue(obj):
            return 0
        return (self._today() - obj.due_date).days


class ContractPaymentAllocationSerializer(serializers.ModelSerializer):
    installment_number = serializers.IntegerField(
        source='schedule.installment_number', read_only=True
    )
    due_date = serializers.DateField(source='schedule.due_date', read_only=True)

    class Meta:
        model = ContractPaymentAllocation
        fields = [
            'id',
            'schedule',
            'installment_number',
            'due_date',
            'amount',
        ]
        read_only_fields = fields


class ContractPaymentSerializer(serializers.ModelSerializer):
    kind_display = serializers.CharField(source='get_kind_display', read_only=True)
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    allocations = ContractPaymentAllocationSerializer(many=True, read_only=True)

    class Meta:
        model = ContractPayment
        fields = [
            'id',
            'kind',
            'kind_display',
            'method',
            'method_display',
            'amount',
            'reference',
            'note',
            'created_by',
            'created_by_name',
            'created_at',
            'allocations',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj):
        return _format_user_name(obj.created_by)


class ContractListSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    customer_name = serializers.CharField(source='customer.full_name', read_only=True)
    customer_phone = serializers.CharField(source='customer.phone', read_only=True)
    customer_passport = serializers.CharField(
        source='customer.passport_series_number', read_only=True
    )
    tariff_name = serializers.CharField(source='tariff.name', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    cancelled_by_name = serializers.SerializerMethodField()
    is_overdue = serializers.SerializerMethodField()
    overdue_days = serializers.SerializerMethodField()
    overdue_amount = serializers.SerializerMethodField()
    next_due_date = serializers.SerializerMethodField()
    next_due_amount = serializers.SerializerMethodField()

    class Meta:
        model = Contract
        fields = [
            'id',
            'contract_number',
            'branch',
            'branch_name',
            'warehouse',
            'warehouse_name',
            'customer',
            'customer_name',
            'customer_phone',
            'customer_passport',
            'tariff',
            'tariff_name',
            'months_snapshot',
            'markup_percentage_snapshot',
            'contract_date',
            'status',
            'status_display',
            'base_cash_amount',
            'markup_amount',
            'total_amount',
            'down_payment',
            'financed_amount',
            'paid_amount',
            'remaining_amount',
            'total_cost',
            'guarantor_name',
            'guarantor_phone',
            'note',
            'cancel_reason',
            'cancelled_by',
            'cancelled_by_name',
            'cancelled_at',
            'created_by',
            'created_by_name',
            'created_at',
            'completed_at',
            'is_overdue',
            'overdue_days',
            'overdue_amount',
            'next_due_date',
            'next_due_amount',
        ]
        read_only_fields = fields

    def _get_metrics(self, obj):
        cache = getattr(obj, '_cached_schedule_metrics', None)
        if cache is None:
            today = self.context.get('today') or timezone.localdate()
            cache = _compute_contract_schedule_metrics(obj, today=today)
            obj._cached_schedule_metrics = cache
        return cache

    def get_created_by_name(self, obj):
        return _format_user_name(obj.created_by)

    def get_cancelled_by_name(self, obj):
        return _format_user_name(obj.cancelled_by)

    def get_is_overdue(self, obj):
        return self._get_metrics(obj)['is_overdue']

    def get_overdue_days(self, obj):
        return self._get_metrics(obj)['overdue_days']

    def get_overdue_amount(self, obj):
        return f"{self._get_metrics(obj)['overdue_amount']:.2f}"

    def get_next_due_date(self, obj):
        dt = self._get_metrics(obj)['next_due_date']
        return dt.isoformat() if dt else None

    def get_next_due_amount(self, obj):
        amt = self._get_metrics(obj)['next_due_amount']
        return f'{amt:.2f}' if amt is not None else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not _can_view_cost(self.context):
            data.pop('total_cost', None)
        return data


class ContractDetailSerializer(ContractListSerializer):
    customer_extra_phone = serializers.CharField(
        source='customer.extra_phone', read_only=True, default=''
    )
    customer_pinfl = serializers.CharField(
        source='customer.pinfl', read_only=True, default=''
    )
    customer_address = serializers.CharField(
        source='customer.address', read_only=True, default=''
    )
    customer_workplace = serializers.CharField(
        source='customer.workplace', read_only=True, default=''
    )
    items = ContractItemSerializer(many=True, read_only=True)
    schedules = PaymentScheduleSerializer(many=True, read_only=True)
    payments = ContractPaymentSerializer(many=True, read_only=True)

    class Meta(ContractListSerializer.Meta):
        fields = ContractListSerializer.Meta.fields + [
            'customer_extra_phone',
            'customer_pinfl',
            'customer_address',
            'customer_workplace',
            'items',
            'schedules',
            'payments',
        ]
        read_only_fields = fields


# --- Input Serializers ---


class ContractItemInputSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    unit = serializers.PrimaryKeyRelatedField(
        queryset=UnitOfMeasure.objects.all(),
        required=False,
        allow_null=True,
        default=None,
    )
    quantity = serializers.DecimalField(max_digits=14, decimal_places=3)
    serial_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )


class ContractPaymentRowInputSerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=ContractPayment.PaymentMethod.choices)
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    reference = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        default='',
    )


class ContractCreateSerializer(serializers.Serializer):
    warehouse = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.all())
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.all())
    tariff = serializers.PrimaryKeyRelatedField(queryset=InstallmentTariff.objects.all())
    items = ContractItemInputSerializer(many=True)
    down_payment = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        default=Decimal('0.00'),
    )
    down_payments = ContractPaymentRowInputSerializer(
        many=True,
        required=False,
        default=list,
    )
    contract_date = serializers.DateField(required=False, allow_null=True, default=None)
    guarantor_name = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        default='',
    )
    guarantor_phone = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True,
        default='',
    )
    note = serializers.CharField(required=False, allow_blank=True, default='')


class ContractAcceptPaymentSerializer(serializers.Serializer):
    payments = ContractPaymentRowInputSerializer(many=True)
    note = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )


class ContractCancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)
    refund_amount = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=None,
    )
    refund_method = serializers.ChoiceField(
        choices=ContractPayment.PaymentMethod.choices,
        required=False,
        default=ContractPayment.PaymentMethod.CASH,
    )
