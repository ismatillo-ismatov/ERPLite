from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.db import transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import (
    InventoryCount,
    InventoryCountItem,
    InventoryCountSerial,
    ProductUnit,
    SerialNumber,
    Stock,
    StockMovement,
    Warehouse,
)


def _to_decimal(value, field_name):
    if isinstance(value, (float, bool)):
        raise ValidationError(
            {field_name: "Qiymat Decimal turida bo'lishi kerak (float mumkin emas)"}
        )
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError({field_name: "Noto'g'ri raqamli qiymat"})


def get_conversion_factor(product, unit):
    if unit == product.base_unit:
        return Decimal('1')
    try:
        return ProductUnit.objects.get(product=product, unit=unit).conversion_factor
    except ProductUnit.DoesNotExist:
        raise ValidationError(
            {'unit': "Bu mahsulot uchun bunday o'lchov birligi belgilanmagan"}
        )


def _apply_purchase_markup_price(
    *, product, unit_cost, user, markup_category_id, price_type_id=None
):
    from pricing.models import MarkupCategory, PriceType, ProductPrice
    from pricing.services import calculate_price_with_markup, set_product_price

    mc_pk = getattr(markup_category_id, 'pk', markup_category_id)
    markup_category = MarkupCategory.objects.filter(
        pk=mc_pk,
        is_active=True,
    ).first()
    if markup_category is None:
        raise ValidationError(
            {'markup_category_id': "Faol ustama toifasi topilmadi"}
        )

    if price_type_id is not None:
        pt_pk = getattr(price_type_id, 'pk', price_type_id)
        price_type = PriceType.objects.filter(pk=pt_pk, is_active=True).first()
        if price_type is None:
            raise ValidationError({'price_type_id': "Faol narx turi topilmadi"})
    else:
        price_type = PriceType.objects.filter(
            is_default=True,
            is_active=True,
        ).first()
        if price_type is None:
            price_type = PriceType.objects.filter(is_active=True).order_by('id').first()
        if price_type is None:
            raise ValidationError({'price_type_id': "Faol narx turi mavjud emas"})

    calculated_price = calculate_price_with_markup(unit_cost, markup_category.percentage)
    existing_active = ProductPrice.objects.filter(
        product=product,
        price_type=price_type,
        is_active=True,
    ).first()
    if existing_active is not None and existing_active.price == calculated_price:
        return None

    return set_product_price(
        product=product,
        price_type=price_type,
        price=None,
        markup_category=markup_category,
        cost_override=unit_cost,
        user=user,
        note=(
            f"Kirim orqali avto-narx "
            f"({markup_category.name} +{markup_category.percentage}%)"
        ),
    )


