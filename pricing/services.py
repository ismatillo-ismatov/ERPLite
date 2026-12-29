from decimal import Decimal, InvalidOperation, ROUND_CEILING

from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from inventory.models import Product, SerialNumber, Stock, StockMovement
from pricing.models import MarkupCategory, PriceType, ProductPrice


def _to_decimal(value, field_name: str) -> Decimal:
    if isinstance(value, (float, bool)):
        raise ValidationError(
            {field_name: "Qiymat uchun float ishlatilmasin, Decimal kiriting"}
        )
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError({field_name: "Noto‘g‘ri raqamli qiymat"})


def calculate_price_with_markup(cost_price: Decimal, percentage: Decimal) -> Decimal:
    """
    Tan narx va ustama foizi bo‘yicha sotish narxini hisoblaydi va
    har doim 1 000 so‘mgacha yuqoriga (ROUND_CEILING) yaxlitlaydi.
    """
    cost_price = _to_decimal(cost_price, 'cost_price')
    percentage = _to_decimal(percentage, 'percentage')

    if cost_price <= Decimal('0'):
        raise ValidationError({'cost_price': "Tan narx 0 dan katta bo‘lishi kerak"})
    if percentage < Decimal('0'):
        raise ValidationError({'percentage': "Ustama foizi manfiy bo‘lishi mumkin emas"})

    raw_price = cost_price * (Decimal('1') + percentage / Decimal('100'))
    rounded = (
        (raw_price / Decimal('1000')).quantize(Decimal('1'), rounding=ROUND_CEILING)
        * Decimal('1000')
    )
    return rounded.quantize(Decimal('0.01'))


def get_reference_cost(product) -> Decimal:
    """
    Mahsulotning barcha filiallar bo‘yicha tayanch tan narxini hisoblaydi.
    Zararga sotishni oldini olish uchun eng yuqori joriy tan narx olinadi.
    """
    if product.is_serialized:
        max_serial_cost = (
            SerialNumber.objects.filter(
                product=product,
                status=SerialNumber.Status.IN_STOCK,
            ).aggregate(max_cost=Max('cost_price'))['max_cost']
        )
        if max_serial_cost is not None:
            return Decimal(max_serial_cost)

        last_purchase_cost = (
            StockMovement.objects.filter(
                product=product,
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                unit_cost__gt=Decimal('0'),
            )
            .order_by('-created_at', '-id')
            .values_list('unit_cost', flat=True)
            .first()
        )
        if last_purchase_cost is not None:
            return Decimal(last_purchase_cost)
        return Decimal('0.00')

    max_active_avg_cost = (
        Stock.objects.filter(
            product=product,
            quantity__gt=Decimal('0'),
        ).aggregate(max_cost=Max('avg_cost'))['max_cost']
    )
    if max_active_avg_cost is not None:
        return Decimal(max_active_avg_cost)

    max_any_avg_cost = (
        Stock.objects.filter(product=product).aggregate(max_cost=Max('avg_cost'))[
            'max_cost'
        ]
    )
    if max_any_avg_cost is not None:
        return Decimal(max_any_avg_cost)

    return Decimal('0.00')


def get_reference_costs_map(products) -> dict[int, Decimal]:
    """
    Bir nechta mahsulot uchun tayanch tan narxlarini minimal SQL so‘rovlar bilan hisoblaydi.
    `get_reference_cost` bilan aynan bir xil mantiqqa ega.
    """
    serialized_ids = [p.id for p in products if p.is_serialized]
    non_serialized_ids = [p.id for p in products if not p.is_serialized]
    costs: dict[int, Decimal] = {}

    if serialized_ids:
        serial_max_map = {
            row['product_id']: Decimal(row['max_cost'])
            for row in SerialNumber.objects.filter(
                product_id__in=serialized_ids,
                status=SerialNumber.Status.IN_STOCK,
            )
            .values('product_id')
            .annotate(max_cost=Max('cost_price'))
            if row['max_cost'] is not None
        }
        costs.update(serial_max_map)

        missing_serialized_ids = [
            pid for pid in serialized_ids if pid not in serial_max_map
        ]
        if missing_serialized_ids:
            last_purchase_qs = (
                StockMovement.objects.filter(
                    product_id__in=missing_serialized_ids,
                    movement_type=StockMovement.MovementType.IN,
                    reason=StockMovement.Reason.PURCHASE,
                    unit_cost__gt=Decimal('0'),
                )
                .order_by('product_id', '-created_at', '-id')
                .distinct('product_id')
                .values('product_id', 'unit_cost')
            )
            for row in last_purchase_qs:
                costs[row['product_id']] = Decimal(row['unit_cost'])

    if non_serialized_ids:
        active_stock_map = {
            row['product_id']: Decimal(row['max_cost'])
            for row in Stock.objects.filter(
                product_id__in=non_serialized_ids,
                quantity__gt=Decimal('0'),
            )
            .values('product_id')
            .annotate(max_cost=Max('avg_cost'))
            if row['max_cost'] is not None
        }
        costs.update(active_stock_map)

        missing_non_serialized_ids = [
            pid for pid in non_serialized_ids if pid not in active_stock_map
        ]
        if missing_non_serialized_ids:
            any_stock_map = {
                row['product_id']: Decimal(row['max_cost'])
                for row in Stock.objects.filter(
                    product_id__in=missing_non_serialized_ids,
                )
                .values('product_id')
                .annotate(max_cost=Max('avg_cost'))
                if row['max_cost'] is not None
            }
            costs.update(any_stock_map)

    for product in products:
        costs.setdefault(product.id, Decimal('0.00'))

    return costs


