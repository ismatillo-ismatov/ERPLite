from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.db import connection, transaction
from django.db.models import DecimalField, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from finance.models import (
    Cashbox,
    CashTransaction,
    Encashment,
    Expense,
    ExpenseCategory,
    PaymentMethod,
)

_METHOD_BALANCE_FIELD = {
    PaymentMethod.CASH: 'cash_balance',
    PaymentMethod.CARD: 'card_balance',
    PaymentMethod.TRANSFER: 'transfer_balance',
}


def _to_decimal(value, field_name: str) -> Decimal:
    if isinstance(value, (float, bool)):
        raise ValidationError(
            {field_name: "Qiymat Decimal turida bo‘lishi kerak (float mumkin emas)"}
        )
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError({field_name: "Noto‘g‘ri raqamli qiymat"})


def _q2(value: Decimal) -> Decimal:
    return value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def _check_branch_permission(user, branch_id):
    if not user.can_view_all_branches() and user.branch_id != branch_id:
        raise PermissionDenied(
            "Siz faqat o‘z filialingizdagi kassa va xarajatlar bilan ishlay olasiz"
        )


def _resolve_and_check_branch(user, branch):
    if branch is None:
        if not user.can_view_all_branches():
            if not user.branch_id:
                raise PermissionDenied("Sizga filial biriktirilmagan")
            branch = user.branch
        else:
            raise ValidationError({'branch': "Filial tanlanishi shart"})
    _check_branch_permission(user, branch.id)
    return branch


def _generate_daily_number(
    *,
    model_cls,
    field_name: str,
    prefix_code: str,
    lock_key: int,
    ref_date: date | None = None,
) -> str:
    """
    Kunlik unikal hujjat raqamini generatsiya qiladi: PREFIX-YYYYMMDD-0001.
    PostgreSQL advisory lock orqali parallel so‘rovlarda to‘qnashuvning oldini oladi.
    """
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s)', [lock_key])

    effective_date = ref_date or timezone.localdate()
    date_str = effective_date.strftime('%Y%m%d')
    prefix = f'{prefix_code}-{date_str}-'
    last_number = (
        model_cls.objects.filter(**{f'{field_name}__startswith': prefix})
        .order_by(f'-{field_name}')
        .values_list(field_name, flat=True)
        .first()
    )
    if last_number:
        try:
            seq = int(last_number.rsplit('-', 1)[-1]) + 1
        except (TypeError, ValueError):
            seq = 1
    else:
        seq = 1
    return f'{prefix}{seq:04d}'


def get_or_create_branch_cashbox(branch, lock: bool = False) -> Cashbox:
    if branch is None:
        raise ValidationError({'branch': "Filial ko‘rsatilishi shart"})
    cashbox, _ = Cashbox.objects.get_or_create(branch=branch)
    if lock:
        return Cashbox.objects.select_for_update().get(pk=cashbox.pk)
    return cashbox


