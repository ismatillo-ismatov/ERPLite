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

    def put(self, request):
        obj = CompanySettings.get_solo()
        serializer = CompanySettingsSerializer(obj, data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request):
        obj = CompanySettings.get_solo()
        serializer = CompanySettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)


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
        instance.delete()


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

    @action(detail=True, methods=['post'], url_path='toggle-active')
    def toggle_active(self, request, pk=None):
        user = self.get_object()
        if user.pk == request.user.pk:
            raise ValidationError({'detail': "O‘z hisobingizni bloklay olmaysiz"})
        user.is_active = not user.is_active
        user.save(update_fields=['is_active'])
        serializer = self.get_serializer(user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reset-password')
    def reset_password(self, request, pk=None):
        user = self.get_object()
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user.set_password(serializer.validated_data['new_password'])
        user.save(update_fields=['password'])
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