@transaction.atomic
def create_movement(
    *,
    warehouse,
    product,
    unit,
    quantity,
    movement_type,
    reason,
    user,
    unit_cost=Decimal('0.00'),
    serial_numbers=None,
    reference_type='',
    reference_id=None,
    note='',
    serial_out_status=None,
    markup_category_id=None,
    price_type_id=None,
):
    quantity = _to_decimal(quantity, 'quantity')
    if quantity <= Decimal('0'):
        raise ValidationError({'quantity': "Miqdor 0 dan katta bo'lishi kerak"})

    unit_cost = _to_decimal(unit_cost, 'unit_cost')
    if unit_cost < Decimal('0'):
        raise ValidationError({'unit_cost': "Tan narx manfiy bo'lishi mumkin emas"})

    if movement_type not in StockMovement.MovementType.values:
        raise ValidationError({'movement_type': "Noto'g'ri harakat turi"})

    if reason not in StockMovement.Reason.values:
        raise ValidationError({'reason': "Noto'g'ri harakat sababi"})

    if (
        movement_type == StockMovement.MovementType.IN
        and reason == StockMovement.Reason.SALE
    ):
        raise ValidationError(
            {'reason': "Kirim (IN) harakati uchun 'Sotish' (SALE) sababi mumkin emas"}
        )

    if (
        movement_type == StockMovement.MovementType.OUT
        and reason == StockMovement.Reason.PURCHASE
    ):
        raise ValidationError(
            {'reason': "Chiqim (OUT) harakati uchun 'Xarid' (PURCHASE) sababi mumkin emas"}
        )

    stock, _ = Stock.objects.get_or_create(warehouse=warehouse, product=product)
    stock = Stock.objects.select_for_update().get(pk=stock.pk)
    before_stock_qty = stock.quantity
    before_stock_avg_cost = stock.avg_cost
    is_manual_stock_adjustment = (
        reason in (StockMovement.Reason.ADJUSTMENT, 'WRITE_OFF')
        and reference_type != 'inventory_count'
    )

    if not product.is_serialized:
        if serial_numbers:
            raise ValidationError(
                {'serial_numbers': "Seriyasiz mahsulot uchun seriya raqamlari yuborilmasligi kerak"}
            )

        if reference_type and reference_id is not None:
            duplicate_exists = StockMovement.objects.filter(
                warehouse=warehouse,
                product=product,
                movement_type=movement_type,
                reference_type=reference_type,
                reference_id=reference_id,
                serial_number__isnull=True,
            ).exists()
            if duplicate_exists:
                raise ValidationError(
                    {
                        'reference_id': (
                            "Ushbu harakat allaqachon bajarilgan "
                            f"({reference_type}#{reference_id})"
                        )
                    }
                )

        base_quantity = quantity * get_conversion_factor(product, unit)

        if movement_type == StockMovement.MovementType.IN:
            if reason == StockMovement.Reason.PURCHASE and unit_cost > Decimal('0'):
                old_qty = stock.quantity
                old_avg_cost = stock.avg_cost
                total_qty = old_qty + base_quantity
                new_avg_cost = (
                    (old_qty * old_avg_cost) + (base_quantity * unit_cost)
                ) / total_qty
                stock.avg_cost = new_avg_cost.quantize(
                    Decimal('0.01'), rounding=ROUND_HALF_UP
                )
            stock.quantity += base_quantity
            stock.save(update_fields=['quantity', 'avg_cost'])
            movement_unit_cost = unit_cost
        else:
            if stock.quantity < base_quantity:
                raise ValidationError(
                    {'quantity': f"Qoldiq yetarli emas (asosiy birlikda: {stock.quantity})"}
                )
            movement_unit_cost = stock.avg_cost
            stock.quantity -= base_quantity
            stock.save(update_fields=['quantity'])

        movement = StockMovement.objects.create(
            warehouse=warehouse,
            product=product,
            unit=unit,
            quantity=quantity,
            base_quantity=base_quantity,
            unit_cost=movement_unit_cost,
            movement_type=movement_type,
            reason=reason,
            reference_type=reference_type,
            reference_id=reference_id,
            created_by=user,
            note=note,
        )

        if (
            movement_type == StockMovement.MovementType.IN
            and reason == StockMovement.Reason.PURCHASE
            and unit_cost > Decimal('0')
            and markup_category_id is not None
        ):
            _apply_purchase_markup_price(
                product=product,
                unit_cost=unit_cost,
                user=user,
                markup_category_id=markup_category_id,
                price_type_id=price_type_id,
            )

        if is_manual_stock_adjustment:
            from audit.services import log_audit

            direction_label = "Kirim (tuzatish)" if movement_type == StockMovement.MovementType.IN else "Chiqim (tuzatish)"
            log_audit(
                module='INVENTORY',
                action='STOCK_ADJUSTED',
                entity_type='StockMovement',
                entity_id=movement.id,
                entity_label=f'{product.name} ({warehouse.name})',
                summary=f"Ombor qoldig‘i tuzatildi ({direction_label}): {product.name}, miqdor: {quantity} {unit.short_name}",
                actor=user,
                branch=warehouse.branch,
                before_data={
                    'quantity': before_stock_qty,
                    'avg_cost': before_stock_avg_cost,
                },
                after_data={
                    'quantity': stock.quantity,
                    'avg_cost': stock.avg_cost,
                    'movement_type': movement_type,
                    'reason': reason,
                    'delta_quantity': base_quantity,
                    'unit': unit.short_name,
                    'note': note,
                },
            )

        return movement

    # Serialized (IMEI / Serial Number) products
    if unit != product.base_unit:
        raise ValidationError(
            {'unit': "Seriyali mahsulot faqat asosiy o'lchov birligida yuritiladi"}
        )

    if quantity != quantity.to_integral_value():
        raise ValidationError(
            {'quantity': "Seriyali mahsulot uchun miqdor butun son bo'lishi kerak"}
        )
    int_quantity = int(quantity)

    if not serial_numbers:
        raise ValidationError(
            {'serial_numbers': "Seriyali mahsulot uchun seriya raqamlari ro'yxati majburiy"}
        )

    cleaned_serials = [str(sn).strip() for sn in serial_numbers]
    if any(not sn for sn in cleaned_serials):
        raise ValidationError(
            {'serial_numbers': "Bo'sh seriya raqami bo'lishi mumkin emas"}
        )
    if len(set(cleaned_serials)) != len(cleaned_serials):
        raise ValidationError(
            {'serial_numbers': "Seriya raqamlari ichida takroriy qiymatlar bor"}
        )
    if len(cleaned_serials) != int_quantity:
        raise ValidationError(
            {
                'serial_numbers': (
                    f"Seriya raqamlari soni ({len(cleaned_serials)}) "
                    f"miqdorga ({int_quantity}) teng bo'lishi kerak"
                )
            }
        )

    movements = []
    serial_count = Decimal(len(cleaned_serials))

    if reference_type and reference_id is not None:
        duplicate_serial = StockMovement.objects.filter(
            warehouse=warehouse,
            product=product,
            movement_type=movement_type,
            reference_type=reference_type,
            reference_id=reference_id,
            serial_number__serial_number__in=cleaned_serials,
        ).exists()
        if duplicate_serial:
            raise ValidationError(
                {
                    'reference_id': (
                        "Ushbu seriyali harakat allaqachon bajarilgan "
                        f"({reference_type}#{reference_id})"
                    )
                }
            )

    if movement_type == StockMovement.MovementType.IN:
        existing_qs = SerialNumber.objects.select_for_update().filter(
            serial_number__in=cleaned_serials
        )
        existing_map = {obj.serial_number: obj for obj in existing_qs}

        for sn in cleaned_serials:
            if sn in existing_map:
                serial_obj = existing_map[sn]
                if serial_obj.product_id != product.id:
                    raise ValidationError(
                        {'serial_numbers': f"Seriya raqami boshqa mahsulotga tegishli: {sn}"}
                    )
                if (
                    (
                        reason == StockMovement.Reason.RETURN
                        and serial_obj.status == SerialNumber.Status.SOLD
                    )
                    or (
                        reason == StockMovement.Reason.ADJUSTMENT
                        and serial_obj.status == SerialNumber.Status.LOST
                    )
                ):
                    serial_obj.status = SerialNumber.Status.IN_STOCK
                    serial_obj.warehouse = warehouse
                    serial_obj.save(update_fields=['status', 'warehouse', 'updated_at'])
                    movement_unit_cost = (
                        unit_cost if unit_cost > Decimal('0') else serial_obj.cost_price
                    )
                else:
                    raise ValidationError(
                        {
                            'serial_numbers': (
                                f"Seriya raqami allaqachon mavjud: {sn} "
                                f"(holati: {serial_obj.status})"
                            )
                        }
                    )
            else:
                serial_obj = SerialNumber.objects.create(
                    product=product,
                    serial_number=sn,
                    warehouse=warehouse,
                    status=SerialNumber.Status.IN_STOCK,
                    cost_price=unit_cost,
                )
                movement_unit_cost = unit_cost

            movements.append(
                StockMovement.objects.create(
                    warehouse=warehouse,
                    product=product,
                    unit=unit,
                    quantity=Decimal('1'),
                    base_quantity=Decimal('1'),
                    unit_cost=movement_unit_cost,
                    movement_type=movement_type,
                    reason=reason,
                    serial_number=serial_obj,
                    reference_type=reference_type,
                    reference_id=reference_id,
                    created_by=user,
                    note=note,
                )
            )

        stock.quantity += serial_count
        stock.save(update_fields=['quantity'])

        if (
            reason == StockMovement.Reason.PURCHASE
            and unit_cost > Decimal('0')
            and markup_category_id is not None
        ):
            _apply_purchase_markup_price(
                product=product,
                unit_cost=unit_cost,
                user=user,
                markup_category_id=markup_category_id,
                price_type_id=price_type_id,
            )

        if is_manual_stock_adjustment:
            from audit.services import log_audit

            log_audit(
                module='INVENTORY',
                action='STOCK_ADJUSTED',
                entity_type='StockMovement',
                entity_id=movements[0].id if movements else '',
                entity_label=f'{product.name} ({warehouse.name})',
                summary=f"Seriyali qoldiq kirim (tuzatish): {product.name}, {len(cleaned_serials)} dona",
                actor=user,
                branch=warehouse.branch,
                before_data={'quantity': before_stock_qty},
                after_data={
                    'quantity': stock.quantity,
                    'movement_type': movement_type,
                    'reason': reason,
                    'delta_quantity': serial_count,
                    'serial_numbers': cleaned_serials,
                    'note': note,
                },
            )

        return movements

    # OUT for serialized products
    if stock.quantity < serial_count:
        raise ValidationError(
            {'quantity': f"Qoldiq yetarli emas (asosiy birlikda: {stock.quantity})"}
        )

    serial_qs = SerialNumber.objects.select_for_update().filter(
        product=product,
        serial_number__in=cleaned_serials,
    )
    serial_map = {obj.serial_number: obj for obj in serial_qs}

    for sn in cleaned_serials:
        if sn not in serial_map:
            raise ValidationError(
                {'serial_numbers': f"Seriya raqami topilmadi: {sn}"}
            )
        serial_obj = serial_map[sn]
        if serial_obj.warehouse_id != warehouse.id:
            raise ValidationError(
                {'serial_numbers': f"Seriya raqami ushbu omborda emas: {sn}"}
            )
        if serial_obj.status != SerialNumber.Status.IN_STOCK:
            raise ValidationError(
                {
                    'serial_numbers': (
                        f"Seriya raqami omborda mavjud holatda emas: {sn} "
                        f"(holati: {serial_obj.status})"
                    )
                }
            )

    if serial_out_status is not None:
        if serial_out_status not in (
            SerialNumber.Status.LOST,
            SerialNumber.Status.DEFECT,
            SerialNumber.Status.SOLD,
        ):
            raise ValidationError(
                {'serial_out_status': "Noto'g'ri seriya chiqim holati"}
            )
        new_status = serial_out_status
    elif reason == StockMovement.Reason.ADJUSTMENT:
        if warehouse.warehouse_type == Warehouse.WarehouseType.DEFECT:
            new_status = SerialNumber.Status.DEFECT
        else:
            new_status = SerialNumber.Status.LOST
    elif (
        warehouse.warehouse_type == Warehouse.WarehouseType.DEFECT
        and reason != StockMovement.Reason.SALE
    ):
        new_status = SerialNumber.Status.DEFECT
    else:
        new_status = SerialNumber.Status.SOLD

    for sn in cleaned_serials:
        serial_obj = serial_map[sn]
        serial_obj.status = new_status
        serial_obj.warehouse = None
        serial_obj.save(update_fields=['status', 'warehouse', 'updated_at'])

        movements.append(
            StockMovement.objects.create(
                warehouse=warehouse,
                product=product,
                unit=unit,
                quantity=Decimal('1'),
                base_quantity=Decimal('1'),
                unit_cost=serial_obj.cost_price,
                movement_type=movement_type,
                reason=reason,
                serial_number=serial_obj,
                reference_type=reference_type,
                reference_id=reference_id,
                created_by=user,
                note=note,
            )
        )

    stock.quantity -= serial_count
    stock.save(update_fields=['quantity'])

    if is_manual_stock_adjustment:
        from audit.services import log_audit

        log_audit(
            module='INVENTORY',
            action='STOCK_ADJUSTED',
            entity_type='StockMovement',
            entity_id=movements[0].id if movements else '',
            entity_label=f'{product.name} ({warehouse.name})',
            summary=f"Seriyali qoldiq chiqim (tuzatish): {product.name}, {len(cleaned_serials)} dona",
            actor=user,
            branch=warehouse.branch,
            before_data={'quantity': before_stock_qty},
            after_data={
                'quantity': stock.quantity,
                'movement_type': movement_type,
                'reason': reason,
                'delta_quantity': serial_count,
                'serial_numbers': cleaned_serials,
                'serial_out_status': new_status,
                'note': note,
            },
        )

    return movements