@transaction.atomic
def set_product_price(
    *,
    product,
    price_type: PriceType,
    price=None,
    user,
    allow_below_cost: bool = False,
    note: str = '',
    markup_category: MarkupCategory | None = None,
    cost_override: Decimal | None = None,
) -> ProductPrice:
    """
    Mahsulot uchun yangi sotish narxini SCD Type 2 tarzida belgilaydi.
    Barcha narx o‘zgarishlari faqat shu funksiya orqali bajariladi.
    """
    if cost_override is not None:
        cost_override = _to_decimal(cost_override, 'cost_override')

    if markup_category is not None and not markup_category.is_active:
        raise ValidationError(
            {'markup_category': "Faol bo‘lmagan ustama toifasidan foydalanib bo‘lmaydi"}
        )

    if markup_category is not None and price is None:
        base_cost = (
            cost_override
            if (cost_override is not None and cost_override > Decimal('0'))
            else get_reference_cost(product)
        )
        if base_cost <= Decimal('0'):
            raise ValidationError(
                {
                    'markup_category': (
                        "Ustama foizi bilan hisoblash uchun mahsulotning tan narxi "
                        "0 dan katta bo‘lishi kerak"
                    )
                }
            )
        price = calculate_price_with_markup(base_cost, markup_category.percentage)
    elif price is None:
        raise ValidationError(
            {'price': "Sotish narxi yoki ustama toifasi kiritilishi shart"}
        )
    else:
        if isinstance(price, (float, bool)):
            raise ValidationError(
                {'price': "Narx uchun float ishlatilmasin, Decimal kiriting"}
            )
        if not isinstance(price, Decimal):
            try:
                price = Decimal(str(price))
            except (InvalidOperation, TypeError, ValueError):
                raise ValidationError({'price': "Noto‘g‘ri narx qiymati"})

    if price <= Decimal('0'):
        raise ValidationError({'price': "Sotish narxi 0 dan katta bo‘lishi kerak"})

    if not price_type.is_active:
        raise ValidationError(
            {'price_type': "Faol bo‘lmagan narx turiga narx belgilab bo‘lmaydi"}
        )

    Product.objects.select_for_update().filter(pk=product.pk).exists()
    existing = (
        ProductPrice.objects.select_for_update()
        .filter(product=product, price_type=price_type, is_active=True)
        .first()
    )

    if existing is not None and existing.price == price:
        raise ValidationError({'price': "Yangi narx amaldagi narx bilan bir xil"})

    reference_cost = (
        cost_override
        if (cost_override is not None and cost_override > Decimal('0'))
        else get_reference_cost(product)
    )
    is_below_cost = reference_cost > Decimal('0') and price < reference_cost

    if is_below_cost:
        if not user.has_erp_perm('pricing.allow_below_cost'):
            raise PermissionDenied(
                "Tan narxidan past narx belgilash uchun Admin ruxsati kerak"
            )
        if not allow_below_cost:
            raise ValidationError(
                {
                    'code': 'BELOW_COST_CONFIRMATION_REQUIRED',
                    'reference_cost': str(reference_cost),
                    'detail': (
                        f"Kiritilgan narx tan narxdan ({reference_cost}) past. "
                        "Davom etishni tasdiqlaysizmi?"
                    ),
                }
            )

    now = timezone.now()
    before_data = None
    if existing is not None:
        before_data = {
            'price': existing.price,
            'cost_snapshot': existing.cost_snapshot,
            'markup_category': (
                existing.markup_category.name if existing.markup_category_id else None
            ),
            'markup_percentage': existing.markup_percentage_snapshot,
            'is_below_cost': existing.is_below_cost,
        }
        existing.is_active = False
        existing.valid_to = now
        existing.save(update_fields=['is_active', 'valid_to'])

    new_price = ProductPrice.objects.create(
        product=product,
        price_type=price_type,
        price=price,
        cost_snapshot=reference_cost,
        markup_category=markup_category,
        markup_percentage_snapshot=(
            markup_category.percentage if markup_category is not None else None
        ),
        is_below_cost=is_below_cost,
        is_active=True,
        valid_from=now,
        valid_to=None,
        created_by=user,
        note=(note or '').strip(),
    )

    from audit.services import log_audit

    old_price_text = f"{existing.price} -> " if existing is not None else ""
    log_audit(
        module='PRICING',
        action='PRICE_SET',
        entity_type='ProductPrice',
        entity_id=new_price.id,
        entity_label=f'{product.name} ({price_type.name})',
        summary=f"{product.name} ({price_type.name}) narxi belgilandi: {old_price_text}{new_price.price}",
        actor=user,
        before_data=before_data,
        after_data={
            'price': new_price.price,
            'cost_snapshot': new_price.cost_snapshot,
            'markup_category': markup_category.name if markup_category is not None else None,
            'markup_percentage': new_price.markup_percentage_snapshot,
            'is_below_cost': new_price.is_below_cost,
            'note': new_price.note,
        },
    )

    return new_price


