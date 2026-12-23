import re

from rest_framework import serializers

from customers.models import (
    Customer,
    normalize_passport_value,
    normalize_phone_value,
    normalize_pinfl_value,
)

PHONE_REGEX = re.compile(r'^\+?\d{7,15}$')
PASSPORT_REGEX = re.compile(r'^[A-Z]{2}\d{7}$')
PINFL_REGEX = re.compile(r'^\d{14}$')


def _format_user_name(user):
    if not user:
        return ''
    full_name = f'{user.first_name} {user.last_name}'.strip()
    return full_name or user.username


class CustomerSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    blacklisted_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = [
            'id',
            'full_name',
            'phone',
            'extra_phone',
            'passport_series_number',
            'pinfl',
            'address',
            'workplace',
            'notes',
            'is_blacklisted',
            'blacklist_reason',
            'blacklisted_at',
            'blacklisted_by',
            'blacklisted_by_name',
            'is_active',
            'created_by',
            'created_by_name',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'is_blacklisted',
            'blacklist_reason',
            'blacklisted_at',
            'blacklisted_by',
            'blacklisted_by_name',
            'created_by',
            'created_by_name',
            'created_at',
            'updated_at',
        ]
        # Disable DRF's default UniqueValidator on phone so our custom normalized check runs cleanly
        extra_kwargs = {
            'phone': {'validators': []},
        }

    def get_created_by_name(self, obj):
        return _format_user_name(obj.created_by)

    def get_blacklisted_by_name(self, obj):
        return _format_user_name(obj.blacklisted_by)

    def validate_full_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("F.I.Sh bo‘sh bo‘lishi mumkin emas")
        return cleaned

    def validate_phone(self, value):
        cleaned = normalize_phone_value(value)
        if not cleaned:
            raise serializers.ValidationError("Telefon raqam majburiy")
        if not PHONE_REGEX.match(cleaned):
            raise serializers.ValidationError(
                "Telefon raqam formati noto‘g‘ri (masalan: +998901234567)"
            )
        qs = Customer.objects.filter(phone=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "Bu telefon raqam bilan mijoz allaqachon ro‘yxatdan o‘tgan"
            )
        return cleaned

    def validate_extra_phone(self, value):
        cleaned = normalize_phone_value(value)
        if not cleaned:
            return ''
        if not PHONE_REGEX.match(cleaned):
            raise serializers.ValidationError(
                "Qo‘shimcha telefon raqam formati noto‘g‘ri"
            )
        return cleaned

    def validate_passport_series_number(self, value):
        cleaned = normalize_passport_value(value)
        if not cleaned:
            return ''
        if not PASSPORT_REGEX.match(cleaned):
            raise serializers.ValidationError(
                "Pasport seriya va raqami formati noto‘g‘ri (masalan: AA1234567)"
            )
        qs = Customer.objects.filter(passport_series_number=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "Bu pasport raqami bilan mijoz allaqachon mavjud"
            )
        return cleaned

    def validate_pinfl(self, value):
        cleaned = normalize_pinfl_value(value)
        if not cleaned:
            return ''
        if not PINFL_REGEX.match(cleaned):
            raise serializers.ValidationError(
                "JSHSHIR (PINFL) aynan 14 ta raqamdan iborat bo‘lishi kerak"
            )
        qs = Customer.objects.filter(pinfl=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "Bu JSHSHIR (PINFL) bilan mijoz allaqachon mavjud"
            )
        return cleaned


class ToggleBlacklistSerializer(serializers.Serializer):
    is_blacklisted = serializers.BooleanField(required=False)
    reason = serializers.CharField(
        max_length=255,
        required=False,
        allow_blank=True,
        default='',
    )
