from decimal import Decimal

from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.response import Response

from accounts.permissions import HasERPPermission

from .models import (
    Branch,
    Category,
    InventoryCount,
    InventoryCountItem,
    Product,
    SerialNumber,
    Stock,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from .serializers import (
    BranchSerializer,
    CategorySerializer,
    InventoryCountItemSerializer,
    InventoryCountSerializer,
    ProductSerializer,
    RecordCountItemSerializer,
    SerialNumberSerializer,
    StockMovementSerializer,
    StockSerializer,
    UnitOfMeasureSerializer,
    WarehouseSerializer,
)
from .services import (
    cancel_inventory_count,
    complete_inventory_count,
    create_movement,
    record_count_item,
    start_inventory_count,
)


def filter_queryset_by_branch(queryset, user, branch_field='warehouse__branch'):
    if not user or not user.is_authenticated:
        return queryset.none()
    if user.can_view_all_branches():
        return queryset
    if not user.branch_id:
        return queryset.none()
    return queryset.filter(**{branch_field: user.branch})


class BranchViewSet(viewsets.ModelViewSet):
    queryset = Branch.objects.all()
    serializer_class = BranchSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'


class WarehouseViewSet(viewsets.ModelViewSet):
    queryset = Warehouse.objects.select_related('branch').all()
    serializer_class = WarehouseSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'branch__name']

    def get_queryset(self):
        return filter_queryset_by_branch(
            super().get_queryset(), self.request.user, branch_field='branch'
        )

    def perform_create(self, serializer):
        user = self.request.user
        branch = serializer.validated_data.get('branch')
        if not user.can_view_all_branches() and branch != user.branch:
            raise PermissionDenied(
                "Siz faqat o'z filialingizda ombor yarata olasiz"
            )
        serializer.save()

    def perform_update(self, serializer):
        user = self.request.user
        branch = serializer.validated_data.get('branch', serializer.instance.branch)
        if not user.can_view_all_branches() and branch != user.branch:
            raise PermissionDenied(
                "Siz faqat o'z filialingizdagi omborni tahrirlay olasiz"
            )
        serializer.save()


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name']


class ProductViewSet(viewsets.ModelViewSet):
    queryset = (
        Product.objects.select_related('category', 'base_unit')
        .prefetch_related('units__unit')
        .order_by('-id')
    )
    serializer_class = ProductSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'sku']

    def get_queryset(self):
        qs = super().get_queryset()
        category = self.request.query_params.get('category')
        if category:
            qs = qs.filter(category_id=category)
        return qs


class UnitOfMeasureViewSet(viewsets.ModelViewSet):
    queryset = UnitOfMeasure.objects.all()
    serializer_class = UnitOfMeasureSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'
    filter_backends = [SearchFilter]
    search_fields = ['name', 'short_name']


class StockViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Stock.objects.select_related(
        'warehouse', 'warehouse__branch', 'product', 'product__category', 'product__base_unit'
    ).order_by('warehouse_id', 'product__name')
    serializer_class = StockSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    filter_backends = [SearchFilter]
    search_fields = ['product__name', 'product__sku', 'warehouse__name']

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(), self.request.user, branch_field='warehouse__branch'
        )
        warehouse = self.request.query_params.get('warehouse')
        category = self.request.query_params.get('category')
        if warehouse:
            qs = qs.filter(warehouse_id=warehouse)
        if category:
            qs = qs.filter(product__category_id=category)
        return qs


class SerialNumberViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = SerialNumber.objects.select_related(
        'product', 'warehouse', 'warehouse__branch'
    ).order_by('-updated_at', '-id')
    serializer_class = SerialNumberSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    filter_backends = [SearchFilter]
    search_fields = ['serial_number', 'product__name']

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(), self.request.user, branch_field='warehouse__branch'
        )
        status_param = self.request.query_params.get('status')
        warehouse = self.request.query_params.get('warehouse')
        product = self.request.query_params.get('product')
        if status_param:
            qs = qs.filter(status=status_param)
        if warehouse:
            qs = qs.filter(warehouse_id=warehouse)
        if product:
            qs = qs.filter(product_id=product)
        return qs


class StockMovementViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    queryset = StockMovement.objects.select_related(
        'warehouse',
        'warehouse__branch',
        'product',
        'unit',
        'serial_number',
        'created_by',
    ).order_by('-created_at', '-id')
    serializer_class = StockMovementSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.manage'
    filter_backends = [SearchFilter]
    search_fields = ['product__name', 'serial_number__serial_number', 'note']

    def get_queryset(self):
        return filter_queryset_by_branch(
            super().get_queryset(), self.request.user, branch_field='warehouse__branch'
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        warehouse = data['warehouse']
        if not request.user.can_view_all_branches() and warehouse.branch != request.user.branch:
            raise PermissionDenied(
                "Siz faqat o'z filialingizdagi omborda kirim/chiqim yarata olasiz"
            )

        result = create_movement(
            warehouse=warehouse,
            product=data['product'],
            unit=data['unit'],
            quantity=data['quantity'],
            movement_type=data['movement_type'],
            reason=data.get('reason', StockMovement.Reason.ADJUSTMENT),
            user=request.user,
            unit_cost=data.get('unit_cost', Decimal('0.00')),
            serial_numbers=data.get('serial_numbers'),
            reference_type=data.get('reference_type', ''),
            reference_id=data.get('reference_id'),
            note=data.get('note', ''),
            markup_category_id=data.get('markup_category_id'),
            price_type_id=data.get('price_type_id'),
        )

        if isinstance(result, list):
            out_serializer = self.get_serializer(result, many=True)
        else:
            out_serializer = self.get_serializer(result)
        return Response(out_serializer.data, status=status.HTTP_201_CREATED)


class InventoryCountViewSet(viewsets.ModelViewSet):
    queryset = (
        InventoryCount.objects.select_related(
            'warehouse',
            'warehouse__branch',
            'category',
            'created_by',
            'completed_by',
        )
        .prefetch_related('items__product', 'items__scanned_serials')
        .order_by('-created_at', '-id')
    )
    serializer_class = InventoryCountSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'inventory.view'
    write_permission = 'inventory.count'
    action_permissions = {
        'complete': 'inventory.complete_count',
    }
    filter_backends = [SearchFilter]
    search_fields = ['warehouse__name', 'note']

    def get_queryset(self):
        return filter_queryset_by_branch(
            super().get_queryset(), self.request.user, branch_field='warehouse__branch'
        )

    def perform_create(self, serializer):
        user = self.request.user
        warehouse = serializer.validated_data.get('warehouse')
        if not user.can_view_all_branches() and warehouse.branch != user.branch:
            raise PermissionDenied(
                "Siz faqat o'z filialingizdagi ombor uchun sanoq yarata olasiz"
            )
        serializer.save(created_by=user)

    def perform_update(self, serializer):
        if serializer.instance.status != InventoryCount.Status.DRAFT:
            raise ValidationError(
                {'status': "Faqat qoralama (DRAFT) holatidagi sanoqni tahrirlash mumkin"}
            )
        user = self.request.user
        warehouse = serializer.validated_data.get(
            'warehouse', serializer.instance.warehouse
        )
        if not user.can_view_all_branches() and warehouse.branch != user.branch:
            raise PermissionDenied(
                "Siz faqat o'z filialingizdagi ombor sanog'ini tahrirlay olasiz"
            )
        serializer.save()

    def perform_destroy(self, instance):
        if instance.status != InventoryCount.Status.DRAFT:
            raise ValidationError(
                {'status': "Faqat qoralama (DRAFT) holatidagi sanoqni o'chirish mumkin"}
            )
        instance.delete()

    @action(detail=True, methods=['post'], url_path='start')
    def start(self, request, pk=None):
        inventory_count = self.get_object()
        start_inventory_count(inventory_count=inventory_count, user=request.user)
        inventory_count = self.get_queryset().get(pk=inventory_count.pk)
        return Response(
            self.get_serializer(inventory_count).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['post'], url_path='record-item')
    def record_item(self, request, pk=None):
        inventory_count = self.get_object()
        if inventory_count.status != InventoryCount.Status.IN_PROGRESS:
            raise ValidationError(
                {
                    'status': (
                        "Faqat jarayondagi (IN_PROGRESS) sanoqqa ma'lumot kiritish mumkin"
                    )
                }
            )

        input_serializer = RecordCountItemSerializer(data=request.data)
        input_serializer.is_valid(raise_exception=True)
        data = input_serializer.validated_data

        product = Product.objects.filter(pk=data['product_id']).first()
        if product is None:
            raise ValidationError({'product_id': 'Mahsulot topilmadi'})

        if (
            inventory_count.category_id is not None
            and product.category_id != inventory_count.category_id
        ):
            raise ValidationError(
                {'product_id': 'Mahsulot tanlangan kategoriyaga tegishli emas'}
            )

        count_item, _ = InventoryCountItem.objects.get_or_create(
            inventory_count=inventory_count,
            product=product,
            defaults={'system_quantity': Decimal('0')},
        )
        count_item = record_count_item(
            count_item=count_item,
            actual_quantity=data.get('actual_quantity'),
            serial_numbers=data.get('serial_numbers'),
        )
        count_item = (
            InventoryCountItem.objects.select_related('product')
            .prefetch_related('scanned_serials')
            .get(pk=count_item.pk)
        )
        return Response(
            InventoryCountItemSerializer(count_item).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['post'], url_path='complete')
    def complete(self, request, pk=None):
        inventory_count = self.get_object()
        complete_inventory_count(inventory_count=inventory_count, user=request.user)
        inventory_count = self.get_queryset().get(pk=inventory_count.pk)
        return Response(
            self.get_serializer(inventory_count).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        inventory_count = self.get_object()
        cancel_inventory_count(inventory_count=inventory_count, user=request.user)
        inventory_count = self.get_queryset().get(pk=inventory_count.pk)
        return Response(
            self.get_serializer(inventory_count).data,
            status=status.HTTP_200_OK,
        )