@transaction.atomic
def record_cash_transaction(
    *,
    branch,
    direction: str,
    method: str,
    amount,
    source_type: str,
    user,
    reference: str = '',
    description: str = '',
    cash_sale=None,
    contract=None,
    expense=None,
    encashment=None,
) -> CashTransaction:
    if branch is None:
        raise ValidationError({'branch': "Filial ko‘rsatilishi shart"})

    if direction not in CashTransaction.Direction.values:
        raise ValidationError({'direction': f"Noto‘g‘ri yo‘nalish ({direction})"})

    if method not in PaymentMethod.values:
        raise ValidationError({'method': f"Noto‘g‘ri to‘lov usuli ({method})"})

    if source_type not in CashTransaction.SourceType.values:
        raise ValidationError({'source_type': f"Noto‘g‘ri manba turi ({source_type})"})

    parsed_amount = _q2(_to_decimal(amount, 'amount'))
    if parsed_amount <= Decimal('0.00'):
        raise ValidationError({'amount': "Summa 0 dan katta bo‘lishi kerak"})

    cashbox = get_or_create_branch_cashbox(branch, lock=True)
    balance_field = _METHOD_BALANCE_FIELD[method]
    current_balance = getattr(cashbox, balance_field)

    if direction == CashTransaction.Direction.OUT:
        if current_balance < parsed_amount:
            method_label = PaymentMethod(method).label
            raise ValidationError(
                {
                    'amount': (
                        f"Kassada yetarli {method_label} mablag‘i yo‘q "
                        f"(mavjud: {current_balance})"
                    )
                }
            )
        new_balance = _q2(current_balance - parsed_amount)
    else:
        new_balance = _q2(current_balance + parsed_amount)

    setattr(cashbox, balance_field, new_balance)
    cashbox.save(update_fields=[balance_field, 'updated_at'])

    tx_number = _generate_daily_number(
        model_cls=CashTransaction,
        field_name='transaction_number',
        prefix_code='CT',
        lock_key=734021,
    )

    return CashTransaction.objects.create(
        transaction_number=tx_number,
        branch=branch,
        cashbox=cashbox,
        direction=direction,
        method=method,
        amount=parsed_amount,
        balance_after=new_balance,
        source_type=source_type,
        cash_sale=cash_sale,
        contract=contract,
        expense=expense,
        encashment=encashment,
        reference=(reference or '').strip()[:100],
        description=(description or '').strip()[:255],
        created_by=user,
    )


@transaction.atomic
def create_manual_cash_transaction(
    *,
    branch,
    direction: str,
    method: str,
    amount,
    description: str,
    user,
    reference: str = '',
) -> CashTransaction:
    if not user.has_erp_perm('finance.manage_cash'):
        raise PermissionDenied("Qo‘lda kassa amaliyoti kiritish uchun ruxsat yo‘q")

    resolved_branch = _resolve_and_check_branch(user, branch)

    if direction not in CashTransaction.Direction.values:
        raise ValidationError({'direction': "Yo‘nalish IN yoki OUT bo‘lishi kerak"})

    cleaned_description = (description or '').strip()
    if not cleaned_description:
        raise ValidationError({'description': "Izoh kiritilishi majburiy"})

    source_type = (
        CashTransaction.SourceType.MANUAL_IN
        if direction == CashTransaction.Direction.IN
        else CashTransaction.SourceType.MANUAL_OUT
    )

    tx = record_cash_transaction(
        branch=resolved_branch,
        direction=direction,
        method=method,
        amount=amount,
        source_type=source_type,
        user=user,
        reference=reference,
        description=cleaned_description[:255],
    )

    from audit.services import log_audit

    before_balance = (
        _q2(tx.balance_after - tx.amount)
        if direction == CashTransaction.Direction.IN
        else _q2(tx.balance_after + tx.amount)
    )
    dir_label = "Kirim" if direction == CashTransaction.Direction.IN else "Chiqim"
    log_audit(
        module='FINANCE',
        action='MANUAL_CASH_TX',
        entity_type='CashTransaction',
        entity_id=tx.id,
        entity_label=tx.transaction_number,
        summary=(
            f"Qo‘lda kassa {dir_label.lower()} ({tx.transaction_number}): "
            f"{tx.amount} ({PaymentMethod(tx.method).label})"
        ),
        actor=user,
        branch=resolved_branch,
        before_data={'balance': before_balance, 'method': tx.method},
        after_data={
            'direction': tx.direction,
            'method': tx.method,
            'amount': tx.amount,
            'balance_after': tx.balance_after,
            'description': tx.description,
            'reference': tx.reference,
        },
    )

    return tx


@transaction.atomic
def create_expense_category(
    *,
    name: str,
    description: str = '',
    is_active: bool = True,
    user,
) -> ExpenseCategory:
    if not user.has_erp_perm('expenses.manage_categories'):
        raise PermissionDenied("Xarajat kategoriyalarini boshqarish uchun ruxsat yo‘q")

    cleaned_name = str(name or '').strip()
    if not cleaned_name:
        raise ValidationError({'name': "Kategoriya nomi bo‘sh bo‘lishi mumkin emas"})
    if ExpenseCategory.objects.filter(name__iexact=cleaned_name).exists():
        raise ValidationError({'name': "Bunday nomli kategoriya allaqachon mavjud"})

    return ExpenseCategory.objects.create(
        name=cleaned_name,
        description=str(description or '').strip()[:255],
        is_active=bool(is_active),
    )


