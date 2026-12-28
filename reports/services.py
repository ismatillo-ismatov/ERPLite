from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.contrib.auth import get_user_model
from django.db.models import Count, DecimalField, F, Min, Q, Sum
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from contracts.models import Contract, PaymentSchedule
from finance.models import Cashbox, CashTransaction, Encashment, Expense, PaymentMethod
from inventory.models import Branch, Category, Stock, Warehouse
from sales.models import CashSale, CashSaleItem, CashSaleReturn

User = get_user_model()

ZERO = Decimal('0.00')
ZERO_QTY = Decimal('0')
MONEY_FIELD = DecimalField(max_digits=18, decimal_places=2)
QTY_FIELD = DecimalField(max_digits=18, decimal_places=4)

INFLOW_SOURCE_TYPES = (
    CashTransaction.SourceType.CASH_SALE,
    CashTransaction.SourceType.CONTRACT_DOWN_PAYMENT,
    CashTransaction.SourceType.CONTRACT_INSTALLMENT,
)

COMPLETED_SALE_STATUSES = (
    CashSale.Status.COMPLETED,
    CashSale.Status.PARTIALLY_RETURNED,
    CashSale.Status.RETURNED,
)

ACTIVE_OR_COMPLETED_CONTRACT_STATUSES = (
    Contract.Status.ACTIVE,
    Contract.Status.COMPLETED,
)

AGING_BUCKETS = (
    ('1_7', '1–7 kun'),
    ('8_30', '8–30 kun'),
    ('31_60', '31–60 kun'),
    ('60_plus', '60+ kun'),
)
AGING_BUCKET_LABELS = dict(AGING_BUCKETS)


def _q2(value: Decimal | None) -> Decimal:
    if value is None:
        return ZERO
    if not isinstance(value, Decimal):
        value = Decimal(str(value))
    return value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def _pct(part: Decimal, total: Decimal) -> Decimal:
    if total <= ZERO:
        return ZERO
    return _q2((part * Decimal('100')) / total)


def _parse_int_param(value, field_name: str) -> int | None:
    if value is None or str(value).strip() == '':
        return None
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        raise ValidationError({field_name: "Noto‘g‘ri butun son qiymat"})
    if parsed <= 0:
        raise ValidationError({field_name: "ID musbat butun son bo‘lishi kerak"})
    return parsed


def _parse_date_param(value, field_name: str) -> date | None:
    if value is None or str(value).strip() == '':
        return None
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value).strip())
    except (TypeError, ValueError):
        raise ValidationError({field_name: "Sana YYYY-MM-DD formatida bo‘lishi kerak"})


def resolve_date_range(date_from=None, date_to=None) -> tuple[date, date]:
    today = timezone.localdate()
    parsed_from = _parse_date_param(date_from, 'date_from') or today.replace(day=1)
    parsed_to = _parse_date_param(date_to, 'date_to') or today
    if parsed_from > parsed_to:
        raise ValidationError(
            {'date_from': "Boshlanish sanasi tugash sanasidan katta bo‘lishi mumkin emas"}
        )
    return parsed_from, parsed_to


def resolve_branch_scope(user, branch_id=None) -> tuple[bool, int | None]:
    """
    Filial izolyatsiyasini qat'iy hisoblaydi.
    Qaytaradi: (is_empty, effective_branch_id)
    - Agar user.can_view_all_branches() False bo‘lsa, query'dagi branch_id e'tiborsiz qoldiriladi
      va faqat user.branch_id ishlatiladi; user.branch_id is None bo‘lsa bo‘sh natija (is_empty=True).
    """
    if not user or not user.is_authenticated:
        return True, None

    if not user.can_view_all_branches():
        if user.branch_id is None:
            return True, None
        return False, user.branch_id

    parsed_branch_id = _parse_int_param(branch_id, 'branch')
    return False, parsed_branch_id


def _get_branch_meta(effective_branch_id: int | None) -> dict:
    if effective_branch_id is None:
        return {'id': None, 'name': 'Barcha filiallar'}
    branch = Branch.objects.filter(pk=effective_branch_id).first()
    if branch is None:
        return {'id': effective_branch_id, 'name': ''}
    return {'id': branch.id, 'name': branch.name}


def _cash_sale_date_q(date_from: date, date_to: date) -> Q:
    return Q(
        completed_at__date__gte=date_from,
        completed_at__date__lte=date_to,
    ) | Q(
        completed_at__isnull=True,
        created_at__date__gte=date_from,
        created_at__date__lte=date_to,
    )


def _classify_aging_bucket(overdue_days: int) -> str:
    if overdue_days <= 7:
        return '1_7'
    if overdue_days <= 30:
        return '8_30'
    if overdue_days <= 60:
        return '31_60'
    return '60_plus'


