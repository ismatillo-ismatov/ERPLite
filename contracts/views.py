from decimal import Decimal

from django.db.models import DecimalField, ExpressionWrapper, F, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from contracts.models import Contract, InstallmentTariff, PaymentSchedule
from contracts.serializers import (
    ContractAcceptPaymentSerializer,
    ContractCancelSerializer,
    ContractCreateSerializer,
    ContractDetailSerializer,
    ContractListSerializer,
    InstallmentTariffSerializer,
)
from contracts.services import (
    accept_contract_payment,
    cancel_contract,
    create_contract,
    create_installment_tariff,
    update_installment_tariff,
)
from inventory.models import SerialNumber, Stock, Warehouse
from inventory.views import filter_queryset_by_branch
from pricing.models import ProductPrice


def _parse_bool_param(value):
    if value in ('true', 'True', '1'):
        return True
    if value in ('false', 'False', '0'):
        return False
    return None


class InstallmentTariffViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'patch', 'head', 'options']
    queryset = InstallmentTariff.objects.all().order_by('months', 'markup_percentage', 'id')
    serializer_class = InstallmentTariffSerializer
    permission_classes = [HasERPPermission]
    read_permission = ('contracts.view', 'contracts.manage', 'contracts.manage_tariffs')
    write_permission = 'contracts.manage_tariffs'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'description']

    def get_queryset(self):
        qs = super().get_queryset()
        is_active = _parse_bool_param(self.request.query_params.get('is_active'))
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        tariff = create_installment_tariff(
            name=data['name'],
            months=data['months'],
            markup_percentage=data['markup_percentage'],
            description=data.get('description', ''),
            is_active=data.get('is_active', True),
            user=request.user,
        )
        return Response(
            self.get_serializer(tariff).data,
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        updated = update_installment_tariff(
            tariff=instance,
            user=request.user,
            name=data.get('name'),
            months=data.get('months'),
            markup_percentage=data.get('markup_percentage'),
            description=data.get('description'),
            is_active=data.get('is_active'),
        )
        return Response(
            self.get_serializer(updated).data,
            status=status.HTTP_200_OK,
        )


class ContractViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'head', 'options']
    lookup_value_regex = r'\d+'
    queryset = (
        Contract.objects.select_related(
            'branch',
            'warehouse',
            'customer',
            'tariff',
            'created_by',
            'cancelled_by',
        )
        .prefetch_related(
            'schedules',
            'items__product',
            'items__unit',
            'items__item_serials__serial_number',
            'payments__created_by',
            'payments__allocations__schedule',
        )
        .order_by('-created_at', '-id')
    )
    permission_classes = [HasERPPermission]
    read_permission = 'contracts.view'
    write_permission = 'contracts.manage'
    action_permissions = {
        'list': 'contracts.view',
        'retrieve': 'contracts.view',
        'summary': 'contracts.view',
        'create': 'contracts.manage',
        'pay': 'contracts.accept_payment',
        'cancel': 'contracts.cancel',
    }
    filter_backends = [SearchFilter]
    search_fields = [
        'contract_number',
        'customer__full_name',
        'customer__phone',
        'customer__passport_series_number',
        'items__item_serials__serial_number__serial_number',
    ]

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return ContractDetailSerializer
        if self.action == 'create':
            return ContractCreateSerializer
        return ContractListSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['today'] = timezone.localdate()
        return ctx

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(),
            self.request.user,
            branch_field='branch',
        )
        params = self.request.query_params
        status_param = params.get('status')
        overdue_only = _parse_bool_param(params.get('overdue_only'))
        warehouse_id = params.get('warehouse')
        customer_id = params.get('customer')
        tariff_id = params.get('tariff')
        date_from = params.get('date_from')
        date_to = params.get('date_to')

        if status_param:
            qs = qs.filter(status=status_param)
        if overdue_only is True:
            today = timezone.localdate()
            qs = qs.filter(
                status=Contract.Status.ACTIVE,
                schedules__due_date__lt=today,
                schedules__status__in=[
                    PaymentSchedule.Status.PENDING,
                    PaymentSchedule.Status.PARTIAL,
                ],
            )
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        if customer_id:
            qs = qs.filter(customer_id=customer_id)
        if tariff_id:
            qs = qs.filter(tariff_id=tariff_id)
        if date_from:
            qs = qs.filter(contract_date__gte=date_from)
        if date_to:
            qs = qs.filter(contract_date__lte=date_to)

        return qs.distinct()

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        today = timezone.localdate()
        base_contracts = filter_queryset_by_branch(
            Contract.objects.all(),
            request.user,
            branch_field='branch',
        )
        active_contracts = base_contracts.filter(status=Contract.Status.ACTIVE)

        active_agg = active_contracts.aggregate(
            total_remaining=Coalesce(
                Sum('remaining_amount'),
                Decimal('0.00'),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            )
        )
        active_count = active_contracts.count()

        overdue_schedules = PaymentSchedule.objects.filter(
            contract__in=active_contracts,
            due_date__lt=today,
            status__in=[
                PaymentSchedule.Status.PENDING,
                PaymentSchedule.Status.PARTIAL,
            ],
        )
        overdue_count = overdue_schedules.values('contract_id').distinct().count()
        overdue_agg = overdue_schedules.aggregate(
            total_overdue=Coalesce(
                Sum(
                    ExpressionWrapper(
                        F('planned_amount') - F('paid_amount'),
                        output_field=DecimalField(max_digits=14, decimal_places=2),
                    )
                ),
                Decimal('0.00'),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            )
        )

        return Response(
            {
                'active_count': active_count,
                'total_remaining_amount': f"{active_agg['total_remaining']:.2f}",
                'overdue_count': overdue_count,
                'total_overdue_amount': f"{overdue_agg['total_overdue']:.2f}",
            }
        )

    def create(self, request, *args, **kwargs):
        serializer = ContractCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        contract = create_contract(
            warehouse=data['warehouse'],
            customer=data['customer'],
            tariff=data['tariff'],
            items=data['items'],
            down_payment=data.get('down_payment', Decimal('0.00')),
            down_payments=data.get('down_payments', []),
            contract_date=data.get('contract_date'),
            guarantor_name=data.get('guarantor_name', ''),
            guarantor_phone=data.get('guarantor_phone', ''),
            note=data.get('note', ''),
            user=request.user,
        )
        contract = self.get_queryset().get(pk=contract.pk)
        out = ContractDetailSerializer(contract, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='pay')
    def pay(self, request, pk=None):
        contract = self.get_object()
        serializer = ContractAcceptPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        updated = accept_contract_payment(
            contract=contract,
            payments=data['payments'],
            note=data.get('note', ''),
            user=request.user,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = ContractDetailSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        contract = self.get_object()
        serializer = ContractCancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        updated = cancel_contract(
            contract=contract,
            refund_amount=data.get('refund_amount'),
            refund_method=data.get('refund_method', 'CASH'),
            reason=data['reason'],
            user=request.user,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = ContractDetailSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)


class ContractWarehousesView(APIView):
    """
    Shartnomalar bo‘limi uchun foydalanuvchi filialiga tegishli faol omborlar ro‘yxati.
    """

    permission_classes = [HasERPPermission]
    required_permission = ('contracts.view', 'contracts.manage')

    def get(self, request):
        qs = filter_queryset_by_branch(
            Warehouse.objects.select_related('branch')
            .filter(is_active=True)
            .order_by('branch__name', 'name'),
            request.user,
            branch_field='branch',
        )
        data = [
            {
                'id': wh.id,
                'name': wh.name,
                'branch': wh.branch_id,
                'branch_name': wh.branch.name,
                'warehouse_type': wh.warehouse_type,
            }
            for wh in qs
        ]
        return Response(data)


class ContractProductsView(APIView):
    """
    Yangi shartnoma tuzish uchun faqat faol 'Naqd' narxiga ega mahsulotlarni
    tanlangan ombordagi qoldig‘i bilan qaytaradi.
    """

    permission_classes = [HasERPPermission]
    required_permission = 'contracts.manage'

    def get(self, request):
        warehouse_id = request.query_params.get('warehouse')
        search = (request.query_params.get('search') or '').strip()

        if not warehouse_id:
            raise ValidationError({'warehouse': "warehouse parametri majburiy"})

        warehouse = Warehouse.objects.select_related('branch').filter(
            pk=warehouse_id, is_active=True
        ).first()
        if warehouse is None:
            raise ValidationError({'warehouse': "Faol ombor topilmadi"})
        if (
            not request.user.can_view_all_branches()
            and warehouse.branch_id != request.user.branch_id
        ):
            raise PermissionDenied("Sizda ushbu omborga kirish huquqi yo‘q")

        active_cash_prices = (
            ProductPrice.objects.select_related(
                'product',
                'product__category',
                'product__base_unit',
                'price_type',
            )
            .prefetch_related('product__units__unit')
            .filter(
                is_active=True,
                product__is_active=True,
                price_type__is_active=True,
            )
            .filter(Q(price_type__is_default=True) | Q(price_type__code='CASH'))
            .order_by('product__name', '-price_type__is_default', 'id')
        )
        if search:
            active_cash_prices = active_cash_prices.filter(
                Q(product__name__icontains=search) | Q(product__sku__icontains=search)
            )

        price_by_product = {}
        for pp in active_cash_prices:
            if pp.product_id not in price_by_product:
                price_by_product[pp.product_id] = pp

        product_ids = list(price_by_product.keys())
        stocks_map = {
            row['product_id']: row['quantity']
            for row in Stock.objects.filter(
                warehouse=warehouse,
                product_id__in=product_ids,
            ).values('product_id', 'quantity')
        }

        results = []
        for product_id, pp in price_by_product.items():
            product = pp.product
            stock_qty = stocks_map.get(product_id, Decimal('0'))
            units = [
                {
                    'id': product.base_unit_id,
                    'name': product.base_unit.name,
                    'short_name': product.base_unit.short_name,
                    'conversion_factor': '1.0000',
                    'is_base': True,
                }
            ]
            if not product.is_serialized:
                for pu in product.units.all():
                    if pu.unit_id == product.base_unit_id:
                        continue
                    units.append(
                        {
                            'id': pu.unit_id,
                            'name': pu.unit.name,
                            'short_name': pu.unit.short_name,
                            'conversion_factor': f'{pu.conversion_factor:.4f}',
                            'is_base': False,
                        }
                    )
            results.append(
                {
                    'product_id': product.id,
                    'name': product.name,
                    'sku': product.sku,
                    'category_name': product.category.name,
                    'is_serialized': product.is_serialized,
                    'base_unit_id': product.base_unit_id,
                    'base_unit_short_name': product.base_unit.short_name,
                    'units': units,
                    'cash_price': f'{pp.price:.2f}',
                    'stock_quantity': f'{stock_qty:.4f}',
                }
            )
        return Response(results)


class ContractSerialsView(APIView):
    """
    Yangi shartnoma tuzish uchun tanlangan ombor va mahsulotdagi IN_STOCK IMEI lar ro‘yxati.
    """

    permission_classes = [HasERPPermission]
    required_permission = 'contracts.manage'

    def get(self, request):
        warehouse_id = request.query_params.get('warehouse')
        product_id = request.query_params.get('product')
        search = (request.query_params.get('search') or '').strip()

        if not warehouse_id or not product_id:
            raise ValidationError(
                {'detail': "warehouse va product parametrlari majburiy"}
            )

        warehouse = Warehouse.objects.filter(pk=warehouse_id, is_active=True).first()
        if warehouse is None:
            raise ValidationError({'warehouse': "Faol ombor topilmadi"})
        if (
            not request.user.can_view_all_branches()
            and warehouse.branch_id != request.user.branch_id
        ):
            raise PermissionDenied("Sizda ushbu omborga kirish huquqi yo‘q")

        qs = SerialNumber.objects.filter(
            warehouse=warehouse,
            product_id=product_id,
            status=SerialNumber.Status.IN_STOCK,
        ).order_by('serial_number')
        if search:
            qs = qs.filter(serial_number__icontains=search)

        data = [
            {
                'id': sn.id,
                'serial_number': sn.serial_number,
                'product': sn.product_id,
                'warehouse': sn.warehouse_id,
            }
            for sn in qs[:200]
        ]
        return Response(data)