@transaction.atomic
def update_markup_category_and_recalculate(
    *,
    markup_category: MarkupCategory,
    percentage,
    user,
    name=None,
    description=None,
    is_active=None,
) -> int:
    """
    Ustama toifasini yangilaydi va foiz o‘zgargan bo‘lsa, shu toifaga biriktirilgan
    barcha faol mahsulot narxlarini SCD Type 2 tarzida avtomatik qayta hisoblaydi.
    """
    locked_category = MarkupCategory.objects.select_for_update().get(
        pk=markup_category.pk
    )

    percentage = _to_decimal(percentage, 'percentage')
    if percentage < Decimal('0'):
        raise ValidationError(
            {'percentage': "Ustama foizi manfiy bo‘lishi mumkin emas"}
        )

    old_percentage = locked_category.percentage
    before_data = {
        'name': locked_category.name,
        'percentage': old_percentage,
        'description': locked_category.description,
        'is_active': locked_category.is_active,
    }

    if name is not None:
        cleaned_name = str(name).strip()
        if not cleaned_name:
            raise ValidationError(
                {'name': "Ustama toifasi nomi bo‘sh bo‘lishi mumkin emas"}
            )
        if (
            MarkupCategory.objects.filter(name__iexact=cleaned_name)
            .exclude(pk=locked_category.pk)
            .exists()
        ):
            raise ValidationError(
                {'name': "Bunday nomli ustama toifasi allaqachon mavjud"}
            )
        locked_category.name = cleaned_name

    if description is not None:
        locked_category.description = str(description).strip()

    if is_active is not None:
        locked_category.is_active = bool(is_active)

    locked_category.percentage = percentage
    locked_category.save()

    recalculated_count = 0
    if old_percentage != percentage:
        active_prices = list(
            ProductPrice.objects.select_for_update(of=('self',))
            .select_related('product', 'price_type')
            .filter(markup_category=locked_category, is_active=True)
            .order_by('id')
        )
        now = timezone.now()

        for pp in active_prices:
            base_cost = get_reference_cost(pp.product)
            if base_cost <= Decimal('0'):
                base_cost = pp.cost_snapshot
            if base_cost <= Decimal('0'):
                continue

            new_price = calculate_price_with_markup(base_cost, percentage)
            if new_price != pp.price:
                pp.is_active = False
                pp.valid_to = now
                pp.save(update_fields=['is_active', 'valid_to'])

                note_text = (
                    f"Ustama toifasi ({locked_category.name}: "
                    f"{old_percentage}% -> {percentage}%) o‘zgargani sababli avto-yangilandi"
                )
                ProductPrice.objects.create(
                    product=pp.product,
                    price_type=pp.price_type,
                    price=new_price,
                    cost_snapshot=base_cost,
                    markup_category=locked_category,
                    markup_percentage_snapshot=percentage,
                    is_below_cost=False,
                    is_active=True,
                    valid_from=now,
                    valid_to=None,
                    created_by=user,
                    note=note_text[:255],
                )
                recalculated_count += 1

    from audit.services import log_audit

    log_audit(
        module='PRICING',
        action='MARKUP_RECALCULATED',
        entity_type='MarkupCategory',
        entity_id=locked_category.id,
        entity_label=locked_category.name,
        summary=(
            f"Ustama toifasi ({locked_category.name}): "
            f"{old_percentage}% -> {percentage}% "
            f"({recalculated_count} ta narx qayta hisoblandi)"
        ),
        actor=user,
        before_data=before_data,
        after_data={
            'name': locked_category.name,
            'percentage': locked_category.percentage,
            'description': locked_category.description,
            'is_active': locked_category.is_active,
            'recalculated_count': recalculated_count,
        },
    )

    return recalculated_count