@transaction.atomic
def update_expense_category(
    *,
    category: ExpenseCategory,
    user,
    name=None,
    description=None,
    is_active=None,
) -> ExpenseCategory:
    if not user.has_erp_perm('expenses.manage_categories'):
        raise PermissionDenied("Xarajat kategoriyalarini boshqarish uchun ruxsat yo‘q")

    locked_category = ExpenseCategory.objects.select_for_update().get(pk=category.pk)

    if name is not None:
        cleaned_name = str(name).strip()
        if not cleaned_name:
            raise ValidationError({'name': "Kategoriya nomi bo‘sh bo‘lishi mumkin emas"})
        if (
            ExpenseCategory.objects.filter(name__iexact=cleaned_name)
            .exclude(pk=locked_category.pk)
            .exists()
        ):
            raise ValidationError({'name': "Bunday nomli kategoriya allaqachon mavjud"})
        locked_category.name = cleaned_name

    if description is not None:
        locked_category.description = str(description).strip()[:255]

    if is_active is not None:
        locked_category.is_active = bool(is_active)

    locked_category.save()
    return locked_category


@transaction.atomic
def create_expense(
    *,
    branch,
    category,
    method: str,
    amount,
    description: str,
    user,
    expense_date: date | None = None,
) -> Expense:
    if not user.has_erp_perm('expenses.create'):
        raise PermissionDenied("Xarajat kiritish uchun ruxsat yo‘q")

    resolved_branch = _resolve_and_check_branch(user, branch)

    if category is None:
        raise ValidationError({'category': "Xarajat kategoriyasi tanlanishi shart"})
    category_obj = ExpenseCategory.objects.filter(pk=category.pk).first()
    if category_obj is None or not category_obj.is_active:
        raise ValidationError({'category': "Tanlangan xarajat kategoriyasi faol emas"})

    if method not in PaymentMethod.values:
        raise ValidationError({'method': f"Noto‘g‘ri to‘lov usuli ({method})"})

    parsed_amount = _q2(_to_decimal(amount, 'amount'))
    if parsed_amount <= Decimal('0.00'):
        raise ValidationError({'amount': "Xarajat summasi 0 dan katta bo‘lishi kerak"})

    cleaned_description = (description or '').strip()
    if not cleaned_description:
        raise ValidationError({'description': "Xarajat tavsifi majburiy"})

    effective_date = expense_date or timezone.localdate()
    cashbox = get_or_create_branch_cashbox(resolved_branch, lock=True)

    expense_number = _generate_daily_number(
        model_cls=Expense,
        field_name='expense_number',
        prefix_code='EXP',
        lock_key=734022,
        ref_date=effective_date,
    )

    expense = Expense.objects.create(
        expense_number=expense_number,
        branch=resolved_branch,
        cashbox=cashbox,
        category=category_obj,
        method=method,
        amount=parsed_amount,
        expense_date=effective_date,
        description=cleaned_description[:255],
        status=Expense.Status.ACTIVE,
        created_by=user,
    )

    record_cash_transaction(
        branch=resolved_branch,
        direction=CashTransaction.Direction.OUT,
        method=method,
        amount=parsed_amount,
        source_type=CashTransaction.SourceType.EXPENSE,
        user=user,
        expense=expense,
        reference=expense.expense_number,
        description=f"Xarajat ({category_obj.name}): {cleaned_description}"[:255],
    )

    from audit.services import log_audit

    log_audit(
        module='FINANCE',
        action='EXPENSE_CREATED',
        entity_type='Expense',
        entity_id=expense.id,
        entity_label=expense.expense_number,
        summary=(
            f"Xarajat yaratildi ({expense.expense_number}): "
            f"{category_obj.name} — {parsed_amount}"
        ),
        actor=user,
        branch=resolved_branch,
        after_data={
            'category': category_obj.name,
            'method': expense.method,
            'amount': expense.amount,
            'expense_date': expense.expense_date,
            'description': expense.description,
        },
    )

    return expense


