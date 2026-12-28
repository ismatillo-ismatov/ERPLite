from rest_framework import serializers

from accounts.models import CompanySettings, Role, User
from accounts.permissions import VALID_PERMISSION_CODES
from inventory.models import Branch


def _validate_permission_list(value):
    if value is None:
        return []
    if not isinstance(value, list):
        raise serializers.ValidationError("Ruxsatlar ro‘yxat (list) ko‘rinishida bo‘lishi kerak")

    invalid = []
    cleaned = []
    seen = set()
    for item in value:
        if not isinstance(item, str) or item not in VALID_PERMISSION_CODES:
            invalid.append(str(item))
            continue
        if item not in seen:
            seen.add(item)
            cleaned.append(item)

    if invalid:
        raise serializers.ValidationError(
            f"Noto‘g‘ri ruxsat kodlari: {', '.join(invalid)}"
        )
    return cleaned


class CurrentUserSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source='role.name', read_only=True, default=None)
    role_is_admin = serializers.SerializerMethodField()
    branch_name = serializers.CharField(
        source='branch.name', read_only=True, default=None
    )
    can_view_all_branches = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'first_name',
            'last_name',
            'phone',
            'role',
            'role_name',
            'role_is_admin',
            'is_superuser',
            'branch',
            'branch_name',
            'can_view_all_branches',
            'permissions',
        ]
        read_only_fields = fields

    def get_role_is_admin(self, obj) -> bool:
        return bool(obj.is_superuser or (obj.role_id and obj.role and obj.role.is_admin))

    def get_can_view_all_branches(self, obj) -> bool:
        return obj.can_view_all_branches()

    def get_permissions(self, obj) -> list[str]:
        return obj.get_all_permissions_list()


class RoleSerializer(serializers.ModelSerializer):
    users_count = serializers.SerializerMethodField()

    class Meta:
        model = Role
        fields = [
            'id',
            'name',
            'description',
            'permissions',
            'can_view_all_branches',
            'is_admin',
            'is_system',
            'users_count',
            'created_at',
        ]
        read_only_fields = ['id', 'is_system', 'users_count', 'created_at']

    def get_users_count(self, obj) -> int:
        annotated = getattr(obj, 'users_count', None)
        if annotated is not None:
            return annotated
        return obj.users.count()

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Lavozim nomi bo‘sh bo‘lishi mumkin emas")
        return cleaned

    def validate_permissions(self, value):
        return _validate_permission_list(value)

    def validate(self, attrs):
        is_admin = attrs.get(
            'is_admin',
            self.instance.is_admin if self.instance is not None else False,
        )
        if is_admin:
            attrs['can_view_all_branches'] = True
        return attrs


class UserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
    )
    role = serializers.PrimaryKeyRelatedField(
        queryset=Role.objects.all(),
        required=False,
        allow_null=True,
    )
    role_name = serializers.CharField(source='role.name', read_only=True, default=None)
    role_is_admin = serializers.SerializerMethodField()
    role_permissions = serializers.SerializerMethodField()
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(),
        required=False,
        allow_null=True,
    )
    branch_name = serializers.CharField(
        source='branch.name', read_only=True, default=None
    )
    can_view_all_branches = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'first_name',
            'last_name',
            'phone',
            'password',
            'role',
            'role_name',
            'role_is_admin',
            'role_permissions',
            'branch',
            'branch_name',
            'can_view_all_branches',
            'is_active',
            'is_superuser',
            'extra_permissions',
            'revoked_permissions',
            'permissions',
            'date_joined',
        ]
        read_only_fields = [
            'id',
            'role_name',
            'role_is_admin',
            'role_permissions',
            'branch_name',
            'can_view_all_branches',
            'is_superuser',
            'permissions',
            'date_joined',
        ]

    def get_role_is_admin(self, obj) -> bool:
        return bool(obj.is_superuser or (obj.role_id and obj.role and obj.role.is_admin))

    def get_role_permissions(self, obj) -> list[str]:
        if obj.role_id and obj.role:
            return list(obj.role.permissions or [])
        return []

    def get_can_view_all_branches(self, obj) -> bool:
        return obj.can_view_all_branches()

    def get_permissions(self, obj) -> list[str]:
        return obj.get_all_permissions_list()

    def validate_extra_permissions(self, value):
        return _validate_permission_list(value)

    def validate_revoked_permissions(self, value):
        return _validate_permission_list(value)

    def validate(self, attrs):
        is_create = self.instance is None
        password = attrs.get('password')

        if is_create:
            if not password or len(password) < 6:
                raise serializers.ValidationError(
                    {'password': "Parol kamida 6 ta belgidan iborat bo‘lishi kerak"}
                )
        else:
            if password is not None:
                if password == '':
                    attrs.pop('password', None)
                elif len(password) < 6:
                    raise serializers.ValidationError(
                        {'password': "Parol kamida 6 ta belgidan iborat bo‘lishi kerak"}
                    )

        role = attrs.get('role', self.instance.role if self.instance else None)
        branch = attrs.get('branch', self.instance.branch if self.instance else None)

        if role is not None and not role.is_admin and not role.can_view_all_branches:
            if branch is None:
                raise serializers.ValidationError(
                    {'branch': "Ushbu lavozim uchun filial tanlash majburiy"}
                )

        if not is_create:
            request = self.context.get('request')
            if (
                request
                and request.user
                and self.instance.pk == request.user.pk
                and attrs.get('is_active') is False
            ):
                raise serializers.ValidationError(
                    {'is_active': "O‘z hisobingizni bloklay olmaysiz"}
                )

        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class ResetPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(
        write_only=True,
        required=True,
        allow_blank=False,
    )

    def validate_new_password(self, value):
        if len(value) < 6:
            raise serializers.ValidationError(
                "Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak"
            )
        return value


class CompanySettingsSerializer(serializers.ModelSerializer):
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CompanySettings
        fields = [
            'id',
            'company_name',
            'legal_name',
            'phone',
            'address',
            'inn',
            'receipt_header',
            'receipt_footer',
            'contract_terms',
            'updated_by',
            'updated_by_name',
            'updated_at',
        ]
        read_only_fields = ['id', 'updated_by', 'updated_by_name', 'updated_at']

    def get_updated_by_name(self, obj) -> str | None:
        if not obj.updated_by_id or not obj.updated_by:
            return None
        full = f'{obj.updated_by.first_name} {obj.updated_by.last_name}'.strip()
        return full or obj.updated_by.username

    def validate_company_name(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Kompaniya nomi bo‘sh bo‘lishi mumkin emas")
        return cleaned

    def validate(self, attrs):
        for field in ('legal_name', 'phone', 'address', 'inn', 'receipt_header', 'receipt_footer'):
            if field in attrs and attrs[field] is not None:
                attrs[field] = attrs[field].strip()
        return attrs