@transaction.atomic
def start_inventory_count(*, inventory_count, user):
    inventory_count = InventoryCount.objects.select_for_update().get(
        pk=inventory_count.pk
    )
    Warehouse.objects.select_for_update().get(pk=inventory_count.warehouse_id)

    if inventory_count.status != InventoryCount.Status.DRAFT:
        raise ValidationError(
            {'status': "Faqat qoralama (DRAFT) holatidagi sanoqni boshlash mumkin"}
        )

    if InventoryCount.objects.filter(
        warehouse=inventory_count.warehouse,
        status=InventoryCount.Status.IN_PROGRESS,
    ).exists():
        raise ValidationError(
            {'warehouse': "Bu omborda allaqachon jarayondagi sanoq mavjud"}
        )

    inventory_count.status = InventoryCount.Status.IN_PROGRESS
    inventory_count.started_at = timezone.now()
    inventory_count.save(update_fields=['status', 'started_at'])

    stocks_qs = Stock.objects.select_related('product').filter(
        warehouse=inventory_count.warehouse
    )
    if inventory_count.category_id is not None:
        stocks_qs = stocks_qs.filter(product__category_id=inventory_count.category_id)

    items = [
        InventoryCountItem(
            inventory_count=inventory_count,
            product=stock.product,
            system_quantity=stock.quantity,
        )
        for stock in stocks_qs
    ]
    if items:
        InventoryCountItem.objects.bulk_create(items)

    return inventory_count