def get_report_filters(user) -> dict:
    is_empty, effective_branch_id = resolve_branch_scope(user)
    if is_empty:
        branches = []
        warehouses = []
    else:
        branches_qs = Branch.objects.filter(is_active=True).order_by('name', 'id')
        warehouses_qs = Warehouse.objects.select_related('branch').filter(is_active=True).order_by(
            'branch__name', 'name', 'id'
        )
        if effective_branch_id is not None:
            branches_qs = branches_qs.filter(pk=effective_branch_id)
            warehouses_qs = warehouses_qs.filter(branch_id=effective_branch_id)
        branches = [{'id': b.id, 'name': b.name} for b in branches_qs]
        warehouses = [
            {
                'id': w.id,
                'name': w.name,
                'branch_id': w.branch_id,
                'branch_name': w.branch.name,
            }
            for w in warehouses_qs
        ]

    categories = [
        {'id': c.id, 'name': c.name}
        for c in Category.objects.filter(is_active=True).order_by('name', 'id')
    ]
    return {
        'branches': branches,
        'warehouses': warehouses,
        'categories': categories,
    }


def get_dashboard_data(user, branch_id=None, days=7) -> dict:
    if days is None or str(days).strip() == '':
        days_int = 7
    else:
        try:
            days_int = int(days)
        except (TypeError, ValueError):
            raise ValidationError({'days': "days faqat 7 yoki 30 bo‘lishi kerak"})
    if days_int not in (7, 30):
        raise ValidationError({'days': "days faqat 7 yoki 30 bo‘lishi kerak"})

    today = timezone.localdate()
    month_start = today.replace(day=1)
    start_date = today - timedelta(days=days_int - 1)

    is_empty, effective_branch_id = resolve_branch_scope(user, branch_id=branch_id)
    branch_meta = _get_branch_meta(effective_branch_id)

    empty_daily_series = [
        {
            'date': (start_date + timedelta(days=i)).isoformat(),
            'inflow': ZERO,
            'expense': ZERO,
        }
        for i in range(days_int)
    ]
    empty_payment_methods = [
        {
            'method': code,
            'label': label,
            'amount': ZERO,
            'share_percent': ZERO,
        }
        for code, label in PaymentMethod.choices
    ]

    if is_empty:
        return {
            'days': days_int,
            'as_of': today.isoformat(),
            'branch': branch_meta,
            'kpis': {
                'today_inflow': ZERO,
                'month_inflow': ZERO,
                'month_expenses': ZERO,
                'cashbox': {
                    'cash_balance': ZERO,
                    'card_balance': ZERO,
                    'transfer_balance': ZERO,
                    'total_balance': ZERO,
                },
                'contracts': {
                    'active_count': 0,
                    'total_remaining_amount': ZERO,
                    'overdue_count': 0,
                    'total_overdue_amount': ZERO,
                },
            },
            'action_center': {
                'pending_discounts_count': 0,
                'pending_encashments_count': 0,
                'low_stock_count': 0,
                'overdue_contracts_count': 0,
            },
            'daily_series': empty_daily_series,
            'payment_methods': empty_payment_methods,
        }

    # Base querysets with strict branch filter
    tx_inflow_qs = CashTransaction.objects.filter(
        direction=CashTransaction.Direction.IN,
        source_type__in=INFLOW_SOURCE_TYPES,
    )
    expense_qs = Expense.objects.filter(status=Expense.Status.ACTIVE)
    cashbox_qs = Cashbox.objects.all()
    active_contracts_qs = Contract.objects.filter(status=Contract.Status.ACTIVE)
    overdue_schedules_qs = PaymentSchedule.objects.filter(
        contract__status=Contract.Status.ACTIVE,
        due_date__lt=today,
    ).exclude(status=PaymentSchedule.Status.PAID)
    pending_discounts_qs = CashSale.objects.filter(
        status=CashSale.Status.PENDING_DISCOUNT
    )
    pending_encashments_qs = Encashment.objects.filter(
        status=Encashment.Status.PENDING
    )
    low_stock_qs = Stock.objects.filter(
        product__min_stock__gt=ZERO_QTY,
        quantity__lte=F('product__min_stock'),
    )

    if effective_branch_id is not None:
        tx_inflow_qs = tx_inflow_qs.filter(branch_id=effective_branch_id)
        expense_qs = expense_qs.filter(branch_id=effective_branch_id)
        cashbox_qs = cashbox_qs.filter(branch_id=effective_branch_id)
        active_contracts_qs = active_contracts_qs.filter(branch_id=effective_branch_id)
        overdue_schedules_qs = overdue_schedules_qs.filter(
            contract__branch_id=effective_branch_id
        )
        pending_discounts_qs = pending_discounts_qs.filter(
            branch_id=effective_branch_id
        )
        pending_encashments_qs = pending_encashments_qs.filter(
            branch_id=effective_branch_id
        )
        low_stock_qs = low_stock_qs.filter(warehouse__branch_id=effective_branch_id)

    # KPI aggregations
    today_inflow = _q2(
        tx_inflow_qs.filter(created_at__date=today).aggregate(
            total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )
    month_inflow = _q2(
        tx_inflow_qs.filter(
            created_at__date__gte=month_start,
            created_at__date__lte=today,
        ).aggregate(
            total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )
    month_expenses = _q2(
        expense_qs.filter(
            expense_date__gte=month_start,
            expense_date__lte=today,
        ).aggregate(
            total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )

    cb_agg = cashbox_qs.aggregate(
        cash_balance=Coalesce(Sum('cash_balance'), ZERO, output_field=MONEY_FIELD),
        card_balance=Coalesce(Sum('card_balance'), ZERO, output_field=MONEY_FIELD),
        transfer_balance=Coalesce(
            Sum('transfer_balance'), ZERO, output_field=MONEY_FIELD
        ),
    )
    cash_bal = _q2(cb_agg['cash_balance'])
    card_bal = _q2(cb_agg['card_balance'])
    transfer_bal = _q2(cb_agg['transfer_balance'])
    total_bal = _q2(cash_bal + card_bal + transfer_bal)

    contracts_agg = active_contracts_qs.aggregate(
        active_count=Count('id'),
        total_remaining_amount=Coalesce(
            Sum('remaining_amount'), ZERO, output_field=MONEY_FIELD
        ),
    )
    overdue_count = overdue_schedules_qs.values('contract_id').distinct().count()
    total_overdue_amount = _q2(
        overdue_schedules_qs.aggregate(
            total=Coalesce(
                Sum(F('planned_amount') - F('paid_amount')),
                ZERO,
                output_field=MONEY_FIELD,
            )
        )['total']
    )

    # Action Center
    pending_discounts_count = pending_discounts_qs.count()
    pending_encashments_count = pending_encashments_qs.count()
    low_stock_count = low_stock_qs.count()

    # Daily series for last `days_int` days
    inflow_by_day_rows = (
        tx_inflow_qs.filter(
            created_at__date__gte=start_date,
            created_at__date__lte=today,
        )
        .annotate(day=TruncDate('created_at'))
        .values('day')
        .annotate(total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD))
    )
    inflow_by_day = {row['day']: _q2(row['total']) for row in inflow_by_day_rows}

    expense_by_day_rows = (
        expense_qs.filter(
            expense_date__gte=start_date,
            expense_date__lte=today,
        )
        .values('expense_date')
        .annotate(total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD))
    )
    expense_by_day = {
        row['expense_date']: _q2(row['total']) for row in expense_by_day_rows
    }

    daily_series = []
    for i in range(days_int):
        day_date = start_date + timedelta(days=i)
        daily_series.append(
            {
                'date': day_date.isoformat(),
                'inflow': inflow_by_day.get(day_date, ZERO),
                'expense': expense_by_day.get(day_date, ZERO),
            }
        )

    # Payment methods share for last `days_int` days
    method_rows = (
        tx_inflow_qs.filter(
            created_at__date__gte=start_date,
            created_at__date__lte=today,
        )
        .values('method')
        .annotate(total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD))
    )
    method_map = {row['method']: _q2(row['total']) for row in method_rows}
    methods_total = sum(
        (method_map.get(code, ZERO) for code, _ in PaymentMethod.choices),
        ZERO,
    )

    payment_methods = [
        {
            'method': code,
            'label': label,
            'amount': method_map.get(code, ZERO),
            'share_percent': _pct(method_map.get(code, ZERO), methods_total),
        }
        for code, label in PaymentMethod.choices
    ]

    return {
        'days': days_int,
        'as_of': today.isoformat(),
        'branch': branch_meta,
        'kpis': {
            'today_inflow': today_inflow,
            'month_inflow': month_inflow,
            'month_expenses': month_expenses,
            'cashbox': {
                'cash_balance': cash_bal,
                'card_balance': card_bal,
                'transfer_balance': transfer_bal,
                'total_balance': total_bal,
            },
            'contracts': {
                'active_count': contracts_agg['active_count'],
                'total_remaining_amount': _q2(contracts_agg['total_remaining_amount']),
                'overdue_count': overdue_count,
                'total_overdue_amount': total_overdue_amount,
            },
        },
        'action_center': {
            'pending_discounts_count': pending_discounts_count,
            'pending_encashments_count': pending_encashments_count,
            'low_stock_count': low_stock_count,
            'overdue_contracts_count': overdue_count,
        },
        'daily_series': daily_series,
        'payment_methods': payment_methods,
    }


