from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from inventory.models import Product
from pricing.models import MarkupCategory, PriceType, ProductPrice


class MarkupCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = MarkupCategory
        fields = [
            'id',
            'name',
            'percentage',
            'is_active',
            'description',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(
                "Ustama toifasi nomi bo‘sh bo‘lishi mumkin emas"
            )
        qs = MarkupCategory.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "Bunday nomli ustama toifasi allaqachon mavjud"
            )
        return cleaned

    def validate_percentage(self, value):
        if value < Decimal('0'):
            raise serializers.ValidationError(
                "Ustama foizi manfiy bo‘lishi mumkin emas"
            )
        return value


class PriceTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = PriceType
        fields = [
            'id',
            'name',
            'code',
            'is_default',
            'is_active',
            'description',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Narx turi nomi bo‘sh bo‘lishi mumkin emas")
        qs = PriceType.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday nomli narx turi allaqachon mavjud")
        return cleaned

    def validate_code(self, value):
        cleaned = value.strip().upper().replace(' ', '_')
        if not cleaned:
            raise serializers.ValidationError("Narx turi kodi bo‘sh bo‘lishi mumkin emas")
        qs = PriceType.objects.filter(code__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday kodli narx turi allaqachon mavjud")
        return cleaned

    @transaction.atomic
    def create(self, validated_data):
        if validated_data.get('is_default'):
            PriceType.objects.filter(is_default=True).update(is_default=False)
        return super().create(validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        if validated_data.get('is_default'):
            PriceType.objects.filter(is_default=True).exclude(pk=instance.pk).update(
                is_default=False
            )
        return super().update(instance, validated_data)


class ProductPriceSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_sku = serializers.CharField(source='product.sku', read_only=True)
    price_type_name = serializers.CharField(source='price_type.name', read_only=True)
    price_type_code = serializers.CharField(source='price_type.code', read_only=True)
    markup_category_name = serializers.CharField(
        source='markup_category.name',
        read_only=True,
        default=None,
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = ProductPrice
        fields = [
            'id',
            'product',
            'product_name',
            'product_sku',
            'price_type',
            'price_type_name',
            'price_type_code',
            'price',
            'cost_snapshot',
            'markup_category',
            'markup_category_name',
            'markup_percentage_snapshot',
            'is_below_cost',
            'is_active',
            'valid_from',
            'valid_to',
            'created_by',
            'created_by_name',
            'note',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj):
        user = obj.created_by
        if not user:
            return ''
        full_name = f'{user.first_name} {user.last_name}'.strip()
        return full_name or user.username


class SetProductPriceSerializer(serializers.Serializer):
    product_id = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(),
        source='product',
    )
    price_type_id = serializers.PrimaryKeyRelatedField(
        queryset=PriceType.objects.all(),
        source='price_type',
    )
    price = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
        default=None,
    )
    markup_category_id = serializers.PrimaryKeyRelatedField(
        queryset=MarkupCategory.objects.all(),
        source='markup_category',
        required=False,
        allow_null=True,
        default=None,
    )
    allow_below_cost = serializers.BooleanField(required=False, default=False)
    note = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )

    def validate(self, attrs):
        if attrs.get('price') is None and attrs.get('markup_category') is None:
            raise serializers.ValidationError(
                {'price': "Narx yoki ustama toifasi (markup_category_id) kiritilishi shart"}
            )
        return attrs


class CurrentProductPriceItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    sku = serializers.CharField(allow_null=True, allow_blank=True)
    category_id = serializers.IntegerField()
    category_name = serializers.CharField()
    is_serialized = serializers.BooleanField()
    reference_cost = serializers.DecimalField(max_digits=14, decimal_places=2)
    prices = serializers.DictField()
