from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.response import Response

from accounts.permissions import HasERPPermission
from customers.models import Customer
from customers.serializers import CustomerSerializer, ToggleBlacklistSerializer
from customers.services import toggle_customer_blacklist


def _parse_bool_param(value):
    if value in ('true', 'True', '1'):
        return True
    if value in ('false', 'False', '0'):
        return False
    return None


class CustomerViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']
    queryset = Customer.objects.select_related('created_by', 'blacklisted_by').order_by(
        '-created_at', '-id'
    )
    serializer_class = CustomerSerializer
    permission_classes = [HasERPPermission]
    read_permission = ('customers.view', 'sales.create')
    write_permission = 'customers.manage'
    action_permissions = {
        'toggle_blacklist': 'customers.blacklist',
    }
    filter_backends = [SearchFilter]
    search_fields = ['full_name', 'phone', 'passport_series_number', 'pinfl']

    def get_queryset(self):
        qs = super().get_queryset()
        is_blacklisted = _parse_bool_param(
            self.request.query_params.get('is_blacklisted')
        )
        is_active = _parse_bool_param(self.request.query_params.get('is_active'))
        if is_blacklisted is not None:
            qs = qs.filter(is_blacklisted=is_blacklisted)
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=['post'], url_path='toggle-blacklist')
    def toggle_blacklist(self, request, pk=None):
        customer = self.get_object()
        input_serializer = ToggleBlacklistSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        data = input_serializer.validated_data

        target_state = data.get('is_blacklisted')
        if target_state is None:
            target_state = not customer.is_blacklisted

        updated = toggle_customer_blacklist(
            customer=customer,
            is_blacklisted=target_state,
            reason=data.get('reason', ''),
            user=request.user,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        return Response(self.get_serializer(updated).data, status=status.HTTP_200_OK)