@transaction.atomic
def record_count_item(*, count_item, actual_quantity=None, serial_numbers=None):
    count_item = (
        InventoryCountItem.objects.select_for_update()
        .select_related('inventory_count', 'product')
        .get(pk=count_item.pk)
    )
    inventory_count = InventoryCount.objects.select_for_update().get(
        pk=count_item.inventory_count_id
    )

    if inventory_count.status != InventoryCount.Status.IN_PROGRESS:
        raise ValidationError(
            {'status': "Faqat jarayondagi (IN_PROGRESS) sanoqqa ma'lumot kiritish mumkin"}
        )

    now = timezone.now()

    if not count_item.product.is_serialized:
        if serial_numbers:
            raise ValidationError(
                {
                    'serial_numbers': (
                        "Seriyasiz mahsulot uchun seriya raqamlari yuborilmasligi kerak"
                    )
                }
            )
        if actual_quantity is None:
            raise ValidationError(
                {'actual_quantity': "Haqiqiy miqdor (actual_quantity) majburiy"}
            )
        qty = _to_decimal(actual_quantity, 'actual_quantity')
        if qty < Decimal('0'):
            raise ValidationError(
                {'actual_quantity': "Haqiqiy miqdor manfiy bo'lishi mumkin emas"}
            )
        count_item.actual_quantity = qty
        count_item.counted_at = now
        count_item.save(update_fields=['actual_quantity', 'counted_at'])
        return count_item

    if serial_numbers is None:
        raise ValidationError(
            {'serial_numbers': "Seriyali mahsulot uchun serial_numbers ro'yxati majburiy"}
        )
    if isinstance(serial_numbers, (str, bytes)):
        raise ValidationError(
            {'serial_numbers': "serial_numbers ro'yxat ko'rinishida bo'lishi kerak"}
        )

    cleaned_serials = [str(sn).strip() for sn in serial_numbers]
    if any(not sn for sn in cleaned_serials):
        raise ValidationError(
            {'serial_numbers': "Bo'sh seriya raqami bo'lishi mumkin emas"}
        )
    unique_serials = list(dict.fromkeys(cleaned_serials))
    unique_set = set(unique_serials)

    existing_map = {
        obj.serial_number: obj for obj in count_item.scanned_serials.all()
    }

    to_delete_ids = [
        obj.id for sn, obj in existing_map.items() if sn not in unique_set
    ]
    if to_delete_ids:
        InventoryCountSerial.objects.filter(id__in=to_delete_ids).delete()

    to_update_ids = [
        obj.id for sn, obj in existing_map.items() if sn in unique_set
    ]
    if to_update_ids:
        InventoryCountSerial.objects.filter(id__in=to_update_ids).update(
            scanned_at=now,
            match_status=InventoryCountSerial.MatchStatus.PENDING,
        )

    to_create = [
        InventoryCountSerial(
            count_item=count_item,
            serial_number=sn,
            match_status=InventoryCountSerial.MatchStatus.PENDING,
        )
        for sn in unique_serials
        if sn not in existing_map
    ]
    if to_create:
        created = InventoryCountSerial.objects.bulk_create(to_create)
        InventoryCountSerial.objects.filter(
            id__in=[obj.id for obj in created]
        ).update(scanned_at=now)

    count_item.actual_quantity = Decimal(len(unique_serials))
    count_item.counted_at = now
    count_item.save(update_fields=['actual_quantity', 'counted_at'])
    return count_item


