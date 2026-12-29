import calendar
from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_DOWN, ROUND_HALF_UP

from django.db import connection, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from contracts.models import (
    Contract,
    ContractItem,
    ContractItemSerial,
    ContractPayment,
    ContractPaymentAllocation,
    InstallmentTariff,
    PaymentSchedule,
)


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


def _q3(value: Decimal) -> Decimal:
    return value.quantize(Decimal('0.001'), rounding=ROUND_HALF_UP)


def add_months(base_date: date, months_to_add: int) -> date:
    """
    Tashqi kutubxonasiz, calendar.monthrange yordamida asl sanaga oylar qo‘shadi.
    Masalan: 2026-01-31 + 1 oy -> 2026-02-28, + 2 oy -> 2026-03-31.
    """
    if not isinstance(base_date, date):
        raise ValidationError({'contract_date': "Noto‘g‘ri sana qiymati"})
    total_months = (base_date.year * 12 + (base_date.month - 1)) + int(months_to_add)
    target_year, zero_based_month = divmod(total_months, 12)
    target_month = zero_based_month + 1
    max_day = calendar.monthrange(target_year, target_month)[1]
    target_day = min(base_date.day, max_day)
    return date(target_year, target_month, target_day)


def calculate_schedule_amounts(financed_amount: Decimal, months: int) -> list[Decimal]:
    """
    Grafik bo‘yicha oylik to‘lov summalarini hisoblaydi.
    1..(months-1) oylar 1 000 so‘mgacha pastga yaxlitlanadi, oxirgi oy qoldiqni oladi.
    Yig‘indi har doim ANIQ financed_amount ga teng chiqadi.
    """
    financed_amount = _q2(_to_decimal(financed_amount, 'financed_amount'))
    if financed_amount <= Decimal('0.00'):
        raise ValidationError(
            {'financed_amount': "Grafik qarz summasi 0 dan katta bo‘lishi kerak"}
        )
    if not isinstance(months, int) or months <= 0:
        raise ValidationError({'months': "Oylar soni 0 dan katta butun son bo‘lishi kerak"})

    if months == 1:
        return [financed_amount]

    base_monthly = (financed_amount // (Decimal('1000') * months)) * Decimal('1000')
    if base_monthly <= Decimal('0'):
        base_monthly = (financed_amount / Decimal(months)).quantize(
            Decimal('1'), rounding=ROUND_DOWN
        )
    if base_monthly <= Decimal('0'):
        base_monthly = (financed_amount / Decimal(months)).quantize(
            Decimal('0.01'), rounding=ROUND_DOWN
        )

    base_monthly = _q2(base_monthly)
    last_monthly = _q2(financed_amount - base_monthly * (months - 1))
    return [base_monthly] * (months - 1) + [last_monthly]


def _generate_contract_number(contract_date: date | None = None) -> str:
    """
    Kunlik unikal shartnoma raqamini generatsiya qiladi: CN-YYYYMMDD-0001.
    PostgreSQL advisory lock orqali parallel so‘rovlarda to‘qnashuvning oldini oladi.
    """
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(734012)')

    ref_date = contract_date or timezone.localdate()
    date_str = ref_date.strftime('%Y%m%d')
    prefix = f'CN-{date_str}-'
    last_number = (
        Contract.objects.filter(contract_number__startswith=prefix)
        .order_by('-contract_number')
        .values_list('contract_number', flat=True)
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


def _get_active_cash_price(product):
    from pricing.models import ProductPrice

    return (
        ProductPrice.objects.select_related('price_type')
        .filter(
            product=product,
            is_active=True,
            price_type__is_active=True,
        )
        .filter(Q(price_type__is_default=True) | Q(price_type__code='CASH'))
        .order_by('-price_type__is_default', 'id')
        .first()
    )


def _check_branch_permission(user, branch_id):
    if not user.can_view_all_branches() and user.branch_id != branch_id:
        raise PermissionDenied(
            "Siz faqat o‘z filialingizdagi shartnomalar va omborlar bilan ishlay olasiz"
        )


@transaction.atomic
def create_installment_tariff(
    *,
    name: str,
    months: int,
    markup_percentage,
    description: str = '',
    is_active: bool = True,
    user,
) -> InstallmentTariff:
    if not user.has_erp_perm('contracts.manage_tariffs'):
        raise PermissionDenied("Nasiya tariflarini boshqarish uchun ruxsat yo‘q")

    cleaned_name = str(name or '').strip()
    if not cleaned_name:
        raise ValidationError({'name': "Tarif nomi bo‘sh bo‘lishi mumkin emas"})
    if InstallmentTariff.objects.filter(name__iexact=cleaned_name).exists():
        raise ValidationError({'name': "Bunday nomli tarif allaqachon mavjud"})

    if not isinstance(months, int) or isinstance(months, bool) or months <= 0:
        raise ValidationError({'months': "Oylar soni 0 dan katta butun son bo‘lishi kerak"})

    markup_pct = _q2(_to_decimal(markup_percentage, 'markup_percentage'))
    if markup_pct < Decimal('0.00'):
        raise ValidationError(
            {'markup_percentage': "Ustama foizi manfiy bo‘lishi mumkin emas"}
        )

    return InstallmentTariff.objects.create(
        name=cleaned_name,
        months=months,
        markup_percentage=markup_pct,
        description=str(description or '').strip()[:255],
        is_active=bool(is_active),
    )


@transaction.atomic
def update_installment_tariff(
    *,
    tariff: InstallmentTariff,
    user,
    name=None,
    months=None,
    markup_percentage=None,
    description=None,
    is_active=None,
) -> InstallmentTariff:
    if not user.has_erp_perm('contracts.manage_tariffs'):
        raise PermissionDenied("Nasiya tariflarini boshqarish uchun ruxsat yo‘q")

    locked_tariff = InstallmentTariff.objects.select_for_update().get(pk=tariff.pk)

    if name is not None:
        cleaned_name = str(name).strip()
        if not cleaned_name:
            raise ValidationError({'name': "Tarif nomi bo‘sh bo‘lishi mumkin emas"})
        if (
            InstallmentTariff.objects.filter(name__iexact=cleaned_name)
            .exclude(pk=locked_tariff.pk)
            .exists()
        ):
            raise ValidationError({'name': "Bunday nomli tarif allaqachon mavjud"})
        locked_tariff.name = cleaned_name

    if months is not None:
        if not isinstance(months, int) or isinstance(months, bool) or months <= 0:
            raise ValidationError(
                {'months': "Oylar soni 0 dan katta butun son bo‘lishi kerak"}
            )
        locked_tariff.months = months

    if markup_percentage is not None:
        markup_pct = _q2(_to_decimal(markup_percentage, 'markup_percentage'))
        if markup_pct < Decimal('0.00'):
            raise ValidationError(
                {'markup_percentage': "Ustama foizi manfiy bo‘lishi mumkin emas"}
            )
        locked_tariff.markup_percentage = markup_pct

    if description is not None:
        locked_tariff.description = str(description).strip()[:255]

    if is_active is not None:
        locked_tariff.is_active = bool(is_active)

    locked_tariff.save()
    return locked_tariff


@transaction.atomic
def create_contract(
    *,
    warehouse,
    customer,
    tariff,
    items,
    down_payment=Decimal('0.00'),
    down_payments=None,
    contract_date=None,
    guarantor_name='',
    guarantor_phone='',
    note='',
    user,
) -> Contract:
    from customers.models import Customer
    from customers.services import validate_customer_for_credit
    from inventory.models import Product, SerialNumber, Stock, StockMovement, UnitOfMeasure
    from inventory.services import create_movement, get_conversion_factor
    from pricing.services import calculate_price_with_markup

    # 1. Filial ruxsati va ombor tekshiruvi
    if warehouse is None:
        raise ValidationError({'warehouse': "Ombor tanlanishi shart"})
    _check_branch_permission(user, warehouse.branch_id)
    if not warehouse.is_active:
        raise ValidationError(
            {'warehouse': "Faol bo‘lmagan ombordan shartnoma tuzib bo‘lmaydi"}
        )

    # 2. Mijoz tekshiruvi (majburiy, faol, qora ro‘yxatda emas, pasport kiritilgan)
    if customer is not None and isinstance(customer, Customer):
        customer = Customer.objects.filter(pk=customer.pk).first()
    validate_customer_for_credit(customer)

    # 3. Tarif tekshiruvi
    if tariff is None:
        raise ValidationError({'tariff': "Muddat tarifi tanlanishi shart"})
    tariff = InstallmentTariff.objects.select_for_update().filter(pk=tariff.pk).first()
    if tariff is None or not tariff.is_active:
        raise ValidationError({'tariff': "Tanlangan muddat tarifi faol emas"})

    # 4. Mahsulot, narx va IMEI tekshiruvi
    if not items or not isinstance(items, list):
        raise ValidationError({'items': "Kamida 1 ta mahsulot kiritilishi shart"})

    prepared_items = []
    seen_product_ids = set()
    seen_serial_ids_global = set()
    base_cash_amount = Decimal('0.00')
    total_cost = Decimal('0.00')

    for idx, raw_item in enumerate(items):
        product = raw_item.get('product')
        if not isinstance(product, Product):
            product_id = raw_item.get('product_id') or product
            product = (
                Product.objects.select_related('base_unit').filter(pk=product_id).first()
                if product_id is not None
                else None
            )
        if product is None:
            raise ValidationError({'items': f"{idx + 1}-qator: Mahsulot topilmadi"})
        if not product.is_active:
            raise ValidationError(
                {'items': f"'{product.name}' faol holatda emas, shartnomaga qo‘shib bo‘lmaydi"}
            )
        if product.id in seen_product_ids:
            raise ValidationError(
                {
                    'items': (
                        f"'{product.name}' bir shartnomada takroran kiritilgan; "
                        "miqdorini bitta qatorda ko‘rsating"
                    )
                }
            )
        seen_product_ids.add(product.id)

        unit = raw_item.get('unit')
        if unit is None:
            unit_id = raw_item.get('unit_id')
            if unit_id is not None:
                unit = UnitOfMeasure.objects.filter(pk=unit_id).first()
                if unit is None:
                    raise ValidationError(
                        {'items': f"'{product.name}': O‘lchov birligi topilmadi"}
                    )
            else:
                unit = product.base_unit
        elif not isinstance(unit, UnitOfMeasure):
            unit = UnitOfMeasure.objects.filter(pk=unit).first()
            if unit is None:
                raise ValidationError(
                    {'items': f"'{product.name}': O‘lchov birligi topilmadi"}
                )

        quantity = _to_decimal(raw_item.get('quantity'), 'quantity')
        if quantity <= Decimal('0'):
            raise ValidationError(
                {'items': f"'{product.name}': Miqdor 0 dan katta bo‘lishi kerak"}
            )
        quantity = _q3(quantity)

        # Server-side Naqd narx snapshot
        cash_price_obj = _get_active_cash_price(product)
        if cash_price_obj is None:
            raise ValidationError(
                {'items': f"'{product.name}' uchun faol Naqd sotish narxi belgilanmagan"}
            )

        serial_ids = raw_item.get('serial_ids') or []
        if not isinstance(serial_ids, list):
            raise ValidationError(
                {'items': f"'{product.name}': serial_ids ro‘yxat bo‘lishi kerak"}
            )

        stock = (
            Stock.objects.select_for_update()
            .filter(warehouse=warehouse, product=product)
            .first()
        )

        if product.is_serialized:
            if unit.id != product.base_unit_id:
                raise ValidationError(
                    {
                        'items': (
                            f"'{product.name}': Seriyali mahsulot faqat asosiy "
                            "o‘lchov birligida sotiladi"
                        )
                    }
                )
            if quantity != quantity.to_integral_value():
                raise ValidationError(
                    {'items': f"'{product.name}': Seriyali mahsulot miqdori butun son bo‘lishi kerak"}
                )
            int_qty = int(quantity)
            if not serial_ids:
                raise ValidationError(
                    {'items': f"'{product.name}' uchun IMEI / seriya raqamlarini tanlash majburiy"}
                )
            if len(set(serial_ids)) != len(serial_ids):
                raise ValidationError(
                    {'items': f"'{product.name}': Seriya raqamlari ichida takroriy qiymatlar bor"}
                )
            if len(serial_ids) != int_qty:
                raise ValidationError(
                    {
                        'items': (
                            f"'{product.name}': Tanlangan IMEI soni ({len(serial_ids)}) "
                            f"miqdorga ({int_qty}) teng bo‘lishi kerak"
                        )
                    }
                )
            if any(sid in seen_serial_ids_global for sid in serial_ids):
                raise ValidationError(
                    {'items': "Bir xil seriya raqami shartnomada takroran ishlatilgan"}
                )
            seen_serial_ids_global.update(serial_ids)

            serial_objs = list(
                SerialNumber.objects.select_for_update().filter(id__in=serial_ids)
            )
            serial_map = {sn.id: sn for sn in serial_objs}
            ordered_serials = []
            for sid in serial_ids:
                sn_obj = serial_map.get(sid)
                if sn_obj is None:
                    raise ValidationError(
                        {'items': f"Seriya raqami topilmadi (ID: {sid})"}
                    )
                if sn_obj.product_id != product.id:
                    raise ValidationError(
                        {'items': f"IMEI {sn_obj.serial_number} '{product.name}' mahsulotiga tegishli emas"}
                    )
                if sn_obj.warehouse_id != warehouse.id:
                    raise ValidationError(
                        {'items': f"IMEI {sn_obj.serial_number} tanlangan omborda mavjud emas"}
                    )
                if sn_obj.status != SerialNumber.Status.IN_STOCK:
                    raise ValidationError(
                        {
                            'items': (
                                f"IMEI {sn_obj.serial_number} omborda sotuvga tayyor holatda emas "
                                f"(holati: {sn_obj.status})"
                            )
                        }
                    )
                ordered_serials.append(sn_obj)

            if stock is None or stock.quantity < quantity:
                avail = stock.quantity if stock else Decimal('0')
                raise ValidationError(
                    {'items': f"'{product.name}' uchun omborda yetarli qoldiq yo‘q (mavjud: {avail})"}
                )

            line_cost = sum(
                (sn.cost_price for sn in ordered_serials),
                Decimal('0.00'),
            )
            unit_cost = _q2(line_cost / quantity)
            unit_cash_price = _q2(cash_price_obj.price)
            line_cash_total = _q2(quantity * unit_cash_price)
            line_cost = _q2(line_cost)
        else:
            if serial_ids:
                raise ValidationError(
                    {'items': f"'{product.name}': Seriyasiz mahsulot uchun serial_ids yuborilmasligi kerak"}
                )
            conversion_factor = get_conversion_factor(product, unit)
            base_quantity = quantity * conversion_factor
            if stock is None or stock.quantity < base_quantity:
                avail = stock.quantity if stock else Decimal('0')
                raise ValidationError(
                    {'items': f"'{product.name}' uchun omborda yetarli qoldiq yo‘q (mavjud: {avail})"}
                )

            ordered_serials = []
            unit_cash_price = _q2(cash_price_obj.price * conversion_factor)
            unit_cost = _q2(stock.avg_cost * conversion_factor)
            line_cash_total = _q2(quantity * unit_cash_price)
            line_cost = _q2(base_quantity * stock.avg_cost)

        base_cash_amount += line_cash_total
        total_cost += line_cost
        prepared_items.append(
            {
                'product': product,
                'unit': unit,
                'quantity': quantity,
                'unit_cash_price': unit_cash_price,
                'unit_cost': unit_cost,
                'line_cash_total': line_cash_total,
                'serial_objs': ordered_serials,
            }
        )

    base_cash_amount = _q2(base_cash_amount)
    total_cost = _q2(total_cost)
    if base_cash_amount <= Decimal('0.00'):
        raise ValidationError(
            {'items': "Shartnoma asosiy naqd summasi 0 dan katta bo‘lishi kerak"}
        )

    # 5. Shartnoma summasini hisoblash (Variant A — umumiy narxga ustama, 1000 so‘mgacha ROUND_CEILING)
    total_amount = _q2(
        calculate_price_with_markup(base_cash_amount, tariff.markup_percentage)
    )
    markup_amount = _q2(total_amount - base_cash_amount)

    # 6. Boshlang‘ich to‘lov (down_payment) validatsiyasi
    if down_payment is None or down_payment == '':
        down_payment = Decimal('0.00')
    down_payment = _q2(_to_decimal(down_payment, 'down_payment'))

    if down_payment < Decimal('0.00'):
        raise ValidationError(
            {'down_payment': "Boshlang‘ich to‘lov manfiy bo‘lishi mumkin emas"}
        )
    if down_payment >= total_amount:
        raise ValidationError(
            {
                'down_payment': (
                    "Boshlang‘ich to‘lov umumiy summaga teng yoki undan katta bo‘lsa, "
                    "Naqd savdo bo‘limidan foydalaning"
                )
            }
        )

    if down_payments is None:
        down_payments = []
    if not isinstance(down_payments, list):
        raise ValidationError(
            {'down_payments': "Boshlang‘ich to‘lovlar ro‘yxat ko‘rinishida bo‘lishi kerak"}
        )

    prepared_down_payments = []
    if down_payment == Decimal('0.00'):
        if down_payments:
            raise ValidationError(
                {
                    'down_payments': (
                        "Boshlang‘ich to‘lov 0 bo‘lganda to‘lov qatorlari bo‘sh bo‘lishi kerak"
                    )
                }
            )
    else:
        if not down_payments:
            raise ValidationError(
                {
                    'down_payments': (
                        "Boshlang‘ich to‘lov kiritilganda kamida 1 ta to‘lov usuli ko‘rsatilishi shart"
                    )
                }
            )
        dp_sum = Decimal('0.00')
        for p_idx, raw_p in enumerate(down_payments):
            method = raw_p.get('method')
            if method not in ContractPayment.PaymentMethod.values:
                raise ValidationError(
                    {'down_payments': f"{p_idx + 1}-to‘lov: Noto‘g‘ri to‘lov usuli ({method})"}
                )
            amount = _q2(_to_decimal(raw_p.get('amount'), 'amount'))
            if amount <= Decimal('0.00'):
                raise ValidationError(
                    {'down_payments': f"{p_idx + 1}-to‘lov: Summa 0 dan katta bo‘lishi kerak"}
                )
            dp_sum += amount
            prepared_down_payments.append(
                {
                    'method': method,
                    'amount': amount,
                    'reference': (raw_p.get('reference') or '').strip()[:100],
                }
            )
        dp_sum = _q2(dp_sum)
        if dp_sum != down_payment:
            raise ValidationError(
                {
                    'down_payments': (
                        f"Boshlang‘ich to‘lov qatorlari yig‘indisi ({dp_sum}) "
                        f"boshlang‘ich to‘lov summasiga ({down_payment}) teng bo‘lishi kerak"
                    )
                }
            )

    # 7. Shartnoma yaratish, ombordan yechish va to‘lov grafigini tuzish
    effective_contract_date = contract_date or timezone.localdate()
    financed_amount = _q2(total_amount - down_payment)
    paid_amount = down_payment
    remaining_amount = financed_amount
    contract_number = _generate_contract_number(effective_contract_date)

    contract = Contract.objects.create(
        contract_number=contract_number,
        branch=warehouse.branch,
        warehouse=warehouse,
        customer=customer,
        tariff=tariff,
        months_snapshot=tariff.months,
        markup_percentage_snapshot=tariff.markup_percentage,
        contract_date=effective_contract_date,
        status=Contract.Status.ACTIVE,
        base_cash_amount=base_cash_amount,
        markup_amount=markup_amount,
        total_amount=total_amount,
        down_payment=down_payment,
        financed_amount=financed_amount,
        paid_amount=paid_amount,
        remaining_amount=remaining_amount,
        total_cost=total_cost,
        guarantor_name=(guarantor_name or '').strip()[:150],
        guarantor_phone=(guarantor_phone or '').strip()[:30],
        note=(note or '').strip(),
        created_by=user,
    )

    for item_data in prepared_items:
        contract_item = ContractItem.objects.create(
            contract=contract,
            product=item_data['product'],
            unit=item_data['unit'],
            quantity=item_data['quantity'],
            unit_cash_price=item_data['unit_cash_price'],
            unit_cost=item_data['unit_cost'],
            line_cash_total=item_data['line_cash_total'],
        )
        serial_objs = item_data['serial_objs']
        if serial_objs:
            ContractItemSerial.objects.bulk_create(
                [
                    ContractItemSerial(
                        contract_item=contract_item,
                        serial_number=sn_obj,
                    )
                    for sn_obj in serial_objs
                ]
            )

        create_movement(
            warehouse=warehouse,
            product=contract_item.product,
            unit=contract_item.unit,
            quantity=contract_item.quantity,
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=user,
            serial_numbers=(
                [sn.serial_number for sn in serial_objs]
                if contract_item.product.is_serialized
                else None
            ),
            reference_type='contract',
            reference_id=contract.id,
            note=f"Shartnoma {contract.contract_number}",
        )

    if down_payment > Decimal('0.00') and prepared_down_payments:
        created_dp = ContractPayment.objects.bulk_create(
            [
                ContractPayment(
                    contract=contract,
                    kind=ContractPayment.PaymentKind.DOWN_PAYMENT,
                    method=p['method'],
                    amount=p['amount'],
                    reference=p['reference'],
                    note="Boshlang‘ich to‘lov",
                    created_by=user,
                )
                for p in prepared_down_payments
            ]
        )
        from finance.models import CashTransaction
        from finance.services import record_cash_transaction

        for dp in created_dp:
            record_cash_transaction(
                branch=contract.branch,
                direction=CashTransaction.Direction.IN,
                method=dp.method,
                amount=dp.amount,
                source_type=CashTransaction.SourceType.CONTRACT_DOWN_PAYMENT,
                contract=contract,
                reference=dp.reference,
                user=user,
                description=f"Shartnoma boshlang‘ich to‘lovi {contract.contract_number}",
            )

    schedule_amounts = calculate_schedule_amounts(financed_amount, tariff.months)
    PaymentSchedule.objects.bulk_create(
        [
            PaymentSchedule(
                contract=contract,
                installment_number=idx,
                due_date=add_months(effective_contract_date, idx),
                planned_amount=planned_amt,
                paid_amount=Decimal('0.00'),
                status=PaymentSchedule.Status.PENDING,
            )
            for idx, planned_amt in enumerate(schedule_amounts, start=1)
        ]
    )

    from audit.services import log_audit

    log_audit(
        module='CONTRACTS',
        action='CONTRACT_CREATED',
        entity_type='Contract',
        entity_id=contract.id,
        entity_label=contract.contract_number,
        summary=(
            f"Shartnoma {contract.contract_number} tuzildi "
            f"({customer.full_name}, jami: {total_amount})"
        ),
        actor=user,
        branch=contract.branch,
        after_data={
            'customer': customer.full_name,
            'tariff': tariff.name,
            'months': tariff.months,
            'base_cash_amount': base_cash_amount,
            'total_amount': total_amount,
            'down_payment': down_payment,
            'financed_amount': financed_amount,
        },
    )

    return contract


@transaction.atomic
def accept_contract_payment(
    *,
    contract: Contract,
    payments,
    note: str = '',
    user,
) -> Contract:
    # 1. Ruxsat tekshiruvi
    if not user.has_erp_perm('contracts.accept_payment'):
        raise PermissionDenied("Shartnoma bo‘yicha to‘lov qabul qilish uchun ruxsat yo‘q")

    # 2-3. Shartnomani bloklash va filial/holat tekshiruvi
    locked_contract = (
        Contract.objects.select_for_update()
        .select_related('branch', 'warehouse')
        .get(pk=contract.pk)
    )
    _check_branch_permission(user, locked_contract.branch_id)

    if locked_contract.status != Contract.Status.ACTIVE:
        raise ValidationError(
            {'status': "Faqat faol (ACTIVE) holatdagi shartnoma bo‘yicha to‘lov qabul qilish mumkin"}
        )

    # 4. To‘lov qatorlarini tekshirish
    if not payments or not isinstance(payments, list):
        raise ValidationError(
            {'payments': "Kamida 1 ta to‘lov qatori kiritilishi shart"}
        )

    prepared_payments = []
    incoming_total = Decimal('0.00')
    for idx, raw_p in enumerate(payments):
        method = raw_p.get('method')
        if method not in ContractPayment.PaymentMethod.values:
            raise ValidationError(
                {'payments': f"{idx + 1}-to‘lov: Noto‘g‘ri to‘lov usuli ({method})"}
            )
        amount = _q2(_to_decimal(raw_p.get('amount'), 'amount'))
        if amount <= Decimal('0.00'):
            raise ValidationError(
                {'payments': f"{idx + 1}-to‘lov: To‘lov summasi 0 dan katta bo‘lishi kerak"}
            )
        incoming_total += amount
        prepared_payments.append(
            {
                'method': method,
                'amount': amount,
                'reference': (raw_p.get('reference') or '').strip()[:100],
            }
        )

    incoming_total = _q2(incoming_total)

    # 5. Qolgan qarzdan oshib ketmaslik tekshiruvi (penya yo‘q!)
    if incoming_total > locked_contract.remaining_amount:
        raise ValidationError(
            {
                'payments': (
                    f"To‘lov summasi qolgan qarzdan ({locked_contract.remaining_amount}) "
                    "oshib ketdi"
                )
            }
        )

    # 6. FIFO taqsimot
    schedules = list(
        locked_contract.schedules.select_for_update()
        .filter(
            status__in=[
                PaymentSchedule.Status.PENDING,
                PaymentSchedule.Status.PARTIAL,
            ]
        )
        .order_by('installment_number', 'id')
    )

    now = timezone.now()
    cleaned_note = (note or '').strip()[:255]
    sched_idx = 0

    from finance.models import CashTransaction
    from finance.services import record_cash_transaction

    for p in prepared_payments:
        payment_obj = ContractPayment.objects.create(
            contract=locked_contract,
            kind=ContractPayment.PaymentKind.INSTALLMENT,
            method=p['method'],
            amount=p['amount'],
            reference=p['reference'],
            note=cleaned_note,
            created_by=user,
        )

        record_cash_transaction(
            branch=locked_contract.branch,
            direction=CashTransaction.Direction.IN,
            method=payment_obj.method,
            amount=payment_obj.amount,
            source_type=CashTransaction.SourceType.CONTRACT_INSTALLMENT,
            contract=locked_contract,
            reference=payment_obj.reference,
            user=user,
            description=(
                f"Shartnoma oylik to‘lovi {locked_contract.contract_number}"
                + (f": {cleaned_note}" if cleaned_note else '')
            )[:255],
        )

        rem = p['amount']
        while rem > Decimal('0.00') and sched_idx < len(schedules):
            sched = schedules[sched_idx]
            sched_need = _q2(sched.planned_amount - sched.paid_amount)
            if sched_need <= Decimal('0.00'):
                sched_idx += 1
                continue

            alloc = min(rem, sched_need)
            ContractPaymentAllocation.objects.create(
                payment=payment_obj,
                schedule=sched,
                amount=alloc,
            )

            sched.paid_amount = _q2(sched.paid_amount + alloc)
            if sched.paid_amount == sched.planned_amount:
                sched.status = PaymentSchedule.Status.PAID
                sched.paid_at = now
                sched_idx += 1
            else:
                sched.status = PaymentSchedule.Status.PARTIAL
            sched.save(update_fields=['paid_amount', 'status', 'paid_at'])

            rem = _q2(rem - alloc)

    # 7-8. Shartnoma summalarini yangilash va to‘liq yopilsa COMPLETED ga o‘tkazish
    locked_contract.paid_amount = _q2(locked_contract.paid_amount + incoming_total)
    locked_contract.remaining_amount = _q2(
        locked_contract.total_amount - locked_contract.paid_amount
    )

    update_fields = ['paid_amount', 'remaining_amount']
    if locked_contract.remaining_amount == Decimal('0.00'):
        locked_contract.status = Contract.Status.COMPLETED
        locked_contract.completed_at = now
        update_fields.extend(['status', 'completed_at'])

    locked_contract.save(update_fields=update_fields)
    return locked_contract


@transaction.atomic
def cancel_contract(
    *,
    contract: Contract,
    refund_amount=None,
    refund_method: str = ContractPayment.PaymentMethod.CASH,
    reason: str,
    user,
) -> Contract:
    from inventory.models import StockMovement
    from inventory.services import create_movement

    # 1. Ruxsat tekshiruvi
    if not user.has_erp_perm('contracts.cancel'):
        raise PermissionDenied("Shartnomani bekor qilish uchun ruxsat yo‘q")

    # 2. Shartnomani bloklash va holat/sabab tekshiruvi
    locked_contract = (
        Contract.objects.select_for_update()
        .select_related('branch', 'warehouse')
        .get(pk=contract.pk)
    )
    _check_branch_permission(user, locked_contract.branch_id)

    if locked_contract.status != Contract.Status.ACTIVE:
        raise ValidationError(
            {'status': "Faqat faol (ACTIVE) holatdagi shartnomani bekor qilish mumkin"}
        )

    cleaned_reason = (reason or '').strip()
    if not cleaned_reason:
        raise ValidationError({'reason': "Bekor qilish sababi majburiy"})

    if refund_method not in ContractPayment.PaymentMethod.values:
        raise ValidationError({'refund_method': "Noto‘g‘ri qaytarish to‘lov usuli"})

    # 4. Qaytariladigan summa validatsiyasi (omborga qaytarishdan oldin tekshiramiz)
    if locked_contract.paid_amount > Decimal('0.00'):
        if refund_amount is None or refund_amount == '':
            final_refund = locked_contract.paid_amount
        else:
            final_refund = _q2(_to_decimal(refund_amount, 'refund_amount'))
        if final_refund < Decimal('0.00') or final_refund > locked_contract.paid_amount:
            raise ValidationError(
                {
                    'refund_amount': (
                        f"Qaytarish summasi 0 dan {locked_contract.paid_amount} gacha "
                        "bo‘lishi kerak"
                    )
                }
            )
    else:
        if refund_amount is not None and refund_amount != '':
            parsed_refund = _q2(_to_decimal(refund_amount, 'refund_amount'))
            if parsed_refund != Decimal('0.00'):
                raise ValidationError(
                    {
                        'refund_amount': (
                            "Shartnoma bo‘yicha to‘lov qilinmagan, qaytarish summasi 0 bo‘lishi kerak"
                        )
                    }
                )
        final_refund = Decimal('0.00')

    # 3. Barcha mahsulot va IMEI larni omborga qaytarish
    items = list(
        locked_contract.items.select_related('product', 'unit').order_by('id')
    )
    return_note = f"Shartnoma bekor qilindi {locked_contract.contract_number}: {cleaned_reason}"[:255]

    for item in items:
        if item.product.is_serialized:
            item_serials = list(
                ContractItemSerial.objects.select_for_update()
                .select_related('serial_number')
                .filter(contract_item=item, is_returned=False)
                .order_by('id')
            )
            if not item_serials:
                continue
            serial_strings = [s.serial_number.serial_number for s in item_serials]
            create_movement(
                warehouse=locked_contract.warehouse,
                product=item.product,
                unit=item.unit,
                quantity=Decimal(len(serial_strings)),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.RETURN,
                user=user,
                unit_cost=item.unit_cost,
                serial_numbers=serial_strings,
                reference_type='contract_cancel',
                reference_id=locked_contract.id,
                note=return_note,
            )
            ContractItemSerial.objects.filter(
                id__in=[s.id for s in item_serials]
            ).update(is_returned=True)
        else:
            create_movement(
                warehouse=locked_contract.warehouse,
                product=item.product,
                unit=item.unit,
                quantity=item.quantity,
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.RETURN,
                user=user,
                unit_cost=item.unit_cost,
                reference_type='contract_cancel',
                reference_id=locked_contract.id,
                note=return_note,
            )

    # 4b. REFUND to‘lov yozuvi yaratish va kassadan chiqim yozish
    if final_refund > Decimal('0.00'):
        ContractPayment.objects.create(
            contract=locked_contract,
            kind=ContractPayment.PaymentKind.REFUND,
            method=refund_method,
            amount=final_refund,
            note=cleaned_reason[:255],
            created_by=user,
        )
        from finance.models import CashTransaction
        from finance.services import record_cash_transaction

        record_cash_transaction(
            branch=locked_contract.branch,
            direction=CashTransaction.Direction.OUT,
            method=refund_method,
            amount=final_refund,
            source_type=CashTransaction.SourceType.CONTRACT_REFUND,
            contract=locked_contract,
            reference=locked_contract.contract_number,
            user=user,
            description=f"Shartnoma bekor qilindi {locked_contract.contract_number}: {cleaned_reason}"[:255],
        )

    # 5. Shartnomani CANCELLED holatiga o‘tkazish
    old_status = locked_contract.status
    locked_contract.status = Contract.Status.CANCELLED
    locked_contract.cancelled_by = user
    locked_contract.cancelled_at = timezone.now()
    locked_contract.cancel_reason = cleaned_reason[:255]
    locked_contract.save(
        update_fields=['status', 'cancelled_by', 'cancelled_at', 'cancel_reason']
    )

    from audit.services import log_audit

    log_audit(
        module='CONTRACTS',
        action='CONTRACT_CANCELLED',
        entity_type='Contract',
        entity_id=locked_contract.id,
        entity_label=locked_contract.contract_number,
        summary=(
            f"Shartnoma {locked_contract.contract_number} bekor qilindi "
            f"(qaytarildi: {final_refund})"
        ),
        actor=user,
        branch=locked_contract.branch,
        before_data={
            'status': old_status,
            'paid_amount': locked_contract.paid_amount,
            'remaining_amount': locked_contract.remaining_amount,
        },
        after_data={
            'status': locked_contract.status,
            'refund_amount': final_refund,
            'refund_method': refund_method,
            'cancel_reason': locked_contract.cancel_reason,
        },
    )

    return locked_contract