def get_pnl_report(user, date_from=None, date_to=None, branch_id=None) -> dict:
    parsed_from, parsed_to = resolve_date_range(date_from, date_to)
    is_empty, effective_branch_id = resolve_branch_scope(user, branch_id=branch_id)
    branch_meta = _get_branch_meta(effective_branch_id)

    if is_empty:
        return {
            'date_from': parsed_from.isoformat(),
            'date_to': parsed_to.isoformat(),
            'branch': branch_meta,
            'accrual': {
                'cash_sales_revenue': ZERO,
                'contracts_revenue': ZERO,
                'total_revenue': ZERO,
                'total_cogs': ZERO,
                'gross_profit': ZERO,
                'gross_margin_percent': ZERO,
                'total_expenses': ZERO,
                'net_profit': ZERO,
            },
            'cash_flow': {
                'cash_sales_in': ZERO,
                'contract_down_payments_in': ZERO,
                'contract_installments_in': ZERO,
                'gross_inflow': ZERO,
                'refunds_out': ZERO,
                'net_inflow': ZERO,
                'expenses_out': ZERO,
                'net_operating_cash_flow': ZERO,
                'encashments_out': ZERO,
            },
            'expenses_by_category': [],
        }

    # --- 1. ACCRUAL ---
    sales_qs = CashSale.objects.filter(
        status__in=COMPLETED_SALE_STATUSES,
    ).filter(_cash_sale_date_q(parsed_from, parsed_to))

    returns_qs = CashSaleReturn.objects.filter(
        created_at__date__gte=parsed_from,
        created_at__date__lte=parsed_to,
    )

    contracts_qs = Contract.objects.filter(
        status__in=ACTIVE_OR_COMPLETED_CONTRACT_STATUSES,
        contract_date__gte=parsed_from,
        contract_date__lte=parsed_to,
    )

    expenses_qs = Expense.objects.filter(
        status=Expense.Status.ACTIVE,
        expense_date__gte=parsed_from,
        expense_date__lte=parsed_to,
    )

    tx_qs = CashTransaction.objects.filter(
        created_at__date__gte=parsed_from,
        created_at__date__lte=parsed_to,
    )

    if effective_branch_id is not None:
        sales_qs = sales_qs.filter(branch_id=effective_branch_id)
        returns_qs = returns_qs.filter(sale__branch_id=effective_branch_id)
        contracts_qs = contracts_qs.filter(branch_id=effective_branch_id)
        expenses_qs = expenses_qs.filter(branch_id=effective_branch_id)
        tx_qs = tx_qs.filter(branch_id=effective_branch_id)

    cash_sales_gross = _q2(
        sales_qs.aggregate(
            total=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )
    cash_sale_refunds = _q2(
        returns_qs.aggregate(
            total=Coalesce(Sum('refund_amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )
    cash_sales_revenue = _q2(cash_sales_gross - cash_sale_refunds)

    contracts_agg = contracts_qs.aggregate(
        revenue=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD),
        cogs=Coalesce(Sum('total_cost'), ZERO, output_field=MONEY_FIELD),
    )
    contracts_revenue = _q2(contracts_agg['revenue'])
    contracts_cogs = _q2(contracts_agg['cogs'])

    total_revenue = _q2(cash_sales_revenue + contracts_revenue)

    # COGS for cash sales (unreturned portion only)
    completed_only_cogs = _q2(
        sales_qs.filter(status=CashSale.Status.COMPLETED).aggregate(
            total=Coalesce(Sum('total_cost'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )

    partial_sale_ids = list(
        sales_qs.filter(status=CashSale.Status.PARTIALLY_RETURNED).values_list(
            'id', flat=True
        )
    )
    partial_cogs = ZERO
    if partial_sale_ids:
        partial_item_rows = (
            CashSaleItem.objects.filter(sale_id__in=partial_sale_ids)
            .values('sale_id')
            .annotate(
                net_cost=Coalesce(
                    Sum((F('quantity') - F('returned_quantity')) * F('unit_cost')),
                    ZERO,
                    output_field=MONEY_FIELD,
                )
            )
        )
        partial_by_sale = {row['sale_id']: _q2(row['net_cost']) for row in partial_item_rows}
        for sale_id, fallback_cost in sales_qs.filter(
            id__in=partial_sale_ids
        ).values_list('id', 'total_cost'):
            partial_cogs += partial_by_sale.get(sale_id, _q2(fallback_cost))
        partial_cogs = _q2(partial_cogs)

    cash_sales_cogs = _q2(completed_only_cogs + partial_cogs)
    total_cogs = _q2(cash_sales_cogs + contracts_cogs)

    gross_profit = _q2(total_revenue - total_cogs)
    gross_margin_percent = _pct(gross_profit, total_revenue)

    total_expenses = _q2(
        expenses_qs.aggregate(
            total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD)
        )['total']
    )
    net_profit = _q2(gross_profit - total_expenses)

    # --- 2. CASH FLOW ---
    tx_rows = tx_qs.values('source_type').annotate(
        total=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD)
    )
    tx_by_source = {row['source_type']: _q2(row['total']) for row in tx_rows}

    cash_sales_in = tx_by_source.get(CashTransaction.SourceType.CASH_SALE, ZERO)
    contract_down_payments_in = tx_by_source.get(
        CashTransaction.SourceType.CONTRACT_DOWN_PAYMENT, ZERO
    )
    contract_installments_in = tx_by_source.get(
        CashTransaction.SourceType.CONTRACT_INSTALLMENT, ZERO
    )
    gross_inflow = _q2(
        cash_sales_in + contract_down_payments_in + contract_installments_in
    )

    refunds_out = _q2(
        tx_by_source.get(CashTransaction.SourceType.CASH_SALE_RETURN, ZERO)
        + tx_by_source.get(CashTransaction.SourceType.CONTRACT_REFUND, ZERO)
    )
    net_inflow = _q2(gross_inflow - refunds_out)

    expenses_out = _q2(
        tx_by_source.get(CashTransaction.SourceType.EXPENSE, ZERO)
        - tx_by_source.get(CashTransaction.SourceType.EXPENSE_CANCEL, ZERO)
    )
    net_operating_cash_flow = _q2(net_inflow - expenses_out)

    encashments_out = tx_by_source.get(CashTransaction.SourceType.ENCASHMENT, ZERO)

    # --- 3. EXPENSES BY CATEGORY ---
    cat_rows = (
        expenses_qs.values('category_id', 'category__name')
        .annotate(
            amount=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD),
            count=Count('id'),
        )
        .order_by('-amount', 'category__name')
    )
    expenses_by_category = [
        {
            'category_id': row['category_id'],
            'category_name': row['category__name'],
            'amount': _q2(row['amount']),
            'count': row['count'],
            'share_percent': _pct(_q2(row['amount']), total_expenses),
        }
        for row in cat_rows
    ]

    return {
        'date_from': parsed_from.isoformat(),
        'date_to': parsed_to.isoformat(),
        'branch': branch_meta,
        'accrual': {
            'cash_sales_revenue': cash_sales_revenue,
            'contracts_revenue': contracts_revenue,
            'total_revenue': total_revenue,
            'total_cogs': total_cogs,
            'gross_profit': gross_profit,
            'gross_margin_percent': gross_margin_percent,
            'total_expenses': total_expenses,
            'net_profit': net_profit,
        },
        'cash_flow': {
            'cash_sales_in': cash_sales_in,
            'contract_down_payments_in': contract_down_payments_in,
            'contract_installments_in': contract_installments_in,
            'gross_inflow': gross_inflow,
            'refunds_out': refunds_out,
            'net_inflow': net_inflow,
            'expenses_out': expenses_out,
            'net_operating_cash_flow': net_operating_cash_flow,
            'encashments_out': encashments_out,
        },
        'expenses_by_category': expenses_by_category,
    }


def get_debtors_report(user, branch_id=None, bucket=None, search='') -> dict:
    cleaned_bucket = (bucket or '').strip()
    if cleaned_bucket and cleaned_bucket not in AGING_BUCKET_LABELS:
        raise ValidationError({'bucket': "Noto‘g‘ri kechikish guruhi (bucket)"})

    today = timezone.localdate()
    is_empty, effective_branch_id = resolve_branch_scope(user, branch_id=branch_id)
    branch_meta = _get_branch_meta(effective_branch_id)

    bucket_stats = {
        key: {
            'key': key,
            'label': label,
            'count': 0,
            'overdue_amount': ZERO,
        }
        for key, label in AGING_BUCKETS
    }

    if is_empty:
        return {
            'as_of': today.isoformat(),
            'branch': branch_meta,
            'selected_bucket': cleaned_bucket or None,
            'buckets': list(bucket_stats.values()),
            'summary': {
                'total_count': 0,
                'total_overdue_amount': ZERO,
                'total_remaining_amount': ZERO,
            },
            'items': [],
        }

    overdue_filter = Q(schedules__due_date__lt=today) & ~Q(
        schedules__status=PaymentSchedule.Status.PAID
    )

    qs = (
        Contract.objects.select_related('branch', 'customer')
        .filter(status=Contract.Status.ACTIVE)
        .filter(overdue_filter)
    )

    if effective_branch_id is not None:
        qs = qs.filter(branch_id=effective_branch_id)

    cleaned_search = (search or '').strip()
    if cleaned_search:
        qs = qs.filter(
            Q(contract_number__icontains=cleaned_search)
            | Q(customer__full_name__icontains=cleaned_search)
            | Q(customer__phone__icontains=cleaned_search)
        )

    contracts = qs.annotate(
        oldest_due_date=Min('schedules__due_date', filter=overdue_filter),
        overdue_amount=Coalesce(
            Sum(
                F('schedules__planned_amount') - F('schedules__paid_amount'),
                filter=overdue_filter,
            ),
            ZERO,
            output_field=MONEY_FIELD,
        ),
    )

    all_rows = []
    for c in contracts:
        if c.oldest_due_date is None:
            continue
        overdue_days = (today - c.oldest_due_date).days
        if overdue_days <= 0:
            continue
        row_bucket = _classify_aging_bucket(overdue_days)
        row_overdue_amount = _q2(c.overdue_amount)
        row_remaining_amount = _q2(c.remaining_amount)

        bucket_stats[row_bucket]['count'] += 1
        bucket_stats[row_bucket]['overdue_amount'] = _q2(
            bucket_stats[row_bucket]['overdue_amount'] + row_overdue_amount
        )

        all_rows.append(
            {
                'contract_id': c.id,
                'contract_number': c.contract_number,
                'branch_id': c.branch_id,
                'branch_name': c.branch.name,
                'customer_id': c.customer_id,
                'customer_name': c.customer.full_name,
                'customer_phone': c.customer.phone,
                'is_blacklisted': c.customer.is_blacklisted,
                'oldest_due_date': c.oldest_due_date.isoformat(),
                'overdue_days': overdue_days,
                'overdue_amount': row_overdue_amount,
                'remaining_amount': row_remaining_amount,
                'bucket': row_bucket,
                'bucket_label': AGING_BUCKET_LABELS[row_bucket],
            }
        )

    all_rows.sort(
        key=lambda r: (-r['overdue_days'], -r['overdue_amount'], r['contract_id'])
    )

    if cleaned_bucket:
        filtered_rows = [r for r in all_rows if r['bucket'] == cleaned_bucket]
    else:
        filtered_rows = all_rows

    total_overdue = _q2(sum((r['overdue_amount'] for r in filtered_rows), ZERO))
    total_remaining = _q2(sum((r['remaining_amount'] for r in filtered_rows), ZERO))

    return {
        'as_of': today.isoformat(),
        'branch': branch_meta,
        'selected_bucket': cleaned_bucket or None,
        'buckets': list(bucket_stats.values()),
        'summary': {
            'total_count': len(filtered_rows),
            'total_overdue_amount': total_overdue,
            'total_remaining_amount': total_remaining,
        },
        'items': filtered_rows,
    }


def get_inventory_valuation_report(
    user,
    branch_id=None,
    warehouse_id=None,
    category_id=None,
    low_stock_only=False,
    search='',
) -> dict:
    today = timezone.localdate()
    is_empty, effective_branch_id = resolve_branch_scope(user, branch_id=branch_id)
    branch_meta = _get_branch_meta(effective_branch_id)

    parsed_warehouse_id = _parse_int_param(warehouse_id, 'warehouse')
    parsed_category_id = _parse_int_param(category_id, 'category')

    if isinstance(low_stock_only, str):
        low_only = low_stock_only.strip().lower() in ('true', '1', 'yes')
    else:
        low_only = bool(low_stock_only)

    if is_empty:
        return {
            'as_of': today.isoformat(),
            'branch': branch_meta,
            'summary': {
                'total_items_count': 0,
                'total_quantity': ZERO_QTY,
                'total_value': ZERO,
                'low_stock_count': 0,
            },
            'items': [],
        }

    base_qs = Stock.objects.select_related(
        'warehouse',
        'warehouse__branch',
        'product',
        'product__category',
        'product__base_unit',
    )

    if effective_branch_id is not None:
        base_qs = base_qs.filter(warehouse__branch_id=effective_branch_id)
    if parsed_warehouse_id is not None:
        base_qs = base_qs.filter(warehouse_id=parsed_warehouse_id)
    if parsed_category_id is not None:
        base_qs = base_qs.filter(product__category_id=parsed_category_id)

    cleaned_search = (search or '').strip()
    if cleaned_search:
        base_qs = base_qs.filter(
            Q(product__name__icontains=cleaned_search)
            | Q(product__sku__icontains=cleaned_search)
            | Q(warehouse__name__icontains=cleaned_search)
        )

    low_stock_count = base_qs.filter(
        product__min_stock__gt=ZERO_QTY,
        quantity__lte=F('product__min_stock'),
    ).count()

    if low_only:
        stocks_qs = base_qs.filter(
            product__min_stock__gt=ZERO_QTY,
            quantity__lte=F('product__min_stock'),
        )
    else:
        stocks_qs = base_qs.filter(quantity__gt=ZERO_QTY)

    stocks_qs = stocks_qs.order_by(
        'warehouse__branch__name',
        'warehouse__name',
        'product__name',
        'id',
    )

    items = []
    total_quantity = ZERO_QTY
    total_value = ZERO

    for s in stocks_qs:
        qty = s.quantity
        min_level = s.product.min_stock
        avg_cost = _q2(s.avg_cost)
        row_value = _q2(qty * avg_cost)
        is_low = bool(min_level > ZERO_QTY and qty <= min_level)

        total_quantity += qty
        total_value = _q2(total_value + row_value)

        items.append(
            {
                'stock_id': s.id,
                'warehouse_id': s.warehouse_id,
                'warehouse_name': s.warehouse.name,
                'branch_id': s.warehouse.branch_id,
                'branch_name': s.warehouse.branch.name,
                'product_id': s.product_id,
                'product_name': s.product.name,
                'sku': s.product.sku or '',
                'category_id': s.product.category_id,
                'category_name': s.product.category.name,
                'unit_short_name': s.product.base_unit.short_name,
                'quantity': qty,
                'min_stock_level': min_level,
                'avg_cost': avg_cost,
                'total_value': row_value,
                'is_low_stock': is_low,
            }
        )

    return {
        'as_of': today.isoformat(),
        'branch': branch_meta,
        'summary': {
            'total_items_count': len(items),
            'total_quantity': total_quantity,
            'total_value': total_value,
            'low_stock_count': low_stock_count,
        },
        'items': items,
    }


def get_sales_performance_report(
    user, date_from=None, date_to=None, branch_id=None
) -> dict:
    parsed_from, parsed_to = resolve_date_range(date_from, date_to)
    is_empty, effective_branch_id = resolve_branch_scope(user, branch_id=branch_id)
    branch_meta = _get_branch_meta(effective_branch_id)

    empty_totals = {
        'cash_sales_count': 0,
        'cash_sales_amount': ZERO,
        'contracts_count': 0,
        'contracts_amount': ZERO,
        'total_sales_amount': ZERO,
        'collected_cash_amount': ZERO,
        'expenses_amount': ZERO,
    }

    if is_empty:
        return {
            'date_from': parsed_from.isoformat(),
            'date_to': parsed_to.isoformat(),
            'branch': branch_meta,
            'totals': empty_totals,
            'by_branch': [],
            'by_employee': [],
        }

    branches_qs = Branch.objects.all().order_by('name', 'id')
    sales_qs = CashSale.objects.filter(
        status__in=COMPLETED_SALE_STATUSES,
    ).filter(_cash_sale_date_q(parsed_from, parsed_to))
    returns_qs = CashSaleReturn.objects.filter(
        created_at__date__gte=parsed_from,
        created_at__date__lte=parsed_to,
    )
    contracts_qs = Contract.objects.filter(
        status__in=ACTIVE_OR_COMPLETED_CONTRACT_STATUSES,
        contract_date__gte=parsed_from,
        contract_date__lte=parsed_to,
    )
    collected_qs = CashTransaction.objects.filter(
        direction=CashTransaction.Direction.IN,
        source_type__in=INFLOW_SOURCE_TYPES,
        created_at__date__gte=parsed_from,
        created_at__date__lte=parsed_to,
    )
    expenses_qs = Expense.objects.filter(
        status=Expense.Status.ACTIVE,
        expense_date__gte=parsed_from,
        expense_date__lte=parsed_to,
    )

    if effective_branch_id is not None:
        branches_qs = branches_qs.filter(pk=effective_branch_id)
        sales_qs = sales_qs.filter(branch_id=effective_branch_id)
        returns_qs = returns_qs.filter(sale__branch_id=effective_branch_id)
        contracts_qs = contracts_qs.filter(branch_id=effective_branch_id)
        collected_qs = collected_qs.filter(branch_id=effective_branch_id)
        expenses_qs = expenses_qs.filter(branch_id=effective_branch_id)

    # --- By Branch ---
    branch_sales_map = {
        row['branch_id']: (row['cnt'], _q2(row['amt']))
        for row in sales_qs.values('branch_id').annotate(
            cnt=Count('id'),
            amt=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    branch_returns_map = {
        row['sale__branch_id']: _q2(row['amt'])
        for row in returns_qs.values('sale__branch_id').annotate(
            amt=Coalesce(Sum('refund_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    branch_contracts_map = {
        row['branch_id']: (row['cnt'], _q2(row['amt']))
        for row in contracts_qs.values('branch_id').annotate(
            cnt=Count('id'),
            amt=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    branch_collected_map = {
        row['branch_id']: _q2(row['amt'])
        for row in collected_qs.values('branch_id').annotate(
            amt=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    branch_expenses_map = {
        row['branch_id']: _q2(row['amt'])
        for row in expenses_qs.values('branch_id').annotate(
            amt=Coalesce(Sum('amount'), ZERO, output_field=MONEY_FIELD),
        )
    }

    by_branch = []
    totals = dict(empty_totals)
    for b in branches_qs:
        cs_count, cs_gross = branch_sales_map.get(b.id, (0, ZERO))
        cs_refund = branch_returns_map.get(b.id, ZERO)
        cs_amount = _q2(cs_gross - cs_refund)

        ct_count, ct_amount = branch_contracts_map.get(b.id, (0, ZERO))
        total_sales = _q2(cs_amount + ct_amount)
        collected = branch_collected_map.get(b.id, ZERO)
        expenses = branch_expenses_map.get(b.id, ZERO)

        by_branch.append(
            {
                'branch_id': b.id,
                'branch_name': b.name,
                'cash_sales_count': cs_count,
                'cash_sales_amount': cs_amount,
                'contracts_count': ct_count,
                'contracts_amount': ct_amount,
                'total_sales_amount': total_sales,
                'collected_cash_amount': collected,
                'expenses_amount': expenses,
            }
        )

        totals['cash_sales_count'] += cs_count
        totals['cash_sales_amount'] = _q2(totals['cash_sales_amount'] + cs_amount)
        totals['contracts_count'] += ct_count
        totals['contracts_amount'] = _q2(totals['contracts_amount'] + ct_amount)
        totals['total_sales_amount'] = _q2(totals['total_sales_amount'] + total_sales)
        totals['collected_cash_amount'] = _q2(
            totals['collected_cash_amount'] + collected
        )
        totals['expenses_amount'] = _q2(totals['expenses_amount'] + expenses)

    by_branch.sort(key=lambda r: (-r['total_sales_amount'], r['branch_name']))

    # --- By Employee ---
    emp_sales_map = {
        row['created_by_id']: (row['cnt'], _q2(row['amt']))
        for row in sales_qs.values('created_by_id').annotate(
            cnt=Count('id'),
            amt=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    emp_returns_map = {
        row['sale__created_by_id']: _q2(row['amt'])
        for row in returns_qs.values('sale__created_by_id').annotate(
            amt=Coalesce(Sum('refund_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }
    emp_contracts_map = {
        row['created_by_id']: (row['cnt'], _q2(row['amt']))
        for row in contracts_qs.values('created_by_id').annotate(
            cnt=Count('id'),
            amt=Coalesce(Sum('total_amount'), ZERO, output_field=MONEY_FIELD),
        )
    }

    employee_ids = (
        set(emp_sales_map.keys())
        | set(emp_returns_map.keys())
        | set(emp_contracts_map.keys())
    )
    employees_qs = User.objects.select_related('role', 'branch').filter(
        id__in=employee_ids
    )

    by_employee = []
    for emp in employees_qs:
        cs_count, cs_gross = emp_sales_map.get(emp.id, (0, ZERO))
        cs_refund = emp_returns_map.get(emp.id, ZERO)
        cs_amount = _q2(cs_gross - cs_refund)

        ct_count, ct_amount = emp_contracts_map.get(emp.id, (0, ZERO))
        total_sales = _q2(cs_amount + ct_amount)

        full_name = f'{emp.first_name} {emp.last_name}'.strip() or emp.username
        by_employee.append(
            {
                'employee_id': emp.id,
                'employee_name': full_name,
                'username': emp.username,
                'role_name': emp.role.name if emp.role_id and emp.role else '—',
                'branch_name': (
                    emp.branch.name
                    if emp.branch_id and emp.branch
                    else 'Barcha filiallar'
                ),
                'cash_sales_count': cs_count,
                'cash_sales_amount': cs_amount,
                'contracts_count': ct_count,
                'contracts_amount': ct_amount,
                'total_sales_amount': total_sales,
            }
        )

    by_employee.sort(
        key=lambda r: (-r['total_sales_amount'], r['employee_name'].lower())
    )

    return {
        'date_from': parsed_from.isoformat(),
        'date_to': parsed_to.isoformat(),
        'branch': branch_meta,
        'totals': totals,
        'by_branch': by_branch,
        'by_employee': by_employee,
    }
