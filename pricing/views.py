from rest_framework import generics, mixins, status, viewsets
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from inventory.models import Product
from pricing.models import MarkupCategory, PriceType, ProductPrice
from pricing.serializers import (
    CurrentProductPriceItemSerializer,
    MarkupCategorySerializer,
    PriceTypeSerializer,
    ProductPriceSerializer,
    SetProductPriceSerializer,
)
from pricing.services import (
    get_reference_costs_map,
    set_product_price,
    update_markup_category_and_recalculate,
)


def _parse_bool_param(value):
    if value in ('true', 'True', '1'):
        return True
    if value in ('false', 'False', '0'):
        return False
    return None


class MarkupCategoryViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']
    queryset = MarkupCategory.objects.all().order_by('name', 'id')
    serializer_class = MarkupCategorySerializer
    permission_classes = [HasERPPermission]
    read_permission = ('pricing.view', 'inventory.manage')
    write_permission = 'pricing.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'description']

    def get_queryset(self):
        qs = super().get_queryset()
        is_active = _parse_bool_param(self.request.query_params.get('is_active'))
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        return qs

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        recalculated_count = update_markup_category_and_recalculate(
            markup_category=instance,
            percentage=data.get('percentage', instance.percentage),
            user=request.user,
            name=data.get('name'),
            description=data.get('description'),
            is_active=data.get('is_active'),
        )
        instance.refresh_from_db()
        out = dict(self.get_serializer(instance).data)
        out['recalculated_count'] = recalculated_count
        return Response(out, status=status.HTTP_200_OK)


class PriceTypeViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']
    queryset = PriceType.objects.all().order_by('id')
    serializer_class = PriceTypeSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'pricing.view'
    write_permission = 'pricing.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'code', 'description']

    def get_queryset(self):
        qs = super().get_queryset()
        is_active = _parse_bool_param(self.request.query_params.get('is_active'))
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        return qs


class CurrentPricesView(generics.ListAPIView):
    permission_classes = [HasERPPermission]
    required_permission = 'pricing.view'
    serializer_class = CurrentProductPriceItemSerializer
    filter_backends = [SearchFilter]
    search_fields = ['name', 'sku']

    def get_queryset(self):
        qs = Product.objects.select_related('category').order_by('name', 'id')
        category = self.request.query_params.get('category')
        if category:
            qs = qs.filter(category_id=category)
        return qs

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        products = list(page) if page is not None else list(queryset)

        product_ids = [p.id for p in products]
        ref_costs = get_reference_costs_map(products)

        active_prices_by_product: dict[int, dict[str, dict]] = {}
        if product_ids:
            active_prices = (
                ProductPrice.objects.filter(
                    product_id__in=product_ids,
                    is_active=True,
                )
                .select_related('price_type', 'markup_category')
                .order_by('price_type_id')
            )
            for pp in active_prices:
                active_prices_by_product.setdefault(pp.product_id, {})[
                    str(pp.price_type_id)
                ] = {
                    'id': pp.id,
                    'price_type_id': pp.price_type_id,
                    'price_type_name': pp.price_type.name,
                    'price_type_code': pp.price_type.code,
                    'price': f'{pp.price:.2f}',
                    'cost_snapshot': f'{pp.cost_snapshot:.2f}',
                    'markup_category_id': pp.markup_category_id,
                    'markup_category_name': (
                        pp.markup_category.name if pp.markup_category else None
                    ),
                    'markup_percentage_snapshot': (
                        f'{pp.markup_percentage_snapshot:.2f}'
                        if pp.markup_percentage_snapshot is not None
                        else None
                    ),
                    'is_below_cost': pp.is_below_cost,
                    'valid_from': pp.valid_from.isoformat() if pp.valid_from else None,
                    'note': pp.note,
                }

        items = [
            {
                'product_id': product.id,
                'product_name': product.name,
                'sku': product.sku,
                'category_id': product.category_id,
                'category_name': product.category.name,
                'is_serialized': product.is_serialized,
                'reference_cost': ref_costs[product.id],
                'prices': active_prices_by_product.get(product.id, {}),
            }
            for product in products
        ]

        serializer = self.get_serializer(items, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)


class SetProductPriceView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'pricing.manage'
    serializer_class = SetProductPriceSerializer

    def post(self, request):
        serializer = SetProductPriceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        product_price = set_product_price(
            product=data['product'],
            price_type=data['price_type'],
            price=data.get('price'),
            user=request.user,
            allow_below_cost=data['allow_below_cost'],
            note=data['note'],
            markup_category=data.get('markup_category'),
        )
        out = ProductPriceSerializer(product_price)
        return Response(out.data, status=status.HTTP_201_CREATED)


class ProductPriceHistoryView(generics.ListAPIView):
    permission_classes = [HasERPPermission]
    required_permission = 'pricing.view'
    serializer_class = ProductPriceSerializer
    filter_backends = [SearchFilter]
    search_fields = ['product__name', 'product__sku', 'note', 'created_by__username']

    def get_queryset(self):
        qs = (
            ProductPrice.objects.select_related(
                'product',
                'product__category',
                'price_type',
                'markup_category',
                'created_by',
            )
            .order_by('-valid_from', '-id')
        )
        product_id = self.request.query_params.get('product')
        price_type_id = self.request.query_params.get('price_type')
        is_active = _parse_bool_param(self.request.query_params.get('is_active'))
        is_below_cost = _parse_bool_param(
            self.request.query_params.get('is_below_cost')
        )

        if product_id:
            qs = qs.filter(product_id=product_id)
        if price_type_id:
            qs = qs.filter(price_type_id=price_type_id)
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        if is_below_cost is not None:
            qs = qs.filter(is_below_cost=is_below_cost)
        return qs