@transaction.atomic
def cancel_expense(*, expense: Expense, reason: str, user) -> Expense:
    if not user.has_erp_perm('expenses.cancel'):
        raise PermissionDenied("Xarajatni bekor qilish uchun ruxsat yo‘q")

    locked_expense = (
        Expense.objects.select_for_update()
        .select_related('branch', 'category')
        .get(pk=expense.pk)
    )
    _check_branch_permission(user, locked_expense.branch_id)

    if locked_expense.status != Expense.Status.ACTIVE:
        raise ValidationError(
            {'status': "Faqat faol (ACTIVE) holatdagi xarajatni bekor qilish mumkin"}
        )

    cleaned_reason = (reason or '').strip()
    if not cleaned_reason:
        raise ValidationError({'reason': "Bekor qilish sababi majburiy"})

    locked_expense.status = Expense.Status.CANCELLED
    locked_expense.cancel_reason = cleaned_reason[:255]
    locked_expense.cancelled_by = user
    locked_expense.cancelled_at = timezone.now()
    locked_expense.save(
        update_fields=['status', 'cancel_reason', 'cancelled_by', 'cancelled_at']
    )

    record_cash_transaction(
        branch=locked_expense.branch,
        direction=CashTransaction.Direction.IN,
        method=locked_expense.method,
        amount=locked_expense.amount,
        source_type=CashTransaction.SourceType.EXPENSE_CANCEL,
        user=user,
        expense=locked_expense,
        reference=locked_expense.expense_number,
        description=f"Xarajat bekor qilindi ({locked_expense.expense_number}): {cleaned_reason}"[:255],
    )

    from audit.services import log_audit

    log_audit(
        module='FINANCE',
        action='EXPENSE_CANCELLED',
        entity_type='Expense',
        entity_id=locked_expense.id,
        entity_label=locked_expense.expense_number,
        summary=(
            f"Xarajat bekor qilindi ({locked_expense.expense_number}): "
            f"{locked_expense.amount}"
        ),
        actor=user,
        branch=locked_expense.branch,
        before_data={
            'status': Expense.Status.ACTIVE,
            'amount': locked_expense.amount,
        },
        after_data={
            'status': locked_expense.status,
            'cancel_reason': locked_expense.cancel_reason,
        },
    )

    return locked_expense


@transaction.atomic
def create_encashment(
    *,
    branch,
    method: str,
    amount,
    note: str = '',
    user,
) -> Encashment:
    if not user.has_erp_perm('finance.manage_cash'):
        raise PermissionDenied("Inkassatsiya yuborish uchun ruxsat yo‘q")

    resolved_branch = _resolve_and_check_branch(user, branch)

    if method not in PaymentMethod.values:
        raise ValidationError({'method': f"Noto‘g‘ri to‘lov usuli ({method})"})

    parsed_amount = _q2(_to_decimal(amount, 'amount'))
    if parsed_amount <= Decimal('0.00'):
        raise ValidationError({'amount': "Inkassatsiya summasi 0 dan katta bo‘lishi kerak"})

    cashbox = get_or_create_branch_cashbox(resolved_branch, lock=True)
    current_balance = getattr(cashbox, _METHOD_BALANCE_FIELD[method])

    pending_sum = Encashment.objects.filter(
        cashbox=cashbox,
        method=method,
        status=Encashment.Status.PENDING,
    ).aggregate(
        total=Coalesce(
            Sum('amount'),
            Decimal('0.00'),
            output_field=DecimalField(max_digits=16, decimal_places=2),
        )
    )['total']

    available = _q2(current_balance - pending_sum)
    if parsed_amount > available:
        raise ValidationError(
            {
                'amount': (
                    f"Inkassatsiya uchun mavjud mablag‘: {available} "
                    f"(kutilayotgan inkassatsiyalar: {pending_sum})"
                )
            }
        )

    enc_number = _generate_daily_number(
        model_cls=Encashment,
        field_name='encashment_number',
        prefix_code='ENC',
        lock_key=734023,
    )

    return Encashment.objects.create(
        encashment_number=enc_number,
        branch=resolved_branch,
        cashbox=cashbox,
        method=method,
        amount=parsed_amount,
        status=Encashment.Status.PENDING,
        note=(note or '').strip()[:255],
        created_by=user,
    )