@transaction.atomic
def complete_inventory_count(*, inventory_count, user):
    inventory_count = InventoryCount.objects.select_for_update().get(
        pk=inventory_count.pk
    )
    if inventory_count.status != InventoryCount.Status.IN_PROGRESS:
        raise ValidationError(
            {'status': "Faqat jarayondagi (IN_PROGRESS) sanoqni yakunlash mumkin"}
        )

    items = list(
        inventory_count.items.select_related('product', 'product__base_unit').order_by(
            'id'
        )
    )
    if any(item.actual_quantity is None for item in items):
        raise ValidationError({'items': 'Barcha mahsulotlar sanalmagan'})

    for item in items:
        totals = StockMovement.objects.filter(
            warehouse=inventory_count.warehouse,
            product=item.product,
            created_at__gte=inventory_count.started_at,
            created_at__lte=item.counted_at,
        ).aggregate(
            in_total=Coalesce(
                Sum('base_quantity', filter=Q(movement_type=StockMovement.MovementType.IN)),
                Decimal('0'),
            ),
            out_total=Coalesce(
                Sum(
                    'base_quantity',
                    filter=Q(movement_type=StockMovement.MovementType.OUT),
                ),
                Decimal('0'),
            ),
        )
        delta = totals['in_total'] - totals['out_total']
        expected = item.system_quantity + delta

        if not item.product.is_serialized:
            diff = item.actual_quantity - expected
            item.delta_quantity = delta
            item.expected_quantity = expected
            item.difference = diff
            item.save(
                update_fields=['delta_quantity', 'expected_quantity', 'difference']
            )

            stock = Stock.objects.filter(
                warehouse=inventory_count.warehouse,
                product=item.product,
            ).first()
            unit_cost = stock.avg_cost if stock else Decimal('0.00')

            if diff > Decimal('0'):
                create_movement(
                    warehouse=inventory_count.warehouse,
                    product=item.product,
                    unit=item.product.base_unit,
                    quantity=diff,
                    movement_type=StockMovement.MovementType.IN,
                    reason=StockMovement.Reason.ADJUSTMENT,
                    unit_cost=unit_cost,
                    user=user,
                    reference_type='inventory_count',
                    reference_id=inventory_count.id,
                    note=f'Sanoq #{inventory_count.id} ortiqcha tuzatish',
                )
            elif diff < Decimal('0'):
                create_movement(
                    warehouse=inventory_count.warehouse,
                    product=item.product,
                    unit=item.product.base_unit,
                    quantity=abs(diff),
                    movement_type=StockMovement.MovementType.OUT,
                    reason=StockMovement.Reason.ADJUSTMENT,
                    user=user,
                    reference_type='inventory_count',
                    reference_id=inventory_count.id,
                    note=f'Sanoq #{inventory_count.id} kamomad tuzatish',
                )
            continue

        # Serialized (IMEI) product
        in_stock_serials = list(
            SerialNumber.objects.select_for_update().filter(
                warehouse=inventory_count.warehouse,
                product=item.product,
                status=SerialNumber.Status.IN_STOCK,
            )
        )
        in_stock_map = {sn.serial_number: sn for sn in in_stock_serials}

        scanned_records = list(item.scanned_serials.all())
        scanned_map = {rec.serial_number: rec for rec in scanned_records}
        scanned_set = set(scanned_map.keys())

        for sn_str, rec in scanned_map.items():
            if sn_str in in_stock_map:
                rec.match_status = InventoryCountSerial.MatchStatus.MATCHED
                rec.save(update_fields=['match_status'])

        # Missing serials: currently IN_STOCK, not scanned, and did not arrive IN after counted_at
        missing_candidates = [
            sn for sn_str, sn in in_stock_map.items() if sn_str not in scanned_set
        ]
        arrived_after_count_ids = set()
        if missing_candidates:
            arrived_after_count_ids = set(
                StockMovement.objects.filter(
                    warehouse=inventory_count.warehouse,
                    product=item.product,
                    movement_type=StockMovement.MovementType.IN,
                    serial_number_id__in=[sn.id for sn in missing_candidates],
                    created_at__gt=item.counted_at,
                ).values_list('serial_number_id', flat=True)
            )

        missing_serials = [
            sn.serial_number
            for sn in missing_candidates
            if sn.id not in arrived_after_count_ids
        ]

        if missing_serials:
            InventoryCountSerial.objects.bulk_create(
                [
                    InventoryCountSerial(
                        count_item=item,
                        serial_number=sn_str,
                        match_status=InventoryCountSerial.MatchStatus.MISSING,
                    )
                    for sn_str in missing_serials
                ]
            )
            create_movement(
                warehouse=inventory_count.warehouse,
                product=item.product,
                unit=item.product.base_unit,
                quantity=Decimal(len(missing_serials)),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.ADJUSTMENT,
                user=user,
                serial_numbers=missing_serials,
                reference_type='inventory_count',
                reference_id=inventory_count.id,
                note=f"Sanoq #{inventory_count.id} yo'qolgan seriyalar",
                serial_out_status=SerialNumber.Status.LOST,
            )

        # Surplus serials: scanned, but not currently IN_STOCK in this warehouse
        surplus_candidates = [
            rec for sn_str, rec in scanned_map.items() if sn_str not in in_stock_map
        ]
        surplus_serials = []
        if surplus_candidates:
            existing_serials = {
                sn.serial_number: sn
                for sn in SerialNumber.objects.select_for_update().filter(
                    serial_number__in=[rec.serial_number for rec in surplus_candidates]
                )
            }
            for rec in surplus_candidates:
                sn_str = rec.serial_number
                existing_sn = existing_serials.get(sn_str)

                if (
                    existing_sn is not None
                    and existing_sn.product_id != item.product_id
                ):
                    raise ValidationError(
                        {
                            'serial_numbers': (
                                f'Seriya raqami boshqa mahsulotga tegishli: {sn_str}'
                            )
                        }
                    )

                if existing_sn is not None and StockMovement.objects.filter(
                    warehouse=inventory_count.warehouse,
                    product=item.product,
                    movement_type=StockMovement.MovementType.OUT,
                    serial_number=existing_sn,
                    created_at__gt=rec.scanned_at,
                ).exists():
                    rec.match_status = InventoryCountSerial.MatchStatus.SOLD_AFTER_SCAN
                    rec.save(update_fields=['match_status'])
                    continue

                if (
                    existing_sn is not None
                    and existing_sn.status == SerialNumber.Status.IN_STOCK
                    and existing_sn.warehouse_id != inventory_count.warehouse_id
                ):
                    raise ValidationError(
                        {
                            'serial_numbers': (
                                "Bu IMEI boshqa omborda ro'yxatda turibdi, "
                                f"avval o'tkazma (Transfer) qiling: {sn_str}"
                            )
                        }
                    )

                rec.match_status = InventoryCountSerial.MatchStatus.SURPLUS
                rec.save(update_fields=['match_status'])
                surplus_serials.append(sn_str)

        if surplus_serials:
            stock = Stock.objects.filter(
                warehouse=inventory_count.warehouse,
                product=item.product,
            ).first()
            unit_cost = stock.avg_cost if stock else Decimal('0.00')
            create_movement(
                warehouse=inventory_count.warehouse,
                product=item.product,
                unit=item.product.base_unit,
                quantity=Decimal(len(surplus_serials)),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.ADJUSTMENT,
                unit_cost=unit_cost,
                user=user,
                serial_numbers=surplus_serials,
                reference_type='inventory_count',
                reference_id=inventory_count.id,
                note=f'Sanoq #{inventory_count.id} ortiqcha seriyalar',
            )

        item.delta_quantity = delta
        item.expected_quantity = expected
        item.difference = Decimal(len(surplus_serials) - len(missing_serials))
        item.save(update_fields=['delta_quantity', 'expected_quantity', 'difference'])

    inventory_count.status = InventoryCount.Status.COMPLETED
    inventory_count.completed_at = timezone.now()
    inventory_count.completed_by = user
    inventory_count.save(update_fields=['status', 'completed_at', 'completed_by'])

    from audit.services import log_audit

    adjusted_items_count = sum(
        1 for it in items if it.difference is not None and it.difference != Decimal('0')
    )
    log_audit(
        module='INVENTORY',
        action='INVENTORY_COUNT_APPLIED',
        entity_type='InventoryCount',
        entity_id=inventory_count.id,
        entity_label=f'Sanoq #{inventory_count.id} ({inventory_count.warehouse.name})',
        summary=(
            f"Ombor sanog‘i #{inventory_count.id} ({inventory_count.warehouse.name}) "
            f"tasdiqlandi ({len(items)} ta mahsulot, {adjusted_items_count} ta farq)"
        ),
        actor=user,
        branch=inventory_count.warehouse.branch,
        before_data={'status': InventoryCount.Status.IN_PROGRESS},
        after_data={
            'status': inventory_count.status,
            'warehouse': inventory_count.warehouse.name,
            'items_count': len(items),
            'adjusted_items_count': adjusted_items_count,
            'note': inventory_count.note,
        },
    )

    return inventory_count


@transaction.atomic
def cancel_inventory_count(*, inventory_count, user):
    inventory_count = InventoryCount.objects.select_for_update().get(
        pk=inventory_count.pk
    )
    if inventory_count.status not in (
        InventoryCount.Status.DRAFT,
        InventoryCount.Status.IN_PROGRESS,
    ):
        raise ValidationError(
            {'status': "Faqat qoralama yoki jarayondagi sanoqni bekor qilish mumkin"}
        )

    inventory_count.status = InventoryCount.Status.CANCELLED
    inventory_count.save(update_fields=['status'])
    return inventory_count
