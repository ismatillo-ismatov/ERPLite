from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.db import connection, transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from sales.models import (
    CashSale,
    CashSaleItem,
    CashSaleItemSerial,
    CashSalePayment,
    CashSaleReturn,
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


def _generate_sale_number() -> str:
    """
    Kunlik unikal savdo raqamini generatsiya qiladi: CS-YYYYMMDD-0001.
    PostgreSQL advisory lock orqali parallel so‘rovlarda to‘qnashuvning oldini oladi.
    """
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(734011)')

    today_str = timezone.localdate().strftime('%Y%m%d')
    prefix = f'CS-{today_str}-'
    last_number = (
        CashSale.objects.filter(sale_number__startswith=prefix)
        .order_by('-sale_number')
        .values_list('sale_number', flat=True)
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
            "Siz faqat o‘z filialingizdagi savdolar va omborlar bilan ishlay olasiz"
        )


def _validate_below_cost(*, total_cost: Decimal, total_amount: Decimal, user, allow_below_cost: bool):
    if total_cost > Decimal('0') and total_amount < total_cost:
        if not user.has_erp_perm('pricing.allow_below_cost'):
            raise PermissionDenied(
                "Tan narxdan past chegirma berish uchun Admin ruxsati (pricing.allow_below_cost) kerak"
            )
        if not allow_below_cost:
            raise ValidationError(
                {
                    'code': 'BELOW_COST_CONFIRMATION_REQUIRED',
                    'total_cost': str(_q2(total_cost)),
                    'total_amount': str(_q2(total_amount)),
                    'detail': (
                        f"Chegirmadan keyingi summa ({_q2(total_amount)}) "
                        f"tan narxdan ({_q2(total_cost)}) past. "
                        "Davom etishni tasdiqlaysizmi?"
                    ),
                }
            )


@transaction.atomic
def create_cash_sale(
    *,
    warehouse,
    customer=None,
    items,
    payments,
    discount_amount=Decimal('0.00'),
    discount_reason='',
    note='',
    user,
    allow_below_cost=False,
) -> CashSale:
    from customers.models import Customer
    from inventory.models import Product, SerialNumber, Stock, StockMovement, UnitOfMeasure
    from inventory.services import create_movement, get_conversion_factor

    # 1. Filial ruxsati va ombor tekshiruvi
    if warehouse is None:
        raise ValidationError({'warehouse': "Ombor tanlanishi shart"})
    _check_branch_permission(user, warehouse.branch_id)
    if not warehouse.is_active:
        raise ValidationError({'warehouse': "Faol bo‘lmagan ombordan savdo qilib bo‘lmaydi"})

    # 2. Mijoz tekshiruvi (ixtiyoriy; qora ro‘yxatdagi mijozga naqd savdoga ruxsat beriladi)
    if customer is not None:
        customer = Customer.objects.filter(pk=customer.pk).first()
        if customer is None:
            raise ValidationError({'customer': "Mijoz topilmadi"})
        if not customer.is_active:
            raise ValidationError(
                {'customer': "Arxivlangan (faol bo‘lmagan) mijozga savdo qilib bo‘lmaydi"}
            )

    # 3. Mahsulotlar (items) tekshiruvi va server-side narx snapshot
    if not items or not isinstance(items, list):
        raise ValidationError({'items': "Kamida 1 ta mahsulot kiritilishi shart"})

    prepared_items = []
    seen_product_ids = set()
    seen_serial_ids_global = set()
    subtotal_amount = Decimal('0.00')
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
                {'items': f"'{product.name}' faol holatda emas, sotib bo‘lmaydi"}
            )
        if product.id in seen_product_ids:
            raise ValidationError(
                {'items': f"'{product.name}' bir savdoda takroran kiritilgan; miqdorini bitta qatorda ko‘rsating"}
            )
        seen_product_ids.add(product.id)

        unit = raw_item.get('unit')
        if unit is None:
            unit_id = raw_item.get('unit_id')
            if unit_id is not None:
                unit = UnitOfMeasure.objects.filter(pk=unit_id).first()
                if unit is None:
                    raise ValidationError({'items': f"'{product.name}': O‘lchov birligi topilmadi"})
            else:
                unit = product.base_unit
        elif not isinstance(unit, UnitOfMeasure):
            unit = UnitOfMeasure.objects.filter(pk=unit).first()
            if unit is None:
                raise ValidationError({'items': f"'{product.name}': O‘lchov birligi topilmadi"})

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
                    {'items': f"'{product.name}': Seriyali mahsulot faqat asosiy o‘lchov birligida sotiladi"}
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
                    {'items': "Bir xil seriya raqami savdoda takroran ishlatilgan"}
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
            unit_price = _q2(cash_price_obj.price)
            line_total = _q2(quantity * unit_price)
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
            unit_price = _q2(cash_price_obj.price * conversion_factor)
            unit_cost = _q2(stock.avg_cost * conversion_factor)
            line_total = _q2(quantity * unit_price)
            line_cost = _q2(base_quantity * stock.avg_cost)

        subtotal_amount += line_total
        total_cost += line_cost
        prepared_items.append(
            {
                'product': product,
                'unit': unit,
                'quantity': quantity,
                'unit_price': unit_price,
                'unit_cost': unit_cost,
                'line_total': line_total,
                'serial_objs': ordered_serials,
            }
        )

    subtotal_amount = _q2(subtotal_amount)
    total_cost = _q2(total_cost)

    # 5. Chegirma validatsiyasi
    discount_amount = _q2(_to_decimal(discount_amount, 'discount_amount'))
    if discount_amount < Decimal('0.00'):
        raise ValidationError({'discount_amount': "Chegirma manfiy bo‘lishi mumkin emas"})
    if discount_amount > subtotal_amount:
        raise ValidationError(
            {'discount_amount': "Chegirma jami summadan katta bo‘lishi mumkin emas"}
        )

    cleaned_discount_reason = (discount_reason or '').strip()
    if discount_amount > Decimal('0.00') and not cleaned_discount_reason:
        raise ValidationError(
            {'discount_reason': "Chegirma kiritilganda sababini ko‘rsatish majburiy"}
        )

    total_amount = _q2(subtotal_amount - discount_amount)
    is_below_cost = total_cost > Decimal('0.00') and total_amount < total_cost

    # 6. Aralash to‘lov (Split Payment) validatsiyasi
    if payments is None:
        payments = []
    if not isinstance(payments, list):
        raise ValidationError({'payments': "To‘lovlar ro‘yxat ko‘rinishida bo‘lishi kerak"})

    prepared_payments = []
    payments_sum = Decimal('0.00')

    if total_amount == Decimal('0.00'):
        if payments:
            raise ValidationError(
                {'payments': "Jami summa 0 bo‘lganda to‘lov qatorlari kiritilmasligi kerak"}
            )
    else:
        if not payments:
            raise ValidationError(
                {'payments': "Kamida 1 ta to‘lov usuli kiritilishi shart"}
            )
        for p_idx, raw_payment in enumerate(payments):
            method = raw_payment.get('method')
            if method not in CashSalePayment.PaymentMethod.values:
                raise ValidationError(
                    {'payments': f"{p_idx + 1}-to‘lov: Noto‘g‘ri to‘lov usuli ({method})"}
                )
            amount = _q2(_to_decimal(raw_payment.get('amount'), 'amount'))
            if amount <= Decimal('0.00'):
                raise ValidationError(
                    {'payments': f"{p_idx + 1}-to‘lov: Summa 0 dan katta bo‘lishi kerak"}
                )
            payments_sum += amount
            prepared_payments.append(
                {
                    'method': method,
                    'amount': amount,
                    'reference': (raw_payment.get('reference') or '').strip()[:100],
                }
            )
        payments_sum = _q2(payments_sum)
        if payments_sum != total_amount:
            raise ValidationError(
                {
                    'payments': (
                        f"To‘lovlar yig‘indisi ({payments_sum}) jami to‘lov summasiga "
                        f"({total_amount}) teng bo‘lishi kerak"
                    )
                }
            )

    # 7. Chegirma tasdiqlash oqimi
    needs_discount_approval = (
        discount_amount > Decimal('0.00')
        and not user.has_erp_perm('sales.approve_discount')
    )

    if not needs_discount_approval and discount_amount > Decimal('0.00') and is_below_cost:
        _validate_below_cost(
            total_cost=total_cost,
            total_amount=total_amount,
            user=user,
            allow_below_cost=allow_below_cost,
        )

    now = timezone.now()
    sale_number = _generate_sale_number()

    sale = CashSale.objects.create(
        sale_number=sale_number,
        branch=warehouse.branch,
        warehouse=warehouse,
        customer=customer,
        status=(
            CashSale.Status.PENDING_DISCOUNT
            if needs_discount_approval
            else CashSale.Status.COMPLETED
        ),
        subtotal_amount=subtotal_amount,
        discount_amount=discount_amount,
        total_amount=total_amount,
        total_cost=total_cost,
        is_below_cost=is_below_cost,
        discount_reason=cleaned_discount_reason,
        discount_approved_by=(
            user
            if (not needs_discount_approval and discount_amount > Decimal('0.00'))
            else None
        ),
        discount_approved_at=(
            now
            if (not needs_discount_approval and discount_amount > Decimal('0.00'))
            else None
        ),
        note=(note or '').strip()[:255],
        created_by=user,
        completed_at=None if needs_discount_approval else now,
    )

    created_items = []
    for item_data in prepared_items:
        sale_item = CashSaleItem.objects.create(
            sale=sale,
            product=item_data['product'],
            unit=item_data['unit'],
            quantity=item_data['quantity'],
            unit_price=item_data['unit_price'],
            unit_cost=item_data['unit_cost'],
            line_total=item_data['line_total'],
        )
        if item_data['serial_objs']:
            CashSaleItemSerial.objects.bulk_create(
                [
                    CashSaleItemSerial(sale_item=sale_item, serial_number=sn_obj)
                    for sn_obj in item_data['serial_objs']
                ]
            )
        created_items.append((sale_item, item_data['serial_objs']))

    created_payments = []
    if prepared_payments:
        created_payments = CashSalePayment.objects.bulk_create(
            [
                CashSalePayment(
                    sale=sale,
                    method=p['method'],
                    amount=p['amount'],
                    reference=p['reference'],
                )
                for p in prepared_payments
            ]
        )

    # Holat B: Ombor qoldig‘ini va IMEI statusini yechish hamda kassaga kirim yozish
    if not needs_discount_approval:
        for sale_item, serial_objs in created_items:
            create_movement(
                warehouse=warehouse,
                product=sale_item.product,
                unit=sale_item.unit,
                quantity=sale_item.quantity,
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=user,
                serial_numbers=(
                    [sn.serial_number for sn in serial_objs]
                    if sale_item.product.is_serialized
                    else None
                ),
                reference_type='cash_sale',
                reference_id=sale.id,
                note=f"Naqd savdo {sale.sale_number}",
            )

        if sale.status == CashSale.Status.COMPLETED and created_payments:
            from finance.models import CashTransaction
            from finance.services import record_cash_transaction

            for payment in created_payments:
                record_cash_transaction(
                    branch=sale.branch,
                    direction=CashTransaction.Direction.IN,
                    method=payment.method,
                    amount=payment.amount,
                    source_type=CashTransaction.SourceType.CASH_SALE,
                    cash_sale=sale,
                    reference=payment.reference,
                    user=user,
                    description=f"Naqd savdo {sale.sale_number}",
                )

    return sale