@transaction.atomic
def confirm_encashment(*, encashment: Encashment, user) -> Encashment:
    if not user.has_erp_perm('finance.confirm_encashment'):
        raise PermissionDenied("Inkassatsiyani tasdiqlash uchun ruxsat yo‘q")

    locked_enc = (
        Encashment.objects.select_for_update()
        .select_related('branch', 'cashbox')
        .get(pk=encashment.pk)
    )
    _check_branch_permission(user, locked_enc.branch_id)

    if locked_enc.status != Encashment.Status.PENDING:
        raise ValidationError(
            {'status': "Faqat 'Tasdiq kutilmoqda' (PENDING) holatidagi inkassatsiyani qabul qilish mumkin"}
        )

    record_cash_transaction(
        branch=locked_enc.branch,
        direction=CashTransaction.Direction.OUT,
        method=locked_enc.method,
        amount=locked_enc.amount,
        source_type=CashTransaction.SourceType.ENCASHMENT,
        encashment=locked_enc,
        user=user,
        reference=locked_enc.encashment_number,
        description=f"Inkassatsiya qabul qilindi ({locked_enc.encashment_number})",
    )

    locked_enc.status = Encashment.Status.CONFIRMED
    locked_enc.confirmed_by = user
    locked_enc.confirmed_at = timezone.now()
    locked_enc.save(update_fields=['status', 'confirmed_by', 'confirmed_at'])

    from audit.services import log_audit

    log_audit(
        module='FINANCE',
        action='ENCASHMENT_CONFIRMED',
        entity_type='Encashment',
        entity_id=locked_enc.id,
        entity_label=locked_enc.encashment_number,
        summary=(
            f"Inkassatsiya tasdiqlandi ({locked_enc.encashment_number}): "
            f"{locked_enc.amount}"
        ),
        actor=user,
        branch=locked_enc.branch,
        before_data={'status': Encashment.Status.PENDING},
        after_data={
            'status': locked_enc.status,
            'method': locked_enc.method,
            'amount': locked_enc.amount,
        },
    )

    return locked_enc


@transaction.atomic
def reject_encashment(*, encashment: Encashment, reason: str, user) -> Encashment:
    if not user.has_erp_perm('finance.confirm_encashment'):
        raise PermissionDenied("Inkassatsiyani rad etish uchun ruxsat yo‘q")

    cleaned_reason = (reason or '').strip()
    if not cleaned_reason:
        raise ValidationError({'reason': "Rad etish sababi majburiy"})

    locked_enc = (
        Encashment.objects.select_for_update()
        .select_related('branch', 'cashbox')
        .get(pk=encashment.pk)
    )
    _check_branch_permission(user, locked_enc.branch_id)

    if locked_enc.status != Encashment.Status.PENDING:
        raise ValidationError(
            {'status': "Faqat 'Tasdiq kutilmoqda' (PENDING) holatidagi inkassatsiyani rad etish mumkin"}
        )

    locked_enc.status = Encashment.Status.REJECTED
    locked_enc.rejection_reason = cleaned_reason[:255]
    locked_enc.confirmed_by = user
    locked_enc.confirmed_at = timezone.now()
    locked_enc.save(
        update_fields=['status', 'rejection_reason', 'confirmed_by', 'confirmed_at']
    )

    from audit.services import log_audit

    log_audit(
        module='FINANCE',
        action='ENCASHMENT_REJECTED',
        entity_type='Encashment',
        entity_id=locked_enc.id,
        entity_label=locked_enc.encashment_number,
        summary=(
            f"Inkassatsiya rad etildi ({locked_enc.encashment_number}): "
            f"{locked_enc.rejection_reason}"
        ),
        actor=user,
        branch=locked_enc.branch,
        before_data={'status': Encashment.Status.PENDING},
        after_data={
            'status': locked_enc.status,
            'rejection_reason': locked_enc.rejection_reason,
        },
    )

    return locked_enc
