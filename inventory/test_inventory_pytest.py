from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework.exceptions import ValidationError

from accounts.models import Role
from inventory.models import (
    Branch,
    Category,
    Product,
    SerialNumber,
    Stock,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from inventory.services import create_movement

User = get_user_model()


@pytest.fixture
def inventory_context(db):
    warehouse_role = Role.objects.get(name='Omborchi')
    branch = Branch.objects.create(name='Markaziy filial', address='Toshkent')
    user = User.objects.create_user(
        username='pytest_warehouse',
        password='strong-password-123',
        role=warehouse_role,
        branch=branch,
    )
    warehouse = Warehouse.objects.create(
        branch=branch,
        name='Asosiy ombor',
        warehouse_type=Warehouse.WarehouseType.MAIN,
    )
    category = Category.objects.create(name='Texnika')
    unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')
    product = Product.objects.create(
        name='Kabel Type-C',
        category=category,
        base_unit=unit_pcs,
        sku='PYTEST-CBL-1',
        is_serialized=False,
    )
    serialized_product = Product.objects.create(
        name='Telefon Pro',
        category=category,
        base_unit=unit_pcs,
        sku='PYTEST-PHN-1',
        is_serialized=True,
    )
    return {
        'user': user,
        'warehouse': warehouse,
        'unit_pcs': unit_pcs,
        'product': product,
        'serialized_product': serialized_product,
    }


def test_withdraw_more_than_available_stock_raises_error(inventory_context):
    """1) Omborda boridan ko'p tovar chiqarishga urinish xato berishi kerak."""
    warehouse = inventory_context['warehouse']
    product = inventory_context['product']
    unit_pcs = inventory_context['unit_pcs']
    user = inventory_context['user']

    create_movement(
        warehouse=warehouse,
        product=product,
        unit=unit_pcs,
        quantity=Decimal('5'),
        movement_type=StockMovement.MovementType.IN,
        reason=StockMovement.Reason.PURCHASE,
        user=user,
        unit_cost=Decimal('100.00'),
    )

    with pytest.raises(ValidationError):
        create_movement(
            warehouse=warehouse,
            product=product,
            unit=unit_pcs,
            quantity=Decimal('6'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=user,
        )

    stock = Stock.objects.get(warehouse=warehouse, product=product)
    assert stock.quantity == Decimal('5.0000')
    assert StockMovement.objects.filter(warehouse=warehouse, product=product).count() == 1


def test_zero_or_negative_quantity_is_rejected(inventory_context):
    """2) Miqdorga 0 yoki manfiy son yuborish rad etilishi kerak."""
    warehouse = inventory_context['warehouse']
    product = inventory_context['product']
    unit_pcs = inventory_context['unit_pcs']
    user = inventory_context['user']

    invalid_cases = [
        (Decimal('0'), StockMovement.MovementType.IN, StockMovement.Reason.PURCHASE),
        (Decimal('-5'), StockMovement.MovementType.IN, StockMovement.Reason.PURCHASE),
        (Decimal('0'), StockMovement.MovementType.OUT, StockMovement.Reason.SALE),
        (Decimal('-1.5000'), StockMovement.MovementType.OUT, StockMovement.Reason.SALE),
    ]

    for invalid_qty, movement_type, reason in invalid_cases:
        with pytest.raises(ValidationError):
            create_movement(
                warehouse=warehouse,
                product=product,
                unit=unit_pcs,
                quantity=invalid_qty,
                movement_type=movement_type,
                reason=reason,
                user=user,
                unit_cost=Decimal('50.00'),
            )

    assert not Stock.objects.filter(warehouse=warehouse, product=product).exists()
    assert StockMovement.objects.filter(warehouse=warehouse, product=product).count() == 0


def test_duplicate_movement_submission_is_prevented(inventory_context):
    """3) Bitta harakatni ikki marta qayta yuborishda dublikat yaratilmasligi kerak."""
    warehouse = inventory_context['warehouse']
    product = inventory_context['product']
    serialized_product = inventory_context['serialized_product']
    unit_pcs = inventory_context['unit_pcs']
    user = inventory_context['user']

    # Seriyasiz mahsulot: aynan shu hujjat (reference_type + reference_id) ikki marta yuborilishi
    payload = dict(
        warehouse=warehouse,
        product=product,
        unit=unit_pcs,
        quantity=Decimal('10'),
        movement_type=StockMovement.MovementType.IN,
        reason=StockMovement.Reason.PURCHASE,
        user=user,
        unit_cost=Decimal('120.00'),
        reference_type='purchase',
        reference_id=1001,
    )
    create_movement(**payload)

    with pytest.raises(ValidationError):
        create_movement(**payload)

    stock = Stock.objects.get(warehouse=warehouse, product=product)
    assert stock.quantity == Decimal('10.0000')
    assert (
        StockMovement.objects.filter(
            warehouse=warehouse,
            product=product,
            reference_type='purchase',
            reference_id=1001,
        ).count()
        == 1
    )

    # Seriyali (IMEI) mahsulot: aynan shu IMEI harakati ikki marta yuborilishi
    serial_payload = dict(
        warehouse=warehouse,
        product=serialized_product,
        unit=unit_pcs,
        quantity=Decimal('1'),
        movement_type=StockMovement.MovementType.IN,
        reason=StockMovement.Reason.PURCHASE,
        user=user,
        unit_cost=Decimal('500.00'),
        serial_numbers=['IMEI-DUP-TEST-001'],
        reference_type='purchase',
        reference_id=2001,
    )
    create_movement(**serial_payload)

    with pytest.raises(ValidationError):
        create_movement(**serial_payload)

    serial_stock = Stock.objects.get(warehouse=warehouse, product=serialized_product)
    assert serial_stock.quantity == Decimal('1.0000')
    assert SerialNumber.objects.filter(serial_number='IMEI-DUP-TEST-001').count() == 1
    assert (
        StockMovement.objects.filter(
            warehouse=warehouse,
            product=serialized_product,
            reference_type='purchase',
            reference_id=2001,
        ).count()
        == 1
    )