@transaction.atomic
def approve_cash_sale_discount(*, sale: CashSale, user, allow_below_cost: bool = False) -> CashSale:
    from inventory.models import SerialNumber, Stock, StockMovement
    from inventory.services import create_movement, get_conversion_factor

    if not user.has_erp_perm('sales.approve_discount'):
        raise PermissionDenied("Chegirmani tasdiqlash uchun ruxsat yo‘q")

    locked_sale = (
        CashSale.objects.select_for_update()
        .select_related('warehouse', 'branch')
        .get(pk=sale.pk)
    )
    _check_branch_permission(user, locked_sale.branch_id)

    if locked_sale.status != CashSale.Status.PENDING_DISCOUNT:
        raise ValidationError(
            {'status': "Faqat 'Chegirma tasdig‘ini kutmoqda' holatidagi savdoni tasdiqlash mumkin"}
        )

    if locked_sale.total_cost > Decimal('0.00') and locked_sale.total_amount < locked_sale.total_cost:
        _validate_below_cost(
            total_cost=locked_sale.total_cost,
            total_amount=locked_sale.total_amount,
            user=user,
            allow_below_cost=allow_below_cost,
        )

    sale_items = list(
        locked_sale.items.select_related('product', 'unit')
        .prefetch_related('item_serials__serial_number')
        .order_by('id')
    )

    # Ombordagi qoldiq va IMEI larni qayta tekshirib chiqim (OUT / SALE) bajarish
    for sale_item in sale_items:
        stock = (
            Stock.objects.select_for_update()
            .filter(warehouse=locked_sale.warehouse, product=sale_item.product)
            .first()
        )
        if sale_item.product.is_serialized:
            item_serials = list(sale_item.item_serials.select_related('serial_number').all())
            serial_ids = [s.serial_number_id for s in item_serials]
            locked_serials = list(
                SerialNumber.objects.select_for_update().filter(id__in=serial_ids)
            )
            locked_map = {sn.id: sn for sn in locked_serials}
            serial_strings = []
            for s in item_serials:
                sn_obj = locked_map.get(s.serial_number_id)
                if (
                    sn_obj is None
                    or sn_obj.warehouse_id != locked_sale.warehouse_id
                    or sn_obj.status != SerialNumber.Status.IN_STOCK
                ):
                    raise ValidationError(
                        {
                            'serial_numbers': (
                                f"IMEI {s.serial_number.serial_number} omborda mavjud emas "
                                f"(holati: {sn_obj.status if sn_obj else 'TOPILMADI'}). "
                                "Savdoni tasdiqlab bo‘lmaydi."
                            )
                        }
                    )
                serial_strings.append(sn_obj.serial_number)

            if stock is None or stock.quantity < sale_item.quantity:
                avail = stock.quantity if stock else Decimal('0')
                raise ValidationError(
                    {'quantity': f"'{sale_item.product.name}' qoldig‘i yetarli emas (mavjud: {avail})"}
                )

            create_movement(
                warehouse=locked_sale.warehouse,
                product=sale_item.product,
                unit=sale_item.unit,
                quantity=sale_item.quantity,
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=user,
                serial_numbers=serial_strings,
                reference_type='cash_sale',
                reference_id=locked_sale.id,
                note=f"Naqd savdo {locked_sale.sale_number} (chegirma tasdiqlandi)",
            )
        else:
            factor = get_conversion_factor(sale_item.product, sale_item.unit)
            base_qty = sale_item.quantity * factor
            if stock is None or stock.quantity < base_qty:
                avail = stock.quantity if stock else Decimal('0')
                raise ValidationError(
                    {'quantity': f"'{sale_item.product.name}' qoldig‘i yetarli emas (mavjud: {avail})"}
                )

            create_movement(
                warehouse=locked_sale.warehouse,
                product=sale_item.product,
                unit=sale_item.unit,
                quantity=sale_item.quantity,
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=user,
                reference_type='cash_sale',
                reference_id=locked_sale.id,
                note=f"Naqd savdo {locked_sale.sale_number} (chegirma tasdiqlandi)",
            )

    now = timezone.now()
    locked_sale.status = CashSale.Status.COMPLETED
    locked_sale.discount_approved_by = user
    locked_sale.discount_approved_at = now
    locked_sale.completed_at = now
    locked_sale.save(
        update_fields=[
            'status',
            'discount_approved_by',
            'discount_approved_at',
            'completed_at',
        ]
    )

    sale_payments = list(locked_sale.payments.order_by('id'))
    if sale_payments:
        from finance.models import CashTransaction
        from finance.services import record_cash_transaction

        for payment in sale_payments:
            record_cash_transaction(
                branch=locked_sale.branch,
                direction=CashTransaction.Direction.IN,
                method=payment.method,
                amount=payment.amount,
                source_type=CashTransaction.SourceType.CASH_SALE,
                cash_sale=locked_sale,
                reference=payment.reference,
                user=user,
                description=f"Naqd savdo {locked_sale.sale_number}",
            )

    from audit.services import log_audit

    log_audit(
        module='SALES',
        action='DISCOUNT_APPROVED',
        entity_type='CashSale',
        entity_id=locked_sale.id,
        entity_label=locked_sale.sale_number,
        summary=(
            f"Naqd savdo {locked_sale.sale_number} chegirmasi "
            f"({locked_sale.discount_amount}) tasdiqlandi"
        ),
        actor=user,
        branch=locked_sale.branch,
        before_data={
            'status': CashSale.Status.PENDING_DISCOUNT,
            'discount_amount': locked_sale.discount_amount,
            'total_amount': locked_sale.total_amount,
        },
        after_data={
            'status': locked_sale.status,
            'discount_amount': locked_sale.discount_amount,
            'total_amount': locked_sale.total_amount,
            'is_below_cost': locked_sale.is_below_cost,
        },
    )

    return locked_sale


