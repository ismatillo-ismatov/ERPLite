from decimal import Decimal

from rest_framework import serializers

from customers.models import Customer
from inventory.models import Product, UnitOfMeasure, Warehouse
from sales.models import (
    CashSale,
    CashSaleItem,
    CashSaleItemSerial,
    CashSalePayment,
    CashSaleReturn,
)


def _format_user_name(user):
    if not user:
        return ''
    full_name = f'{user.first_name} {user.last_name}'.strip()
    return full_name or user.username


def _can_view_cost(context) -> bool:
    request = context.get('request') if context else None
    user = getattr(request, 'user', None)
    return bool(user and user.is_authenticated and user.has_erp_perm('pricing.view'))


class CashSaleItemSerialSerializer(serializers.ModelSerializer):
    serial_number_id = serializers.IntegerField(source='serial_number.id', read_only=True)
    serial_number = serializers.CharField(
        source='serial_number.serial_number', read_only=True
    )
    status = serializers.CharField(source='serial_number.status', read_only=True)

    class Meta:
        model = CashSaleItemSerial
        fields = [
            'id',
            'serial_number_id',
            'serial_number',
            'status',
            'is_returned',
        ]
        read_only_fields = fields


class CashSaleItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    is_serialized = serializers.BooleanField(
        source='product.is_serialized', read_only=True
    )
    unit_name = serializers.CharField(source='unit.name', read_only=True)
    unit_short_name = serializers.CharField(source='unit.short_name', read_only=True)
    remaining_quantity = serializers.SerializerMethodField()
    item_serials = CashSaleItemSerialSerializer(many=True, read_only=True)
    serial_numbers = serializers.SerializerMethodField()

    class Meta:
        model = CashSaleItem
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
            'returned_quantity',
            'remaining_quantity',
            'unit_price',
            'unit_cost',
            'line_total',
            'item_serials',
            'serial_numbers',
        ]
        read_only_fields = fields

    def get_remaining_quantity(self, obj):
        return f'{(obj.quantity - obj.returned_quantity):.3f}'

    def get_serial_numbers(self, obj):
        return [s.serial_number.serial_number for s in obj.item_serials.all()]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not _can_view_cost(self.context):
            data.pop('unit_cost', None)
        return data


class CashSalePaymentSerializer(serializers.ModelSerializer):
    method_display = serializers.CharField(source='get_method_display', read_only=True)

    class Meta:
        model = CashSalePayment
        fields = [
            'id',
            'method',
            'method_display',
            'amount',
            'reference',
            'created_at',
        ]
        read_only_fields = fields


class CashSaleReturnSerializer(serializers.ModelSerializer):
    refund_method_display = serializers.CharField(
        source='get_refund_method_display', read_only=True
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CashSaleReturn
        fields = [
            'id',
            'refund_amount',
            'refund_method',
            'refund_method_display',
            'reason',
            'created_by',
            'created_by_name',
            'created_at',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj):
        return _format_user_name(obj.created_by)


class CashSaleListSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    customer_name = serializers.SerializerMethodField()
    customer_phone = serializers.CharField(
        source='customer.phone', read_only=True, default=None
    )
    customer_is_blacklisted = serializers.BooleanField(
        source='customer.is_blacklisted', read_only=True, default=False
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    discount_approved_by_name = serializers.SerializerMethodField()
    profit = serializers.SerializerMethodField()
    items_count = serializers.SerializerMethodField()
    payments = CashSalePaymentSerializer(many=True, read_only=True)

    class Meta:
        model = CashSale
        fields = [
            'id',
            'sale_number',
            'branch',
            'branch_name',
            'warehouse',
            'warehouse_name',
            'customer',
            'customer_name',
            'customer_phone',
            'customer_is_blacklisted',
            'status',
            'status_display',
            'subtotal_amount',
            'discount_amount',
            'total_amount',
            'total_cost',
            'profit',
            'is_below_cost',
            'discount_reason',
            'discount_approved_by',
            'discount_approved_by_name',
            'discount_approved_at',
            'rejection_reason',
            'note',
            'created_by',
            'created_by_name',
            'created_at',
            'completed_at',
            'items_count',
            'payments',
        ]
        read_only_fields = fields

    def get_customer_name(self, obj):
        return obj.customer.full_name if obj.customer else 'Chakana mijoz'

    def get_created_by_name(self, obj):
        return _format_user_name(obj.created_by)

    def get_discount_approved_by_name(self, obj):
        return _format_user_name(obj.discount_approved_by)

    def get_profit(self, obj):
        return f'{(obj.total_amount - obj.total_cost):.2f}'

    def get_items_count(self, obj):
        return obj.items.count()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not _can_view_cost(self.context):
            data.pop('total_cost', None)
            data.pop('profit', None)
        return data


class CashSaleDetailSerializer(CashSaleListSerializer):
    items = CashSaleItemSerializer(many=True, read_only=True)
    returns = CashSaleReturnSerializer(many=True, read_only=True)

    class Meta(CashSaleListSerializer.Meta):
        fields = CashSaleListSerializer.Meta.fields + ['items', 'returns']
        read_only_fields = fields


# --- Input Serializers ---


class CashSaleItemInputSerializer(serializers.Serializer):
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


class CashSalePaymentInputSerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=CashSalePayment.PaymentMethod.choices)
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    reference = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        default='',
    )


class CashSaleCreateSerializer(serializers.Serializer):
    warehouse = serializers.PrimaryKeyRelatedField(queryset=Warehouse.objects.all())
    customer = serializers.PrimaryKeyRelatedField(
        queryset=Customer.objects.all(),
        required=False,
        allow_null=True,
        default=None,
    )
    items = CashSaleItemInputSerializer(many=True)
    payments = CashSalePaymentInputSerializer(many=True, required=False, default=list)
    discount_amount = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        default=Decimal('0.00'),
    )
    discount_reason = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )
    note = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )
    allow_below_cost = serializers.BooleanField(required=False, default=False)


class ApproveDiscountSerializer(serializers.Serializer):
    allow_below_cost = serializers.BooleanField(required=False, default=False)


class RejectDiscountSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)


class ReturnItemInputSerializer(serializers.Serializer):
    sale_item_id = serializers.IntegerField(min_value=1)
    quantity = serializers.DecimalField(max_digits=14, decimal_places=3)
    serial_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )


class CashSaleReturnInputSerializer(serializers.Serializer):
    items = ReturnItemInputSerializer(many=True)
    refund_method = serializers.ChoiceField(
        choices=CashSalePayment.PaymentMethod.choices
    )
    reason = serializers.CharField(max_length=255)
