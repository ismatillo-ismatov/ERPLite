from decimal import Decimal

from django.db.models import Count, DecimalField, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from finance.models import (
    Cashbox,
    CashTransaction,
    Encashment,
    Expense,
    ExpenseCategory,
    PaymentMethod,
)
from finance.serializers import (
    CashboxSerializer,
    CashTransactionSerializer,
    EncashmentCreateSerializer,
    EncashmentRejectSerializer,
    EncashmentSerializer,
    ExpenseCancelSerializer,
    ExpenseCategorySerializer,
    ExpenseCreateSerializer,
    ExpenseSerializer,
    ManualCashTransactionInputSerializer,
)
from finance.services import (
    cancel_expense,
    confirm_encashment,
    create_encashment,
    create_expense,
    create_expense_category,
    create_manual_cash_transaction,
    get_or_create_branch_cashbox,
    reject_encashment,
    update_expense_category,
)
from inventory.models import Branch
from inventory.views import filter_queryset_by_branch


def _parse_bool_param(value):
    if value in ('true', 'True', '1'):
        return True
    if value in ('false', 'False', '0'):
        return False
    return None


def _ensure_cashboxes_for_visible_branches(user):
    branches_qs = Branch.objects.all()
    if not user.can_view_all_branches():
        if not user.branch_id:
            return
        branches_qs = branches_qs.filter(pk=user.branch_id)
    existing_branch_ids = set(
        Cashbox.objects.filter(branch__in=branches_qs).values_list(
            'branch_id', flat=True
        )
    )
    for branch in branches_qs:
        if branch.id not in existing_branch_ids:
            get_or_create_branch_cashbox(branch)


class FinanceBranchesView(APIView):
    """
    Kassa va xarajatlar bo‘limlari uchun foydalanuvchiga ruxsat etilgan filiallar ro‘yxati.
    """

    permission_classes = [HasERPPermission]
    required_permission = (
        'finance.view_cash',
        'expenses.view',
        'expenses.create',
    )

    def get(self, request):
        if request.user.can_view_all_branches():
            qs = Branch.objects.all().order_by('name', 'id')
        elif request.user.branch_id:
            qs = Branch.objects.filter(pk=request.user.branch_id)
        else:
            qs = Branch.objects.none()

        return Response(
            [
                {'id': b.id, 'name': b.name, 'address': b.address}
                for b in qs
            ]
        )


class CashboxViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'head', 'options']
    pagination_class = None
    serializer_class = CashboxSerializer
    permission_classes = [HasERPPermission]
    required_permission = 'finance.view_cash'

    def get_queryset(self):
        user = self.request.user
        _ensure_cashboxes_for_visible_branches(user)

        zero = Decimal('0.00')
        dec_field = DecimalField(max_digits=16, decimal_places=2)
        qs = (
            Cashbox.objects.select_related('branch')
            .annotate(
                pending_encashment_cash=Coalesce(
                    Sum(
                        'encashments__amount',
                        filter=Q(
                            encashments__status=Encashment.Status.PENDING,
                            encashments__method=PaymentMethod.CASH,
                        ),
                    ),
                    zero,
                    output_field=dec_field,
                ),
                pending_encashment_card=Coalesce(
                    Sum(
                        'encashments__amount',
                        filter=Q(
                            encashments__status=Encashment.Status.PENDING,
                            encashments__method=PaymentMethod.CARD,
                        ),
                    ),
                    zero,
                    output_field=dec_field,
                ),
                pending_encashment_transfer=Coalesce(
                    Sum(
                        'encashments__amount',
                        filter=Q(
                            encashments__status=Encashment.Status.PENDING,
                            encashments__method=PaymentMethod.TRANSFER,
                        ),
                    ),
                    zero,
                    output_field=dec_field,
                ),
            )
            .order_by('branch__name', 'id')
        )
        qs = filter_queryset_by_branch(qs, user, branch_field='branch')

        branch_id = self.request.query_params.get('branch')
        if branch_id:
            qs = qs.filter(branch_id=branch_id)

        return qs


class CashTransactionViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'head', 'options']
    lookup_value_regex = r'\d+'
    queryset = CashTransaction.objects.select_related(
        'branch',
        'cashbox',
        'cash_sale',
        'contract',
        'expense',
        'encashment',
        'created_by',
    ).order_by('-created_at', '-id')
    serializer_class = CashTransactionSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'finance.view_cash'
    write_permission = 'finance.manage_cash'
    action_permissions = {
        'list': 'finance.view_cash',
        'retrieve': 'finance.view_cash',
        'manual': 'finance.manage_cash',
    }
    filter_backends = [SearchFilter]
    search_fields = [
        'transaction_number',
        'reference',
        'description',
        'cash_sale__sale_number',
        'contract__contract_number',
        'expense__expense_number',
        'encashment__encashment_number',
        'created_by__username',
        'created_by__first_name',
        'created_by__last_name',
    ]

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(),
            self.request.user,
            branch_field='branch',
        )
        params = self.request.query_params
        branch_id = params.get('branch')
        direction = params.get('direction')
        method = params.get('method')
        source_type = params.get('source_type')
        date_from = params.get('date_from')
        date_to = params.get('date_to')

        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if direction:
            qs = qs.filter(direction=direction)
        if method:
            qs = qs.filter(method=method)
        if source_type:
            qs = qs.filter(source_type=source_type)
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return qs

    @action(detail=False, methods=['post'], url_path='manual')
    def manual(self, request):
        serializer = ManualCashTransactionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        tx = create_manual_cash_transaction(
            branch=data.get('branch'),
            direction=data['direction'],
            method=data['method'],
            amount=data['amount'],
            description=data['description'],
            reference=data.get('reference', ''),
            user=request.user,
        )
        tx = self.get_queryset().get(pk=tx.pk)
        out = CashTransactionSerializer(tx, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)


class EncashmentViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'head', 'options']
    lookup_value_regex = r'\d+'
    queryset = Encashment.objects.select_related(
        'branch',
        'cashbox',
        'created_by',
        'confirmed_by',
    ).order_by('-created_at', '-id')
    serializer_class = EncashmentSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'finance.view_cash'
    write_permission = 'finance.manage_cash'
    action_permissions = {
        'list': 'finance.view_cash',
        'retrieve': 'finance.view_cash',
        'create': 'finance.manage_cash',
        'confirm': 'finance.confirm_encashment',
        'reject': 'finance.confirm_encashment',
    }
    filter_backends = [SearchFilter]
    search_fields = [
        'encashment_number',
        'note',
        'rejection_reason',
        'created_by__username',
        'created_by__first_name',
        'created_by__last_name',
    ]

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(),
            self.request.user,
            branch_field='branch',
        )
        params = self.request.query_params
        status_param = params.get('status')
        branch_id = params.get('branch')
        method = params.get('method')
        date_from = params.get('date_from')
        date_to = params.get('date_to')

        if status_param:
            qs = qs.filter(status=status_param)
        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if method:
            qs = qs.filter(method=method)
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return qs

    def create(self, request, *args, **kwargs):
        serializer = EncashmentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        enc = create_encashment(
            branch=data.get('branch'),
            method=data['method'],
            amount=data['amount'],
            note=data.get('note', ''),
            user=request.user,
        )
        enc = self.get_queryset().get(pk=enc.pk)
        out = EncashmentSerializer(enc, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='confirm')
    def confirm(self, request, pk=None):
        enc = self.get_object()
        updated = confirm_encashment(encashment=enc, user=request.user)
        updated = self.get_queryset().get(pk=updated.pk)
        out = EncashmentSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='reject')
    def reject(self, request, pk=None):
        enc = self.get_object()
        serializer = EncashmentRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated = reject_encashment(
            encashment=enc,
            reason=serializer.validated_data['reason'],
            user=request.user,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = EncashmentSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)


class ExpenseCategoryViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'patch', 'head', 'options']
    queryset = ExpenseCategory.objects.all().order_by('name', 'id')
    serializer_class = ExpenseCategorySerializer
    permission_classes = [HasERPPermission]
    read_permission = ('expenses.view', 'expenses.create', 'expenses.manage_categories')
    write_permission = 'expenses.manage_categories'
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

        category = create_expense_category(
            name=data['name'],
            description=data.get('description', ''),
            is_active=data.get('is_active', True),
            user=request.user,
        )
        return Response(
            self.get_serializer(category).data,
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        updated = update_expense_category(
            category=instance,
            user=request.user,
            name=data.get('name'),
            description=data.get('description'),
            is_active=data.get('is_active'),
        )
        return Response(
            self.get_serializer(updated).data,
            status=status.HTTP_200_OK,
        )


class ExpenseViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    http_method_names = ['get', 'post', 'head', 'options']
    lookup_value_regex = r'\d+'
    queryset = Expense.objects.select_related(
        'branch',
        'cashbox',
        'category',
        'created_by',
        'cancelled_by',
    ).order_by('-expense_date', '-created_at', '-id')
    serializer_class = ExpenseSerializer
    permission_classes = [HasERPPermission]
    read_permission = 'expenses.view'
    write_permission = 'expenses.create'
    action_permissions = {
        'list': 'expenses.view',
        'retrieve': 'expenses.view',
        'summary': 'expenses.view',
        'create': 'expenses.create',
        'cancel': 'expenses.cancel',
    }
    filter_backends = [SearchFilter]
    search_fields = [
        'expense_number',
        'description',
        'category__name',
        'created_by__username',
        'created_by__first_name',
        'created_by__last_name',
    ]

    def get_queryset(self):
        qs = filter_queryset_by_branch(
            super().get_queryset(),
            self.request.user,
            branch_field='branch',
        )
        params = self.request.query_params
        branch_id = params.get('branch')
        category_id = params.get('category')
        method = params.get('method')
        status_param = params.get('status')
        date_from = params.get('date_from')
        date_to = params.get('date_to')

        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if category_id:
            qs = qs.filter(category_id=category_id)
        if method:
            qs = qs.filter(method=method)
        if status_param:
            qs = qs.filter(status=status_param)
        if date_from:
            qs = qs.filter(expense_date__gte=date_from)
        if date_to:
            qs = qs.filter(expense_date__lte=date_to)

        return qs

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        today = timezone.localdate()
        base_qs = filter_queryset_by_branch(
            Expense.objects.filter(status=Expense.Status.ACTIVE),
            request.user,
            branch_field='branch',
        )
        branch_id = request.query_params.get('branch')
        if branch_id:
            base_qs = base_qs.filter(branch_id=branch_id)

        zero = Decimal('0.00')
        dec_field = DecimalField(max_digits=16, decimal_places=2)

        today_total = base_qs.filter(expense_date=today).aggregate(
            total=Coalesce(Sum('amount'), zero, output_field=dec_field)
        )['total']

        month_qs = base_qs.filter(
            expense_date__year=today.year,
            expense_date__month=today.month,
        )
        month_total = month_qs.aggregate(
            total=Coalesce(Sum('amount'), zero, output_field=dec_field)
        )['total']

        by_category_rows = (
            month_qs.values('category_id', 'category__name')
            .annotate(
                total=Coalesce(Sum('amount'), zero, output_field=dec_field),
                count=Count('id'),
            )
            .order_by('-total', 'category__name')
        )

        by_category = [
            {
                'category_id': row['category_id'],
                'category_name': row['category__name'],
                'total': f"{row['total']:.2f}",
                'count': row['count'],
            }
            for row in by_category_rows
        ]

        return Response(
            {
                'today_total': f'{today_total:.2f}',
                'month_total': f'{month_total:.2f}',
                'by_category': by_category,
            }
        )

    def create(self, request, *args, **kwargs):
        serializer = ExpenseCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        expense = create_expense(
            branch=data.get('branch'),
            category=data['category'],
            method=data['method'],
            amount=data['amount'],
            expense_date=data.get('expense_date'),
            description=data['description'],
            user=request.user,
        )
        expense = self.get_queryset().get(pk=expense.pk)
        out = ExpenseSerializer(expense, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        expense = self.get_object()
        serializer = ExpenseCancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated = cancel_expense(
            expense=expense,
            reason=serializer.validated_data['reason'],
            user=request.user,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        out = ExpenseSerializer(updated, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_200_OK)