@transaction.atomic
def reject_cash_sale_discount(*, sale: CashSale, user, reason: str) -> CashSale:
    if not user.has_erp_perm('sales.approve_discount'):
        raise PermissionDenied("Chegirmani rad etish uchun ruxsat yo‘q")

    locked_sale = CashSale.objects.select_for_update().get(pk=sale.pk)
    _check_branch_permission(user, locked_sale.branch_id)

    if locked_sale.status != CashSale.Status.PENDING_DISCOUNT:
        raise ValidationError(
            {'status': "Faqat 'Chegirma tasdig‘ini kutmoqda' holatidagi savdoni rad etish mumkin"}
        )

    cleaned_reason = (reason or '').strip()
    if not cleaned_reason:
        raise ValidationError({'reason': "Rad etish sababi majburiy"})

    locked_sale.status = CashSale.Status.REJECTED
    locked_sale.rejection_reason = cleaned_reason[:255]
    locked_sale.discount_approved_by = user
    locked_sale.discount_approved_at = timezone.now()
    locked_sale.save(
        update_fields=[
            'status',
            'rejection_reason',
            'discount_approved_by',
            'discount_approved_at',
        ]
    )

    from audit.services import log_audit

    log_audit(
        module='SALES',
        action='DISCOUNT_REJECTED',
        entity_type='CashSale',
        entity_id=locked_sale.id,
        entity_label=locked_sale.sale_number,
        summary=(
            f"Naqd savdo {locked_sale.sale_number} chegirmasi rad etildi: "
            f"{locked_sale.rejection_reason}"
        ),
        actor=user,
        branch=locked_sale.branch,
        before_data={
            'status': CashSale.Status.PENDING_DISCOUNT,
            'discount_amount': locked_sale.discount_amount,
        },
        after_data={
            'status': locked_sale.status,
            'rejection_reason': locked_sale.rejection_reason,
        },
    )

    return locked_sale


