from rest_framework import serializers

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


class BranchSerializer(serializers.ModelSerializer):
    warehouses_count = serializers.SerializerMethodField()

    class Meta:
        model = Branch
        fields = [
            'id',
            'name',
            'address',
            'is_active',
            'warehouses_count',
            'legacy_id',
        ]
        read_only_fields = ['id', 'warehouses_count', 'legacy_id']

    def get_warehouses_count(self, obj) -> int:
        annotated = getattr(obj, 'warehouses_count', None)
        if annotated is not None:
            return annotated
        return obj.warehouses.count()

    def validate_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Filial nomi bo‘sh bo‘lishi mumkin emas")
        qs = Branch.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday nomli filial allaqachon mavjud")
        return cleaned

    def validate_address(self, value):
        return (value or '').strip()


class WarehouseSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source='branch.name', read_only=True)

    class Meta:
        model = Warehouse
        fields = [
            'id',
            'branch',
            'branch_name',
            'name',
            'warehouse_type',
            'is_active',
            'legacy_id',
        ]
        read_only_fields = ['id', 'branch_name', 'legacy_id']
        extra_kwargs = {
            'branch': {'required': True, 'allow_null': False},
        }

    def validate(self, attrs):
        branch = attrs.get('branch', self.instance.branch if self.instance else None)
        name = attrs.get('name', self.instance.name if self.instance else '')
        cleaned_name = (name or '').strip()
        if not cleaned_name:
            raise serializers.ValidationError(
                {'name': "Ombor nomi bo‘sh bo‘lishi mumkin emas"}
            )
        if branch and cleaned_name:
            qs = Warehouse.objects.filter(branch=branch, name__iexact=cleaned_name)
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError(
                    {'name': "Bu filialda bunday nomli ombor allaqachon mavjud"}
                )
        if 'name' in attrs:
            attrs['name'] = cleaned_name
        return attrs


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['id', 'name', 'parent', 'is_active', 'legacy_id']
        read_only_fields = ['id', 'legacy_id']

    def validate_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Kategoriya nomi bo‘sh bo‘lishi mumkin emas")
        qs = Category.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday nomli kategoriya allaqachon mavjud")
        return cleaned


class UnitOfMeasureSerializer(serializers.ModelSerializer):
    class Meta:
        model = UnitOfMeasure
        fields = ['id', 'name', 'short_name', 'is_active', 'legacy_id']
        read_only_fields = ['id', 'legacy_id']

    def validate_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Birlik nomi bo‘sh bo‘lishi mumkin emas")
        qs = UnitOfMeasure.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday nomli o‘lchov birligi allaqachon mavjud")
        return cleaned

    def validate_short_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Qisqa nom bo‘sh bo‘lishi mumkin emas")
        return cleaned


class ProductUnitSerializer(serializers.ModelSerializer):
    unit_name = serializers.CharField(source='unit.name', read_only=True)
    unit_short_name = serializers.CharField(source='unit.short_name', read_only=True)

    class Meta:
        model = ProductUnit
        fields = [
            'id',
            'unit',
            'unit_name',
            'unit_short_name',
            'conversion_factor',
        ]


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    base_unit_name = serializers.CharField(source='base_unit.name', read_only=True)
    base_unit_short_name = serializers.CharField(
        source='base_unit.short_name', read_only=True
    )
    units = ProductUnitSerializer(many=True, read_only=True)

    class Meta:
        model = Product
        fields = [
            'id',
            'name',
            'category',
            'category_name',
            'base_unit',
            'base_unit_name',
            'base_unit_short_name',
            'units',
            'sku',
            'min_stock',
            'is_active',
            'is_serialized',
            'legacy_id',
        ]


class StockSerializer(serializers.ModelSerializer):
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    is_serialized = serializers.BooleanField(
        source='product.is_serialized', read_only=True
    )
    category_id = serializers.IntegerField(source='product.category_id', read_only=True)
    category_name = serializers.CharField(
        source='product.category.name', read_only=True
    )
    unit_short_name = serializers.CharField(
        source='product.base_unit.short_name', read_only=True
    )

    class Meta:
        model = Stock
        fields = [
            'id',
            'warehouse',
            'warehouse_name',
            'product',
            'product_name',
            'product_sku',
            'is_serialized',
            'category_id',
            'category_name',
            'unit_short_name',
            'quantity',
            'avg_cost',
        ]
        read_only_fields = fields


class SerialNumberSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    warehouse_name = serializers.CharField(
        source='warehouse.name', read_only=True, default=None
    )

    class Meta:
        model = SerialNumber
        fields = [
            'id',
            'product',
            'product_name',
            'serial_number',
            'warehouse',
            'warehouse_name',
            'status',
            'cost_price',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class StockMovementSerializer(serializers.ModelSerializer):
    serial_numbers = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        write_only=True,
    )
    markup_category_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        write_only=True,
    )
    price_type_id = serializers.IntegerField(
        required=False,
        allow_null=True,
        write_only=True,
    )
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)
    unit_short_name = serializers.CharField(source='unit.short_name', read_only=True)
    serial_number_value = serializers.CharField(
        source='serial_number.serial_number', read_only=True, default=None
    )
    created_by_username = serializers.CharField(
        source='created_by.username', read_only=True
    )

    class Meta:
        model = StockMovement
        fields = [
            'id',
            'warehouse',
            'warehouse_name',
            'product',
            'product_name',
            'unit',
            'unit_short_name',
            'quantity',
            'base_quantity',
            'unit_cost',
            'movement_type',
            'reason',
            'serial_number',
            'serial_number_value',
            'serial_numbers',
            'markup_category_id',
            'price_type_id',
            'reference_type',
            'reference_id',
            'created_by',
            'created_by_username',
            'created_at',
            'note',
        ]
        read_only_fields = [
            'id',
            'warehouse_name',
            'product_name',
            'unit_short_name',
            'base_quantity',
            'serial_number',
            'serial_number_value',
            'created_by',
            'created_by_username',
            'created_at',
        ]
        validators = []


class InventoryCountSerialSerializer(serializers.ModelSerializer):
    class Meta:
        model = InventoryCountSerial
        fields = ['id', 'serial_number', 'scanned_at', 'match_status']
        read_only_fields = ['id', 'scanned_at', 'match_status']


class InventoryCountItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    is_serialized = serializers.BooleanField(
        source='product.is_serialized', read_only=True
    )
    scanned_serials = InventoryCountSerialSerializer(many=True, read_only=True)

    class Meta:
        model = InventoryCountItem
        fields = [
            'id',
            'product',
            'product_name',
            'is_serialized',
            'system_quantity',
            'actual_quantity',
            'delta_quantity',
            'expected_quantity',
            'difference',
            'counted_at',
            'scanned_serials',
        ]
        read_only_fields = fields


class InventoryCountSerializer(serializers.ModelSerializer):
    items = InventoryCountItemSerializer(many=True, read_only=True)
    warehouse_name = serializers.CharField(source='warehouse.name', read_only=True)
    category_name = serializers.CharField(
        source='category.name', read_only=True, default=None
    )
    created_by_username = serializers.CharField(
        source='created_by.username', read_only=True
    )
    completed_by_username = serializers.CharField(
        source='completed_by.username', read_only=True, default=None
    )

    class Meta:
        model = InventoryCount
        fields = [
            'id',
            'warehouse',
            'warehouse_name',
            'category',
            'category_name',
            'status',
            'started_at',
            'completed_at',
            'created_by',
            'created_by_username',
            'completed_by',
            'completed_by_username',
            'note',
            'created_at',
            'items',
        ]
        read_only_fields = [
            'id',
            'warehouse_name',
            'category_name',
            'status',
            'started_at',
            'completed_at',
            'created_by',
            'created_by_username',
            'completed_by',
            'completed_by_username',
            'created_at',
            'items',
        ]


class RecordCountItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    actual_quantity = serializers.DecimalField(
        max_digits=14,
        decimal_places=4,
        required=False,
        allow_null=True,
    )
    serial_numbers = serializers.ListField(
        child=serializers.CharField(max_length=100),
        required=False,
        allow_null=True,
    )
