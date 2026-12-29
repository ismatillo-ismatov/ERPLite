from django.db import transaction
from django.db.models import Count
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import CompanySettings, Role, User
from accounts.permissions import HasERPPermission, PERMISSION_CATALOG
from accounts.serializers import (
    CompanySettingsSerializer,
    CurrentUserSerializer,
    ResetPasswordSerializer,
    RoleSerializer,
    UserSerializer,
)
from inventory.models import Branch


def _company_settings_snapshot(obj: CompanySettings) -> dict:
    return {
        'company_name': obj.company_name,
        'legal_name': obj.legal_name,
        'phone': obj.phone,
        'address': obj.address,
        'inn': obj.inn,
        'receipt_header': obj.receipt_header,
        'receipt_footer': obj.receipt_footer,
        'contract_terms': obj.contract_terms,
    }


def _role_snapshot(role: Role) -> dict:
    return {
        'name': role.name,
        'description': role.description,
        'permissions': list(role.permissions or []),
        'can_view_all_branches': role.can_view_all_branches,
        'is_admin': role.is_admin,
    }


def _user_snapshot(user: User) -> dict:
    return {
        'username': user.username,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'phone': user.phone,
        'role': user.role.name if user.role_id and user.role else None,
        'branch': user.branch.name if user.branch_id and user.branch else None,
        'is_active': user.is_active,
        'extra_permissions': list(user.extra_permissions or []),
        'revoked_permissions': list(user.revoked_permissions or []),
    }


class CompanySettingsPermission(permissions.BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return user.has_erp_perm('settings.manage')


class CompanySettingsView(APIView):
    http_method_names = ['get', 'put', 'patch', 'head', 'options']
    permission_classes = [CompanySettingsPermission]
    serializer_class = CompanySettingsSerializer

    def get(self, request):
        obj = CompanySettings.get_solo()
        serializer = CompanySettingsSerializer(obj)
        return Response(serializer.data)

    def _update_settings(self, request, *, partial: bool):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            obj = CompanySettings.get_solo()
            before_data = _company_settings_snapshot(obj)
            serializer = CompanySettingsSerializer(obj, data=request.data, partial=partial)
            serializer.is_valid(raise_exception=True)
            updated = serializer.save(updated_by=request.user)
            after_data = _company_settings_snapshot(updated)
            log_audit(
                module='SETTINGS',
                action='COMPANY_SETTINGS_UPDATED',
                entity_type='CompanySettings',
                entity_id=updated.pk,
                entity_label=updated.company_name,
                summary=f"Kompaniya sozlamalari yangilandi ({updated.company_name})",
                actor=request.user,
                before_data=before_data,
                after_data=after_data,
                ip_address=get_client_ip(request),
            )
        return Response(serializer.data, status=status.HTTP_200_OK)

    def put(self, request):
        return self._update_settings(request, partial=False)

    def patch(self, request):
        return self._update_settings(request, partial=True)


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CurrentUserSerializer

    def get(self, request):
        serializer = CurrentUserSerializer(request.user)
        return Response(serializer.data)


class PermissionCatalogView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(PERMISSION_CATALOG)


class RoleViewSet(viewsets.ModelViewSet):
    queryset = Role.objects.annotate(users_count=Count('users')).order_by('id')
    serializer_class = RoleSerializer
    permission_classes = [HasERPPermission]
    required_permission = 'accounts.manage_roles'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'description']

    def perform_create(self, serializer):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            role = serializer.save()
            log_audit(
                module='ACCOUNTS',
                action='ROLE_CHANGED',
                entity_type='Role',
                entity_id=role.id,
                entity_label=role.name,
                summary=f"Yangi lavozim yaratildi: {role.name}",
                actor=self.request.user,
                before_data=None,
                after_data=_role_snapshot(role),
                ip_address=get_client_ip(self.request),
            )

    def perform_update(self, serializer):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            before_data = _role_snapshot(serializer.instance)
            role = serializer.save()
            log_audit(
                module='ACCOUNTS',
                action='ROLE_CHANGED',
                entity_type='Role',
                entity_id=role.id,
                entity_label=role.name,
                summary=f"Lavozim va ruxsatlar yangilandi: {role.name}",
                actor=self.request.user,
                before_data=before_data,
                after_data=_role_snapshot(role),
                ip_address=get_client_ip(self.request),
            )

    def perform_destroy(self, instance):
        if instance.is_system:
            raise ValidationError({'detail': "Tizim lavozimini o‘chirib bo‘lmaydi"})
        if instance.users.exists():
            raise ValidationError(
                {
                    'detail': (
                        "Bu lavozimga biriktirilgan xodimlar bor, "
                        "avval ularning lavozimini o‘zgartiring"
                    )
                }
            )
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            role_id = instance.id
            role_name = instance.name
            before_data = _role_snapshot(instance)
            instance.delete()
            log_audit(
                module='ACCOUNTS',
                action='ROLE_CHANGED',
                entity_type='Role',
                entity_id=role_id,
                entity_label=role_name,
                summary=f"Lavozim o‘chirildi: {role_name}",
                actor=self.request.user,
                before_data=before_data,
                after_data=None,
                ip_address=get_client_ip(self.request),
            )


class UserViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']
    queryset = User.objects.select_related('role', 'branch').order_by('-id')
    serializer_class = UserSerializer
    permission_classes = [HasERPPermission]
    required_permission = 'accounts.manage_users'
    filter_backends = [SearchFilter]
    search_fields = ['username', 'first_name', 'last_name', 'phone']

    def get_queryset(self):
        qs = super().get_queryset()
        role_id = self.request.query_params.get('role')
        branch_id = self.request.query_params.get('branch')
        is_active = self.request.query_params.get('is_active')

        if role_id:
            qs = qs.filter(role_id=role_id)
        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if is_active in ('true', 'True', '1'):
            qs = qs.filter(is_active=True)
        elif is_active in ('false', 'False', '0'):
            qs = qs.filter(is_active=False)
        return qs

    def perform_create(self, serializer):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            user = serializer.save()
            log_audit(
                module='ACCOUNTS',
                action='USER_CHANGED',
                entity_type='User',
                entity_id=user.id,
                entity_label=user.username,
                summary=f"Yangi xodim yaratildi: {user.username}",
                actor=self.request.user,
                branch=user.branch,
                before_data=None,
                after_data=_user_snapshot(user),
                ip_address=get_client_ip(self.request),
            )

    def perform_update(self, serializer):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            before_data = _user_snapshot(serializer.instance)
            user = serializer.save()
            log_audit(
                module='ACCOUNTS',
                action='USER_CHANGED',
                entity_type='User',
                entity_id=user.id,
                entity_label=user.username,
                summary=f"Xodim ma'lumotlari yangilandi: {user.username}",
                actor=self.request.user,
                branch=user.branch,
                before_data=before_data,
                after_data=_user_snapshot(user),
                ip_address=get_client_ip(self.request),
            )

    @action(detail=True, methods=['post'], url_path='toggle-active')
    def toggle_active(self, request, pk=None):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            user = self.get_object()
            if user.pk == request.user.pk:
                raise ValidationError({'detail': "O‘z hisobingizni bloklay olmaysiz"})
            before_data = {'is_active': user.is_active}
            user.is_active = not user.is_active
            user.save(update_fields=['is_active'])
            state_label = "faollashtirildi" if user.is_active else "bloklandi"
            log_audit(
                module='ACCOUNTS',
                action='USER_CHANGED',
                entity_type='User',
                entity_id=user.id,
                entity_label=user.username,
                summary=f"Xodim {user.username} {state_label}",
                actor=request.user,
                branch=user.branch,
                before_data=before_data,
                after_data={'is_active': user.is_active},
                ip_address=get_client_ip(request),
            )
        serializer = self.get_serializer(user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reset-password')
    def reset_password(self, request, pk=None):
        from audit.services import get_client_ip, log_audit

        with transaction.atomic():
            user = self.get_object()
            serializer = ResetPasswordSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            user.set_password(serializer.validated_data['new_password'])
            user.save(update_fields=['password'])
            log_audit(
                module='ACCOUNTS',
                action='USER_CHANGED',
                entity_type='User',
                entity_id=user.id,
                entity_label=user.username,
                summary=f"Xodim {user.username} paroli tiklandi",
                actor=request.user,
                branch=user.branch,
                before_data=None,
                after_data={'password_reset': True},
                ip_address=get_client_ip(request),
            )
        return Response(
            {'detail': "Parol muvaffaqiyatli yangilandi"},
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=['get'], url_path='options')
    def options(self, request):
        roles = [
            {
                'id': r.id,
                'name': r.name,
                'permissions': r.permissions or [],
                'can_view_all_branches': r.can_view_all_branches,
                'is_admin': r.is_admin,
                'is_system': r.is_system,
            }
            for r in Role.objects.order_by('id')
        ]
        branches = [
            {'id': b.id, 'name': b.name}
            for b in Branch.objects.filter(is_active=True).order_by('name')
        ]
        return Response({'roles': roles, 'branches': branches})
