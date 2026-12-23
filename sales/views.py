from decimal import Decimal

from django.db.models import Q
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from inventory.models import Product, SerialNumber, Stock, Warehouse
from inventory.views import filter_queryset_by_branch
from pricing.models import ProductPrice
from sales.models import CashSale
from sales.serializers import (
    ApproveDiscountSerializer,
    CashSaleCreateSerializer,
    CashSaleDetailSerializer,
    CashSaleListSerializer,
    CashSaleReturnInputSerializer,
    RejectDiscountSerializer,
)
from sales.services import (
    approve_cash_sale_discount,
    create_cash_sale,
    reject_cash_sale_discount,
    return_cash_sale,
)


class CashSaleViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'head', 'options']
    queryset = (
        CashSale.objects.select_related(
            'branch',
            'warehouse',
            'customer',
            'created_by',
            'discount_approved_by',
        )
        .prefetch_related(
            'payments',
            'items__product',
            'items__unit',
            'items__item_serials__serial_number',
            'returns__created_by',
        )
        .order_by('-created_at', '-id')
    )
    permission_classes = [HasERPPermission]
    read_permission = 'sales.view'
    write_permission = 'sales.create'
    action_permissions = {
        'create': 'sales.create',
        'approve_discount': 'sales.approve_discount',
        'reject_discount': 'sales.approve_discount',
        'return_sale': 'sales.refund',
    }
    filter_backends = [SearchFilter]
    search_fields = [
        'sale_number',
        'customer__full_name',
        'customer__phone',
        'items__item_serials__serial_number__serial_number',
    ]

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return CashSaleDetailSerializer
        if self.action == 'create':
            return CashSaleCreateSerializer
        return CashSaleListSerializer

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(),
            self.request.user,
            branch_field='branch',
        )
        params = self.request.query_params
        status_param = params.get('status')
        warehouse_id = params.get('warehouse')
        customer_id = params.get('customer')
        date_from = params.get('date_from')
        date_to = params.get('date_to')

        if status_param:
            qs = qs.filter(status=status_param)
        if warehouse_id:
            qs = qs.filter(warehouse_id=warehouse_id)
        if customer_id:
            qs = qs.filter(customer_id=customer_id)
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return qs.distinct()

    def create(self, request, *args, **kwargs):
        serializer = CashSaleCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        sale = create_cash_sale(
            warehouse=data['warehouse'],
            customer=data.get('customer'),
            items=data['items'],
            payments=data.get('payments', []),
            discount_amount=data.get('discount_amount', Decimal('0.00')),
            discount_reason=data.get('discount_reason', ''),
            note=data.get('note', ''),
            user=request.user,
            allow_below_cost=data.get('allow_below_cost', False),
        )
        sale = self.get_queryset().get(pk=sale.pk)
        out = CashSaleDetailSerializer(sale, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='approve-discount')
    def approve_discount(self, request, pk=None):
        sale = self.get_object()
        serializer = ApproveDiscountSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated = approve_cash_sale_discount(
            sale=sale,
            user=request.user,
            allow_below_cost=serializer.validated_data.get('allow_below_cost', False),
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = CashSaleDetailSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reject-discount')
    def reject_discount(self, request, pk=None):
        sale = self.get_object()
        serializer = RejectDiscountSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated = reject_cash_sale_discount(
            sale=sale,
            user=request.user,
            reason=serializer.validated_data['reason'],
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = CashSaleDetailSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='return')
    def return_sale(self, request, pk=None):
        sale = self.get_object()
        serializer = CashSaleReturnInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        return_cash_sale(
            sale=sale,
            items_to_return=data['items'],
            refund_method=data['refund_method'],
            reason=data['reason'],
            user=request.user,
        )
        updated = self.get_queryset().get(pk=sale.pk)
        out = CashSaleDetailSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)


class PosWarehousesView(APIView):
    """
    Kassa va savdolar tarixi uchun foydalanuvchining filialiga tegishli faol omborlar ro‘yxati.
    """

    permission_classes = [HasERPPermission]
    required_permission = ('sales.create', 'sales.view')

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


class PosProductsView(APIView):
    """
    Kassa uchun faqat faol 'Naqd' narxiga ega mahsulotlarni tanlangan ombordagi qoldig‘i bilan qaytaradi.
    Tan narx (cost) maydonlari fosh qilinmaydi.
    """

    permission_classes = [HasERPPermission]
    required_permission = 'sales.create'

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

        # Deduplicate per product (preferring is_default=True)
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


class PosSerialsView(APIView):
    """
    Kassa uchun tanlangan ombor va mahsulotdagi IN_STOCK IMEI lar ro‘yxati.
    """

    permission_classes = [HasERPPermission]
    required_permission = 'sales.create'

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
