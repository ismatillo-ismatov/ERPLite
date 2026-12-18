from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from accounts.models import Role
from .models import (
    Branch,
    Category,
    InventoryCount,
    InventoryCountItem,
    InventoryCountSerial,
    Product,
    ProductUnit,
    SerialNumber,
    Stock,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from .serializers import (
    BranchSerializer,
    CategorySerializer,
    InventoryCountSerializer,
    ProductSerializer,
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

User = get_user_model()


class InventoryServiceTestCase(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(name='Toshkent filiali', address='Chilonzor')
        self.warehouse_role = Role.objects.get(name='Omborchi')
        self.user = User.objects.create_user(
            username='omborchi',
            password='strong-password-123',
            role=self.warehouse_role,
            branch=self.branch,
        )
        self.warehouse = Warehouse.objects.create(
            branch=self.branch,
            name='Asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )
        self.other_warehouse = Warehouse.objects.create(
            branch=self.branch,
            name='Vitrina',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )
        self.category = Category.objects.create(name='Elektronika')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')
        self.unit_box = UnitOfMeasure.objects.create(name='Quti', short_name='quti')

        self.cable = Product.objects.create(
            name='USB-C Kabel',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='CBL-001',
            is_serialized=False,
        )
        ProductUnit.objects.create(
            product=self.cable,
            unit=self.unit_box,
            conversion_factor=Decimal('10'),
        )

        self.phone = Product.objects.create(
            name='Smartfon X1',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='PHN-001',
            is_serialized=True,
        )

    def test_non_serialized_in_out_and_weighted_average_cost(self):
        # 1. Purchase 10 pcs @ 100.00 -> qty=10, avg_cost=100.00
        m1 = create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('100.00'),
            reference_type='purchase',
            reference_id=1,
            note='Birinchi xarid',
        )
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('10.0000'))
        self.assertEqual(stock.avg_cost, Decimal('100.00'))
        self.assertEqual(m1.base_quantity, Decimal('10.0000'))
        self.assertEqual(m1.unit_cost, Decimal('100.00'))
        self.assertEqual(m1.created_by, self.user)

        # 2. Purchase 1 box (= 10 pcs) @ 130.00 per base unit
        #    avg_cost = ((10 * 100.00) + (10 * 130.00)) / 20 = 115.00
        m2 = create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_box,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('130.00'),
        )
        stock.refresh_from_db()
        self.assertEqual(stock.quantity, Decimal('20.0000'))
        self.assertEqual(stock.avg_cost, Decimal('115.00'))
        self.assertEqual(m2.base_quantity, Decimal('10.0000'))

        # 3. Sale (OUT) 4 pcs -> movement.unit_cost must use stock.avg_cost (115.00)
        m3 = create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('4'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
            reference_type='sale',
            reference_id=42,
        )
        stock.refresh_from_db()
        self.assertEqual(stock.quantity, Decimal('16.0000'))
        self.assertEqual(stock.avg_cost, Decimal('115.00'))
        self.assertEqual(m3.unit_cost, Decimal('115.00'))
        self.assertEqual(m3.base_quantity, Decimal('4.0000'))

        # 4. Non-PURCHASE IN (ADJUSTMENT) must NOT change avg_cost
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('4'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.user,
            unit_cost=Decimal('999.00'),
        )
        stock.refresh_from_db()
        self.assertEqual(stock.quantity, Decimal('20.0000'))
        self.assertEqual(stock.avg_cost, Decimal('115.00'))

        # 5. Another PURCHASE: 5 pcs @ 140.00
        #    avg_cost = ((20 * 115.00) + (5 * 140.00)) / 25 = 3000 / 25 = 120.00
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('5'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('140.00'),
        )
        stock.refresh_from_db()
        self.assertEqual(stock.quantity, Decimal('25.0000'))
        self.assertEqual(stock.avg_cost, Decimal('120.00'))

    def test_prevent_negative_stock_and_invalid_inputs(self):
        # OUT when no stock exists at all
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=self.user,
            )

        # Put 5 pcs in stock
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('5'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('50.00'),
        )

        # Attempting to OUT 6 pcs must raise ValidationError and leave quantity=5
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=Decimal('6'),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=self.user,
            )

        stock = Stock.objects.get(warehouse=self.warehouse, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('5.0000'))

        # Non-positive quantity or float rejected
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=Decimal('0'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
            )
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=1.5,
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
            )

        # Unmapped unit raises ValidationError
        unit_kg = UnitOfMeasure.objects.create(name='Kilogramm', short_name='kg')
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=unit_kg,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
            )

        # Invalid movement_type + reason combinations
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.SALE,
                user=self.user,
            )

        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.cable,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
            )

        # ProductSerializer exposes base_unit and attached ProductUnit list
        serialized_cable = ProductSerializer(self.cable).data
        self.assertEqual(serialized_cable['base_unit'], self.unit_pcs.id)
        self.assertEqual(len(serialized_cable['units']), 1)
        self.assertEqual(serialized_cable['units'][0]['unit'], self.unit_box.id)
        self.assertEqual(serialized_cable['units'][0]['unit_short_name'], 'quti')

    def test_db_check_constraints(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProductUnit.objects.create(
                    product=self.phone,
                    unit=self.unit_box,
                    conversion_factor=Decimal('0'),
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Stock.objects.create(
                    warehouse=self.warehouse,
                    product=self.phone,
                    quantity=Decimal('-1'),
                )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Stock.objects.create(
                    warehouse=self.warehouse,
                    product=self.phone,
                    quantity=Decimal('0'),
                    avg_cost=Decimal('-5.00'),
                )

    def test_serialized_product_full_lifecycle(self):
        imei_1 = '356938035643809'
        imei_2 = '356938035643817'

        # 1. PURCHASE (IN) 2 serialized units @ 500.00
        in_movements = create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('500.00'),
            serial_numbers=[imei_1, imei_2],
        )
        self.assertEqual(len(in_movements), 2)
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.phone)
        self.assertEqual(stock.quantity, Decimal('2.0000'))

        sn1 = SerialNumber.objects.get(serial_number=imei_1)
        original_sn1_id = sn1.id
        self.assertEqual(sn1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(sn1.warehouse, self.warehouse)
        self.assertEqual(sn1.cost_price, Decimal('500.00'))

        # Re-purchasing an already IN_STOCK serial must raise ValidationError
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
                unit_cost=Decimal('500.00'),
                serial_numbers=[imei_1],
            )

        # 2. SALE (OUT) imei_1
        out_movements = create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
            serial_numbers=[imei_1],
            reference_type='sale',
            reference_id=101,
        )
        self.assertEqual(len(out_movements), 1)
        self.assertEqual(out_movements[0].unit_cost, Decimal('500.00'))
        self.assertEqual(out_movements[0].serial_number_id, original_sn1_id)

        sn1.refresh_from_db()
        stock.refresh_from_db()
        self.assertEqual(sn1.status, SerialNumber.Status.SOLD)
        self.assertIsNone(sn1.warehouse)
        self.assertEqual(stock.quantity, Decimal('1.0000'))

        # Selling the same SOLD IMEI again must fail
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=self.user,
                serial_numbers=[imei_1],
            )

        # 3. RETURN (IN) imei_1 -> reuses existing SerialNumber row, no duplicate!
        return_movements = create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.RETURN,
            user=self.user,
            serial_numbers=[imei_1],
            reference_type='return',
            reference_id=201,
        )
        self.assertEqual(len(return_movements), 1)
        self.assertEqual(SerialNumber.objects.filter(serial_number=imei_1).count(), 1)
        self.assertEqual(return_movements[0].serial_number_id, original_sn1_id)
        self.assertEqual(return_movements[0].unit_cost, Decimal('500.00'))

        sn1.refresh_from_db()
        stock.refresh_from_db()
        self.assertEqual(sn1.id, original_sn1_id)
        self.assertEqual(sn1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(sn1.warehouse, self.warehouse)
        self.assertEqual(stock.quantity, Decimal('2.0000'))

        # 4. SALE (OUT) imei_1 again
        resale_movements = create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
            serial_numbers=[imei_1],
            reference_type='sale',
            reference_id=102,
        )
        self.assertEqual(len(resale_movements), 1)
        self.assertEqual(resale_movements[0].unit_cost, Decimal('500.00'))
        self.assertEqual(SerialNumber.objects.filter(serial_number=imei_1).count(), 1)

        sn1.refresh_from_db()
        stock.refresh_from_db()
        self.assertEqual(sn1.status, SerialNumber.Status.SOLD)
        self.assertIsNone(sn1.warehouse)
        self.assertEqual(stock.quantity, Decimal('1.0000'))

        # 5. Adjustment write-off (OUT, reason=ADJUSTMENT) defaults to status=LOST
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.user,
            serial_numbers=[imei_2],
        )
        sn2 = SerialNumber.objects.get(serial_number=imei_2)
        original_sn2_id = sn2.id
        stock.refresh_from_db()
        self.assertEqual(sn2.status, SerialNumber.Status.LOST)
        self.assertIsNone(sn2.warehouse)
        self.assertEqual(stock.quantity, Decimal('0.0000'))

        # 6. Finding a LOST serial (IN, reason=ADJUSTMENT) restores it to IN_STOCK without duplicate
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.user,
            serial_numbers=[imei_2],
        )
        sn2.refresh_from_db()
        stock.refresh_from_db()
        self.assertEqual(SerialNumber.objects.filter(serial_number=imei_2).count(), 1)
        self.assertEqual(sn2.id, original_sn2_id)
        self.assertEqual(sn2.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(sn2.warehouse, self.warehouse)
        self.assertEqual(stock.quantity, Decimal('1.0000'))

        # 7. Explicit DEFECT write-off (OUT, reason=ADJUSTMENT, serial_out_status=DEFECT)
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.user,
            serial_numbers=[imei_2],
            serial_out_status=SerialNumber.Status.DEFECT,
        )
        sn2.refresh_from_db()
        stock.refresh_from_db()
        self.assertEqual(sn2.status, SerialNumber.Status.DEFECT)
        self.assertIsNone(sn2.warehouse)
        self.assertEqual(stock.quantity, Decimal('0.0000'))

    def test_serialized_validations(self):
        # Wrong unit (must be base_unit)
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_box,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
                serial_numbers=['IMEI-UNIT-ERR'],
            )

        # Non-integer quantity
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('1.5'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
                serial_numbers=['IMEI-FRAC-ERR'],
            )

        # Duplicate serial numbers in request
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('2'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
                serial_numbers=['IMEI-DUP', 'IMEI-DUP'],
            )

        # Mismatched count vs quantity
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('2'),
                movement_type=StockMovement.MovementType.IN,
                reason=StockMovement.Reason.PURCHASE,
                user=self.user,
                serial_numbers=['IMEI-ONLY-ONE'],
            )

        # OUT from wrong warehouse fails
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('300.00'),
            serial_numbers=['IMEI-WH-1'],
        )
        with self.assertRaises(ValidationError):
            create_movement(
                warehouse=self.other_warehouse,
                product=self.phone,
                unit=self.unit_pcs,
                quantity=Decimal('1'),
                movement_type=StockMovement.MovementType.OUT,
                reason=StockMovement.Reason.SALE,
                user=self.user,
                serial_numbers=['IMEI-WH-1'],
            )

    def test_serializers_include_id_and_movement_api(self):
        for serializer_cls in (
            BranchSerializer,
            WarehouseSerializer,
            CategorySerializer,
            ProductSerializer,
            UnitOfMeasureSerializer,
            StockSerializer,
            SerialNumberSerializer,
            StockMovementSerializer,
        ):
            self.assertIn('id', serializer_cls.Meta.fields)

        client = APIClient()
        client.force_authenticate(user=self.user)
        resp = client.post(
            '/api/movements/',
            {
                'warehouse': self.warehouse.id,
                'product': self.cable.id,
                'unit': self.unit_pcs.id,
                'quantity': '5.0000',
                'unit_cost': '80.00',
                'movement_type': StockMovement.MovementType.IN,
                'reason': StockMovement.Reason.PURCHASE,
                'note': 'API kirim',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn('id', resp.data)
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('5.0000'))
        self.assertEqual(stock.avg_cost, Decimal('80.00'))


class NonBlockingInventoryCountTestCase(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(name='Markaziy filial', address='Toshkent')
        self.warehouse_role = Role.objects.get(name='Omborchi')
        self.manager_role, _ = Role.objects.get_or_create(
            name='Filial menejeri',
            defaults={
                'permissions': [
                    'inventory.view',
                    'inventory.manage',
                    'inventory.count',
                    'inventory.complete_count',
                ],
                'can_view_all_branches': False,
                'is_admin': False,
            },
        )
        self.user = User.objects.create_user(
            username='count_omborchi',
            password='strong-password-123',
            role=self.warehouse_role,
            branch=self.branch,
        )
        self.manager = User.objects.create_user(
            username='count_manager',
            password='strong-password-123',
            role=self.manager_role,
            branch=self.branch,
        )
        self.warehouse = Warehouse.objects.create(
            branch=self.branch,
            name='Asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )
        self.other_warehouse = Warehouse.objects.create(
            branch=self.branch,
            name='Vitrina',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )
        self.category_elec = Category.objects.create(name='Elektronika')
        self.category_acc = Category.objects.create(name='Aksessuarlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        self.cable = Product.objects.create(
            name='USB-C Kabel',
            category=self.category_acc,
            base_unit=self.unit_pcs,
            sku='CNT-CBL-001',
            is_serialized=False,
        )
        self.phone = Product.objects.create(
            name='Smartfon Pro',
            category=self.category_elec,
            base_unit=self.unit_pcs,
            sku='CNT-PHN-001',
            is_serialized=True,
        )

    def test_1_non_serialized_sales_during_count(self):
        """
        Senariy 1 (Seriyasiz):
        - Boshlanishda 10 dona bor.
        - Sanoq paytida 2 dona sotiladi (qoldiq 8).
        - Omborchi 7 dona sanaydi (1 ta kamomad).
        - Keyin yana 3 dona sotiladi (qoldiq 5).
        - Sanoq yakunlanganda faqat -1 dona ADJUSTMENT chiqimi bo'lib, yakuniy qoldiq 4 bo'ladi.
        """
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('50.00'),
        )

        inv_count = InventoryCount.objects.create(
            warehouse=self.warehouse,
            created_by=self.user,
            note='Oylik sanoq',
        )
        start_inventory_count(inventory_count=inv_count, user=self.user)

        item = InventoryCountItem.objects.get(
            inventory_count=inv_count, product=self.cable
        )
        self.assertEqual(item.system_quantity, Decimal('10.0000'))

        # Sanoq paytida 2 dona sotiladi -> qoldiq 8
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
        )

        # Omborchi 7 dona sanaydi
        record_count_item(count_item=item, actual_quantity=Decimal('7'))

        # Sanalgandan keyin yana 3 dona sotiladi -> qoldiq 5
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('3'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
        )

        stock = Stock.objects.get(warehouse=self.warehouse, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('5.0000'))

        # Sanoqni yakunlash
        complete_inventory_count(inventory_count=inv_count, user=self.user)

        inv_count.refresh_from_db()
        item.refresh_from_db()
        stock.refresh_from_db()

        self.assertEqual(inv_count.status, InventoryCount.Status.COMPLETED)
        self.assertEqual(inv_count.completed_by, self.user)
        self.assertIsNotNone(inv_count.completed_at)

        self.assertEqual(item.delta_quantity, Decimal('-2.0000'))
        self.assertEqual(item.expected_quantity, Decimal('8.0000'))
        self.assertEqual(item.difference, Decimal('-1.0000'))
        self.assertEqual(stock.quantity, Decimal('4.0000'))

        adjustments = StockMovement.objects.filter(
            reference_type='inventory_count',
            reference_id=inv_count.id,
        )
        self.assertEqual(adjustments.count(), 1)
        adj = adjustments.first()
        self.assertEqual(adj.movement_type, StockMovement.MovementType.OUT)
        self.assertEqual(adj.reason, StockMovement.Reason.ADJUSTMENT)
        self.assertEqual(adj.base_quantity, Decimal('1.0000'))

    def test_2_serialized_imei_sold_after_scan(self):
        """
        Senariy 2 (Sanoq paytida sotilgan IMEI):
        - Omborda IMEI-1 va IMEI-2 bor.
        - Omborchi IMEI-1 va IMEI-2 ni skanerlaydi.
        - Sanoq yakunlanmasidan oldin IMEI-2 sotiladi.
        - Sanoq yakunlanganda IMEI-2 SOLD_AFTER_SCAN bo'ladi, ortiqcha ham, kamomad ham bo'lmaydi.
        """
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('400.00'),
            serial_numbers=['IMEI-1', 'IMEI-2'],
        )

        inv_count = InventoryCount.objects.create(
            warehouse=self.warehouse,
            created_by=self.user,
        )
        start_inventory_count(inventory_count=inv_count, user=self.user)
        item = InventoryCountItem.objects.get(
            inventory_count=inv_count, product=self.phone
        )

        # Omborchi ikkalasini skanerlaydi
        record_count_item(count_item=item, serial_numbers=['IMEI-1', 'IMEI-2'])

        # Sanoq yakunlanmasidan oldin IMEI-2 sotiladi
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.SALE,
            user=self.user,
            serial_numbers=['IMEI-2'],
        )

        complete_inventory_count(inventory_count=inv_count, user=self.user)

        item.refresh_from_db()
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.phone)
        sn1 = SerialNumber.objects.get(serial_number='IMEI-1')
        sn2 = SerialNumber.objects.get(serial_number='IMEI-2')
        scan1 = InventoryCountSerial.objects.get(
            count_item=item, serial_number='IMEI-1'
        )
        scan2 = InventoryCountSerial.objects.get(
            count_item=item, serial_number='IMEI-2'
        )

        self.assertEqual(item.difference, Decimal('0.0000'))
        self.assertEqual(stock.quantity, Decimal('1.0000'))
        self.assertEqual(sn1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(sn2.status, SerialNumber.Status.SOLD)
        self.assertEqual(scan1.match_status, InventoryCountSerial.MatchStatus.MATCHED)
        self.assertEqual(
            scan2.match_status, InventoryCountSerial.MatchStatus.SOLD_AFTER_SCAN
        )
        self.assertFalse(
            StockMovement.objects.filter(
                reference_type='inventory_count', reference_id=inv_count.id
            ).exists()
        )

    def test_3_missing_serialized_imei_marked_lost(self):
        """
        Senariy 3 (Yo'qolgan IMEI):
        - IMEI-1 va IMEI-2 omborda bor.
        - Omborchi faqat IMEI-1 ni skanerlaydi.
        - Sanoq yakunlanganda IMEI-2 statusi LOST ga o'tadi va Stock.quantity 1 ga kamayadi.
        """
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('450.00'),
            serial_numbers=['IMEI-M1', 'IMEI-M2'],
        )

        inv_count = InventoryCount.objects.create(
            warehouse=self.warehouse,
            created_by=self.user,
        )
        start_inventory_count(inventory_count=inv_count, user=self.user)
        item = InventoryCountItem.objects.get(
            inventory_count=inv_count, product=self.phone
        )

        # Faqat IMEI-M1 skanerlanadi
        record_count_item(count_item=item, serial_numbers=['IMEI-M1'])

        complete_inventory_count(inventory_count=inv_count, user=self.user)

        item.refresh_from_db()
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.phone)
        sn1 = SerialNumber.objects.get(serial_number='IMEI-M1')
        sn2 = SerialNumber.objects.get(serial_number='IMEI-M2')

        self.assertEqual(item.difference, Decimal('-1.0000'))
        self.assertEqual(stock.quantity, Decimal('1.0000'))
        self.assertEqual(sn1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(sn1.warehouse, self.warehouse)
        self.assertEqual(sn2.status, SerialNumber.Status.LOST)
        self.assertIsNone(sn2.warehouse)

        missing_log = InventoryCountSerial.objects.get(
            count_item=item, serial_number='IMEI-M2'
        )
        self.assertEqual(
            missing_log.match_status, InventoryCountSerial.MatchStatus.MISSING
        )

        adj = StockMovement.objects.get(
            reference_type='inventory_count', reference_id=inv_count.id
        )
        self.assertEqual(adj.movement_type, StockMovement.MovementType.OUT)
        self.assertEqual(adj.reason, StockMovement.Reason.ADJUSTMENT)
        self.assertEqual(adj.serial_number, sn2)

    def test_4_parallel_in_progress_count_constraint(self):
        """
        Senariy 4 (Parallel sanoq cheklovi):
        - Bitta omborda bir vaqtda 2 ta IN_PROGRESS sanoq ochishga urinilganda xatolik qaytaradi.
        """
        count1 = InventoryCount.objects.create(
            warehouse=self.warehouse,
            created_by=self.user,
        )
        count2 = InventoryCount.objects.create(
            warehouse=self.warehouse,
            created_by=self.user,
        )
        start_inventory_count(inventory_count=count1, user=self.user)

        # Servis orqali urinish -> ValidationError
        with self.assertRaises(ValidationError):
            start_inventory_count(inventory_count=count2, user=self.user)

        # To'g'ridan-to'g'ri DB darajasida partial UniqueConstraint -> IntegrityError
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                InventoryCount.objects.create(
                    warehouse=self.warehouse,
                    status=InventoryCount.Status.IN_PROGRESS,
                    created_by=self.user,
                )

        # Boshqa omborda parallel IN_PROGRESS ruxsat etiladi
        other_count = InventoryCount.objects.create(
            warehouse=self.other_warehouse,
            created_by=self.user,
        )
        start_inventory_count(inventory_count=other_count, user=self.user)
        other_count.refresh_from_db()
        self.assertEqual(other_count.status, InventoryCount.Status.IN_PROGRESS)

        # Birinchi sanoq bekor qilingandan keyin count2 ni boshlash mumkin
        cancel_inventory_count(inventory_count=count1, user=self.user)
        start_inventory_count(inventory_count=count2, user=self.user)
        count2.refresh_from_db()
        self.assertEqual(count2.status, InventoryCount.Status.IN_PROGRESS)

    def test_serialized_edge_cases_arrival_after_count_other_warehouse_and_lost_restore(
        self,
    ):
        # 1. IMEI-ARRIVAL arrives AFTER counted_at -> must NOT be marked LOST
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('500.00'),
            serial_numbers=['IMEI-ORIG'],
        )
        # Put an IMEI in another warehouse
        create_movement(
            warehouse=self.other_warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('500.00'),
            serial_numbers=['IMEI-OTHER-WH'],
        )
        # Put an IMEI and mark it LOST
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('500.00'),
            serial_numbers=['IMEI-LOST-FOUND'],
        )
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.OUT,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.user,
            serial_numbers=['IMEI-LOST-FOUND'],
        )
        lost_sn = SerialNumber.objects.get(serial_number='IMEI-LOST-FOUND')
        lost_sn_id = lost_sn.id
        self.assertEqual(lost_sn.status, SerialNumber.Status.LOST)

        inv_count = InventoryCount.objects.create(
            warehouse=self.warehouse, created_by=self.user
        )
        start_inventory_count(inventory_count=inv_count, user=self.user)
        item = InventoryCountItem.objects.get(
            inventory_count=inv_count, product=self.phone
        )

        # Scanning IMEI from another warehouse must fail on complete
        record_count_item(
            count_item=item, serial_numbers=['IMEI-ORIG', 'IMEI-OTHER-WH']
        )
        with self.assertRaises(ValidationError):
            complete_inventory_count(inventory_count=inv_count, user=self.user)

        # Now scan IMEI-ORIG + previously LOST IMEI-LOST-FOUND
        record_count_item(
            count_item=item, serial_numbers=['IMEI-ORIG', 'IMEI-LOST-FOUND']
        )

        # New IMEI arrives AFTER counted_at
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('510.00'),
            serial_numbers=['IMEI-ARRIVED-LATE'],
        )

        complete_inventory_count(inventory_count=inv_count, user=self.user)

        lost_sn.refresh_from_db()
        arrived_sn = SerialNumber.objects.get(serial_number='IMEI-ARRIVED-LATE')
        stock = Stock.objects.get(warehouse=self.warehouse, product=self.phone)
        item.refresh_from_db()

        self.assertEqual(lost_sn.id, lost_sn_id)
        self.assertEqual(lost_sn.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(lost_sn.warehouse, self.warehouse)
        self.assertEqual(arrived_sn.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(stock.quantity, Decimal('3.0000'))
        self.assertEqual(item.difference, Decimal('1.0000'))

    def test_inventory_count_api_endpoints_and_category_filter(self):
        create_movement(
            warehouse=self.warehouse,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('25.00'),
        )
        create_movement(
            warehouse=self.warehouse,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('1'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.user,
            unit_cost=Decimal('600.00'),
            serial_numbers=['IMEI-API-1'],
        )

        client = APIClient()
        client.force_authenticate(user=self.user)

        # Create count filtered by accessories category (only cable)
        create_resp = client.post(
            '/api/inventory/counts/',
            {
                'warehouse': self.warehouse.id,
                'category': self.category_acc.id,
                'note': 'API sanoq',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        count_id = create_resp.data['id']
        self.assertEqual(create_resp.data['status'], InventoryCount.Status.DRAFT)

        # Start count
        start_resp = client.post(f'/api/inventory/counts/{count_id}/start/')
        self.assertEqual(start_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(start_resp.data['status'], InventoryCount.Status.IN_PROGRESS)
        self.assertEqual(len(start_resp.data['items']), 1)
        self.assertEqual(start_resp.data['items'][0]['product'], self.cable.id)

        # Attempting to complete before counting items fails (as branch manager)
        manager_client = APIClient()
        manager_client.force_authenticate(user=self.manager)
        premature_resp = manager_client.post(f'/api/inventory/counts/{count_id}/complete/')
        self.assertEqual(premature_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Record item (surplus: 12 instead of 10 -> +2)
        record_resp = client.post(
            f'/api/inventory/counts/{count_id}/record-item/',
            {'product_id': self.cable.id, 'actual_quantity': '12.0000'},
            format='json',
        )
        self.assertEqual(record_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(record_resp.data['actual_quantity']), Decimal('12'))

        # Complete count (as branch manager)
        complete_resp = manager_client.post(f'/api/inventory/counts/{count_id}/complete/')
        self.assertEqual(complete_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(complete_resp.data['status'], InventoryCount.Status.COMPLETED)
        self.assertEqual(
            Decimal(complete_resp.data['items'][0]['difference']), Decimal('2')
        )

        stock = Stock.objects.get(warehouse=self.warehouse, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('12.0000'))

        # Cancel on completed count fails
        cancel_completed_resp = client.post(f'/api/inventory/counts/{count_id}/cancel/')
        self.assertEqual(cancel_completed_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Create another count and cancel it via API
        count2_resp = client.post(
            '/api/inventory/counts/',
            {'warehouse': self.warehouse.id},
            format='json',
        )
        count2_id = count2_resp.data['id']
        client.post(f'/api/inventory/counts/{count2_id}/start/')
        cancel_resp = client.post(f'/api/inventory/counts/{count2_id}/cancel/')
        self.assertEqual(cancel_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_resp.data['status'], InventoryCount.Status.CANCELLED)

        # Verify serializer includes id
        self.assertIn('id', InventoryCountSerializer.Meta.fields)