@transaction.atomic
def return_cash_sale(
    *,
    sale: CashSale,
    items_to_return,
    refund_method: str,
    reason: str,
    user,
) -> CashSaleReturn:
    from inventory.models import StockMovement
    from inventory.services import create_movement

    if not user.has_erp_perm('sales.refund'):
        raise PermissionDenied("Tovarni qaytarish (Vozvrat) uchun ruxsat yo‘q")

    locked_sale = (
        CashSale.objects.select_for_update()
        .select_related('warehouse', 'branch')
        .get(pk=sale.pk)
    )
    _check_branch_permission(user, locked_sale.branch_id)

    if locked_sale.status not in (
        CashSale.Status.COMPLETED,
        CashSale.Status.PARTIALLY_RETURNED,
    ):
        raise ValidationError(
            {'status': "Faqat yakunlangan yoki qisman qaytarilgan savdoni qaytarish mumkin"}
        )

    if refund_method not in CashSalePayment.PaymentMethod.values:
        raise ValidationError({'refund_method': "Noto‘g‘ri qaytarish to‘lov usuli"})

    cleaned_reason = (reason or '').strip()
    if not cleaned_reason:
        raise ValidationError({'reason': "Qaytarish sababi majburiy"})

    if not items_to_return or not isinstance(items_to_return, list):
        raise ValidationError(
            {'items': "Qaytariladigan kamida 1 ta mahsulot tanlanishi shart"}
        )

    sale_items_map = {
        item.id: item
        for item in CashSaleItem.objects.select_for_update()
        .select_related('product', 'unit')
        .filter(sale=locked_sale)
    }

    seen_sale_item_ids = set()
    return_plan = []
    return_gross = Decimal('0.00')

    for entry in items_to_return:
        sale_item_id = entry.get('sale_item_id')
        if sale_item_id in seen_sale_item_ids:
            raise ValidationError(
                {'items': f"Savdo qatori (ID: {sale_item_id}) takroran yuborilgan"}
            )
        seen_sale_item_ids.add(sale_item_id)

        sale_item = sale_items_map.get(sale_item_id)
        if sale_item is None:
            raise ValidationError(
                {'items': f"Savdo qatori topilmadi (ID: {sale_item_id})"}
            )

        return_qty = _q3(_to_decimal(entry.get('quantity'), 'quantity'))
        if return_qty <= Decimal('0'):
            raise ValidationError(
                {'items': f"'{sale_item.product.name}': Qaytarish miqdori 0 dan katta bo‘lishi kerak"}
            )

        remaining_qty = sale_item.quantity - sale_item.returned_quantity
        if return_qty > remaining_qty:
            raise ValidationError(
                {
                    'items': (
                        f"'{sale_item.product.name}': Qaytarish miqdori ({return_qty}) "
                        f"qolgan miqdordan ({remaining_qty}) oshib ketdi"
                    )
                }
            )

        serial_ids = entry.get('serial_ids') or []
        if not isinstance(serial_ids, list):
            raise ValidationError(
                {'items': f"'{sale_item.product.name}': serial_ids ro‘yxat bo‘lishi kerak"}
            )

        matched_item_serials = []
        if sale_item.product.is_serialized:
            if return_qty != return_qty.to_integral_value():
                raise ValidationError(
                    {'items': f"'{sale_item.product.name}': Seriyali mahsulot miqdori butun son bo‘lishi kerak"}
                )
            int_return_qty = int(return_qty)
            if not serial_ids:
                raise ValidationError(
                    {'items': f"'{sale_item.product.name}' qaytarish uchun IMEI larni tanlash majburiy"}
                )
            if len(set(serial_ids)) != len(serial_ids):
                raise ValidationError(
                    {'items': f"'{sale_item.product.name}': IMEI ro‘yxatida takroriy qiymatlar bor"}
                )
            if len(serial_ids) != int_return_qty:
                raise ValidationError(
                    {
                        'items': (
                            f"'{sale_item.product.name}': Tanlangan IMEI soni ({len(serial_ids)}) "
                            f"qaytarish miqdoriga ({int_return_qty}) teng bo‘lishi kerak"
                        )
                    }
                )

            item_serials_qs = (
                CashSaleItemSerial.objects.select_for_update()
                .select_related('serial_number')
                .filter(sale_item=sale_item, serial_number_id__in=serial_ids)
            )
            item_serials_map = {s.serial_number_id: s for s in item_serials_qs}
            for sid in serial_ids:
                item_serial = item_serials_map.get(sid)
                if item_serial is None:
                    raise ValidationError(
                        {'items': f"IMEI (ID: {sid}) ushbu savdo qatoriga tegishli emas"}
                    )
                if item_serial.is_returned:
                    raise ValidationError(
                        {
                            'items': (
                                f"IMEI {item_serial.serial_number.serial_number} "
                                "allaqachon qaytarilgan"
                            )
                        }
                    )
                matched_item_serials.append(item_serial)
        else:
            if serial_ids:
                raise ValidationError(
                    {'items': f"'{sale_item.product.name}': Seriyasiz mahsulot uchun serial_ids yuborilmasligi kerak"}
                )

        return_gross += _q2(return_qty * sale_item.unit_price)
        return_plan.append((sale_item, return_qty, matched_item_serials))

    # Yangilangan qoldiq holatini hisoblash (to‘liq qaytarildimi?)
    will_be_fully_returned = True
    returned_by_item_id = {sale_item.id: qty for sale_item, qty, _ in return_plan}
    for sale_item in sale_items_map.values():
        projected_returned = sale_item.returned_quantity + returned_by_item_id.get(
            sale_item.id, Decimal('0.000')
        )
        if projected_returned < sale_item.quantity:
            will_be_fully_returned = False
            break

    # Chegirma ulushini hisobga olib proporsional qaytariladigan summani hisoblash
    already_refunded = locked_sale.returns.aggregate(
        total=Coalesce(Sum('refund_amount'), Decimal('0.00'))
    )['total']
    max_refundable = _q2(locked_sale.total_amount - already_refunded)
    if max_refundable < Decimal('0.00'):
        max_refundable = Decimal('0.00')

    if will_be_fully_returned:
        refund_amount = max_refundable
    elif locked_sale.subtotal_amount > Decimal('0.00'):
        raw_refund = _q2(
            (return_gross * locked_sale.total_amount) / locked_sale.subtotal_amount
        )
        refund_amount = min(raw_refund, max_refundable)
    else:
        refund_amount = Decimal('0.00')

    sale_return = CashSaleReturn.objects.create(
        sale=locked_sale,
        refund_amount=refund_amount,
        refund_method=refund_method,
        reason=cleaned_reason[:255],
        created_by=user,
    )

    for sale_item, return_qty, matched_item_serials in return_plan:
        sale_item.returned_quantity = _q3(sale_item.returned_quantity + return_qty)
        sale_item.save(update_fields=['returned_quantity'])

        serial_strings = None
        if sale_item.product.is_serialized:
            for item_serial in matched_item_serials:
                item_serial.is_returned = True
                item_serial.save(update_fields=['is_returned'])
            serial_strings = [
                item_serial.serial_number.serial_number
                for item_serial in matched_item_serials
            ]

        create_movement(
            warehouse=locked_sale.warehouse,
            product=sale_item.product,
            unit=sale_item.unit,
            quantity=return_qty,
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.RETURN,
            user=user,
            unit_cost=sale_item.unit_cost,
            serial_numbers=serial_strings,
            reference_type='cash_sale_return',
            reference_id=sale_return.id,
            note=f"Vozvrat {locked_sale.sale_number}: {cleaned_reason}"[:255],
        )

    old_status = locked_sale.status
    locked_sale.status = (
        CashSale.Status.RETURNED
        if will_be_fully_returned
        else CashSale.Status.PARTIALLY_RETURNED
    )
    locked_sale.save(update_fields=['status'])

    if refund_amount > Decimal('0.00'):
        from finance.models import CashTransaction
        from finance.services import record_cash_transaction

        record_cash_transaction(
            branch=locked_sale.branch,
            direction=CashTransaction.Direction.OUT,
            method=refund_method,
            amount=refund_amount,
            source_type=CashTransaction.SourceType.CASH_SALE_RETURN,
            cash_sale=locked_sale,
            reference=locked_sale.sale_number,
            user=user,
            description=f"Vozvrat {locked_sale.sale_number}: {cleaned_reason}"[:255],
        )

    from audit.services import log_audit

    log_audit(
        module='SALES',
        action='SALE_RETURNED',
        entity_type='CashSale',
        entity_id=locked_sale.id,
        entity_label=locked_sale.sale_number,
        summary=(
            f"Naqd savdo {locked_sale.sale_number} bo‘yicha vozvrat "
            f"(qaytarilgan summa: {refund_amount})"
        ),
        actor=user,
        branch=locked_sale.branch,
        before_data={'status': old_status},
        after_data={
            'status': locked_sale.status,
            'return_id': sale_return.id,
            'refund_amount': refund_amount,
            'refund_method': refund_method,
            'reason': cleaned_reason[:255],
        },
    )

    return sale_return
