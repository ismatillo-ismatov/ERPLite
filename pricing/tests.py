from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from inventory.models import (
    Branch,
    Category,
    Product,
    SerialNumber,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from inventory.services import create_movement
from pricing.models import MarkupCategory, PriceType, ProductPrice
from pricing.services import calculate_price_with_markup, get_reference_cost

User = get_user_model()


class PricingModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')
        call_command('seed_markup_categories')

        self.admin_role = Role.objects.get(name='Admin')
        self.omborchi_role = Role.objects.get(name='Omborchi')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.price_manager_role = Role.objects.create(
            name='Narx menejeri',
            description='Narx belgilash huquqiga ega oddiy xodim',
            permissions=['pricing.view', 'pricing.manage'],
            can_view_all_branches=True,
            is_admin=False,
        )

        self.branch_1 = Branch.objects.create(name='Toshkent', address='Chilonzor')
        self.branch_2 = Branch.objects.create(name='Samarqand', address='Registon')
        self.wh_1 = Warehouse.objects.create(
            branch=self.branch_1,
            name='Toshkent ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )
        self.wh_2 = Warehouse.objects.create(
            branch=self.branch_2,
            name='Samarqand ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )

        self.category = Category.objects.create(name='Telefonlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        self.product = Product.objects.create(
            name='Samsung A55',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='SAM-A55-001',
            is_serialized=False,
        )
        self.serialized_product = Product.objects.create(
            name='iPhone 15 Pro',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='IPH-15P-001',
            is_serialized=True,
        )

        self.admin_user = User.objects.create_user(
            username='pricing_admin',
            first_name='Admin',
            last_name='User',
            password='password123',
            role=self.admin_role,
        )
        self.manager_user = User.objects.create_user(
            username='pricing_manager',
            first_name='Menejer',
            last_name='Xodim',
            password='password123',
            role=self.price_manager_role,
            branch=self.branch_1,
        )
        self.omborchi_user = User.objects.create_user(
            username='pricing_omborchi',
            password='password123',
            role=self.omborchi_role,
            branch=self.branch_1,
        )

        # Two branches with different avg_cost -> reference_cost must pick max (4_200_000.00)
        create_movement(
            warehouse=self.wh_1,
            product=self.product,
            unit=self.unit_pcs,
            quantity=Decimal('5'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('4000000.00'),
        )
        create_movement(
            warehouse=self.wh_2,
            product=self.product,
            unit=self.unit_pcs,
            quantity=Decimal('3'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('4200000.00'),
        )

        self.cash_type = PriceType.objects.get(code='CASH')
        self.installment_type = PriceType.objects.get(code='INSTALLMENT')

    def _auth_client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_1_set_first_product_price(self):
        client = self._auth_client(self.manager_user)
        resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '4800000.00',
                'note': 'Boshlang‘ich naqd narx',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['is_active'])
        self.assertIsNone(resp.data['valid_to'])
        self.assertFalse(resp.data['is_below_cost'])
        self.assertEqual(Decimal(resp.data['price']), Decimal('4800000.00'))
        self.assertEqual(Decimal(resp.data['cost_snapshot']), Decimal('4200000.00'))

        db_price = ProductPrice.objects.get(pk=resp.data['id'])
        self.assertTrue(db_price.is_active)
        self.assertIsNone(db_price.valid_to)
        self.assertEqual(db_price.created_by, self.manager_user)

    def test_2_update_price_archives_old_and_keeps_single_active(self):
        client = self._auth_client(self.admin_user)

        first_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '4800000.00',
                'note': 'Birinchi narx',
            },
            format='json',
        )
        self.assertEqual(first_resp.status_code, status.HTTP_201_CREATED)
        first_id = first_resp.data['id']

        second_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '5100000.00',
                'note': 'Yangilangan narx',
            },
            format='json',
        )
        self.assertEqual(second_resp.status_code, status.HTTP_201_CREATED)
        second_id = second_resp.data['id']

        first_obj = ProductPrice.objects.get(pk=first_id)
        second_obj = ProductPrice.objects.get(pk=second_id)

        self.assertFalse(first_obj.is_active)
        self.assertIsNotNone(first_obj.valid_to)
        self.assertEqual(first_obj.price, Decimal('4800000.00'))

        self.assertTrue(second_obj.is_active)
        self.assertIsNone(second_obj.valid_to)
        self.assertEqual(second_obj.price, Decimal('5100000.00'))
        self.assertEqual(first_obj.valid_to, second_obj.valid_from)

        active_count = ProductPrice.objects.filter(
            product=self.product,
            price_type=self.cash_type,
            is_active=True,
        ).count()
        self.assertEqual(active_count, 1)

    def test_3_regular_manager_below_cost_returns_403(self):
        client = self._auth_client(self.manager_user)
        resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '3900000.00',
                'allow_below_cost': True,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            ProductPrice.objects.filter(product=self.product).count(),
            0,
        )

    def test_4_admin_below_cost_requires_confirmation_then_succeeds(self):
        client = self._auth_client(self.admin_user)

        # Without confirmation -> 400 BELOW_COST_CONFIRMATION_REQUIRED
        unconfirmed_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '3900000.00',
                'allow_below_cost': False,
            },
            format='json',
        )
        self.assertEqual(unconfirmed_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            str(unconfirmed_resp.data['code']),
            'BELOW_COST_CONFIRMATION_REQUIRED',
        )
        self.assertEqual(
            Decimal(str(unconfirmed_resp.data['reference_cost'])),
            Decimal('4200000.00'),
        )
        self.assertEqual(ProductPrice.objects.filter(product=self.product).count(), 0)

        # With confirmation -> 201 and is_below_cost=True
        confirmed_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '3900000.00',
                'allow_below_cost': True,
                'note': 'Aksiya narxi',
            },
            format='json',
        )
        self.assertEqual(confirmed_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(confirmed_resp.data['is_below_cost'])
        self.assertTrue(confirmed_resp.data['is_active'])
        self.assertEqual(Decimal(confirmed_resp.data['price']), Decimal('3900000.00'))
        self.assertEqual(
            Decimal(confirmed_resp.data['cost_snapshot']), Decimal('4200000.00')
        )

    def test_5_duplicate_same_active_price_returns_400(self):
        client = self._auth_client(self.admin_user)

        first_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '4800000.00',
            },
            format='json',
        )
        self.assertEqual(first_resp.status_code, status.HTTP_201_CREATED)

        dup_resp = client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'price': '4800000.00',
            },
            format='json',
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('price', dup_resp.data)
        self.assertEqual(
            ProductPrice.objects.filter(
                product=self.product, price_type=self.cash_type
            ).count(),
            1,
        )

    def test_6_reference_cost_serialized_endpoints_and_permissions(self):
        # Serialized product with no stock yet -> 0.00
        self.assertEqual(get_reference_cost(self.serialized_product), Decimal('0.00'))

        # Add serialized stock at two costs -> picks max IN_STOCK cost
        create_movement(
            warehouse=self.wh_1,
            product=self.serialized_product,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('11000000.00'),
            serial_numbers=['IMEI-001', 'IMEI-002'],
        )
        SerialNumber.objects.filter(serial_number='IMEI-002').update(
            cost_price=Decimal('11500000.00')
        )
        self.assertEqual(
            get_reference_cost(self.serialized_product), Decimal('11500000.00')
        )

        # If all serials sold -> fallback to last IN PURCHASE movement unit_cost
        SerialNumber.objects.filter(product=self.serialized_product).update(
            status=SerialNumber.Status.SOLD
        )
        self.assertEqual(
            get_reference_cost(self.serialized_product), Decimal('11000000.00')
        )

        # Omborchi has pricing.view, can view current/history/price-types, cannot manage
        omborchi_client = self._auth_client(self.omborchi_user)
        self.assertEqual(
            omborchi_client.get('/api/pricing/current/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            omborchi_client.get('/api/pricing/history/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            omborchi_client.get('/api/pricing/price-types/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            omborchi_client.post(
                '/api/pricing/set-price/',
                {
                    'product_id': self.product.id,
                    'price_type_id': self.cash_type.id,
                    'price': '5000000.00',
                },
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # PriceType DELETE is disabled -> 405
        admin_client = self._auth_client(self.admin_user)
        del_resp = admin_client.delete(
            f'/api/pricing/price-types/{self.cash_type.id}/'
        )
        self.assertEqual(del_resp.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_7_calculate_price_with_markup_ceiling_rounding(self):
        # 1 234 500 + 5% = 1 296 225 -> rounds UP to 1 297 000.00
        self.assertEqual(
            calculate_price_with_markup(Decimal('1234500'), Decimal('5')),
            Decimal('1297000.00'),
        )
        # 1 000 000 + 10% = exact 1 100 000.00 (no extra bump)
        self.assertEqual(
            calculate_price_with_markup(Decimal('1000000'), Decimal('10')),
            Decimal('1100000.00'),
        )
        # Exact 1 000 multiple stays unchanged
        self.assertEqual(
            calculate_price_with_markup(Decimal('1296000'), Decimal('0')),
            Decimal('1296000.00'),
        )

    def test_8_purchase_movement_auto_creates_default_cash_price(self):
        cat_b = MarkupCategory.objects.get(name='B')
        self.assertEqual(cat_b.percentage, Decimal('10.00'))

        new_product = Product.objects.create(
            name='Redmi Note 13',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='RED-N13-001',
            is_serialized=False,
        )

        # Omborchi can read markup categories (inventory.manage / pricing.view)
        omborchi_client = self._auth_client(self.omborchi_user)
        mc_resp = omborchi_client.get('/api/pricing/markup-categories/')
        self.assertEqual(mc_resp.status_code, status.HTTP_200_OK)

        # Purchase via API with markup_category_id=B (+10%)
        move_resp = omborchi_client.post(
            '/api/movements/',
            {
                'warehouse': self.wh_1.id,
                'product': new_product.id,
                'unit': self.unit_pcs.id,
                'quantity': '4',
                'movement_type': StockMovement.MovementType.IN,
                'reason': StockMovement.Reason.PURCHASE,
                'unit_cost': '2345600.00',
                'markup_category_id': cat_b.id,
                'note': 'Yangi partiya',
            },
            format='json',
        )
        self.assertEqual(move_resp.status_code, status.HTTP_201_CREATED)

        # 2 345 600 * 1.10 = 2 580 160 -> rounds UP to 2 581 000.00
        active_price = ProductPrice.objects.get(
            product=new_product,
            price_type=self.cash_type,
            is_active=True,
        )
        self.assertEqual(active_price.price, Decimal('2581000.00'))
        self.assertEqual(active_price.cost_snapshot, Decimal('2345600.00'))
        self.assertEqual(active_price.markup_category, cat_b)
        self.assertEqual(active_price.markup_percentage_snapshot, Decimal('10.00'))

        # Repeating same unit_cost & markup silently skips duplicate price error
        repeat_resp = omborchi_client.post(
            '/api/movements/',
            {
                'warehouse': self.wh_1.id,
                'product': new_product.id,
                'unit': self.unit_pcs.id,
                'quantity': '2',
                'movement_type': StockMovement.MovementType.IN,
                'reason': StockMovement.Reason.PURCHASE,
                'unit_cost': '2345600.00',
                'markup_category_id': cat_b.id,
            },
            format='json',
        )
        self.assertEqual(repeat_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            ProductPrice.objects.filter(
                product=new_product, price_type=self.cash_type
            ).count(),
            1,
        )

    def test_9_updating_markup_category_percentage_recalculates_active_prices(self):
        cat_a = MarkupCategory.objects.get(name='A')
        self.assertEqual(cat_a.percentage, Decimal('5.00'))

        admin_client = self._auth_client(self.admin_user)

        # Set product price using markup category A (5%):
        # reference_cost = 4 200 000 -> +5% = 4 410 000.00
        set_resp = admin_client.post(
            '/api/pricing/set-price/',
            {
                'product_id': self.product.id,
                'price_type_id': self.cash_type.id,
                'markup_category_id': cat_a.id,
            },
            format='json',
        )
        self.assertEqual(set_resp.status_code, status.HTTP_201_CREATED)
        old_price_id = set_resp.data['id']
        self.assertEqual(Decimal(set_resp.data['price']), Decimal('4410000.00'))

        # Change category A from 5% -> 10%
        patch_resp = admin_client.patch(
            f'/api/pricing/markup-categories/{cat_a.id}/',
            {'percentage': '10.00'},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['recalculated_count'], 1)
        self.assertEqual(Decimal(patch_resp.data['percentage']), Decimal('10.00'))

        # Old price archived (SCD Type 2)
        old_pp = ProductPrice.objects.get(pk=old_price_id)
        self.assertFalse(old_pp.is_active)
        self.assertIsNotNone(old_pp.valid_to)

        # New active price created: 4 200 000 * 1.10 = 4 620 000.00
        new_pp = ProductPrice.objects.get(
            product=self.product,
            price_type=self.cash_type,
            is_active=True,
        )
        self.assertNotEqual(new_pp.id, old_pp.id)
        self.assertEqual(new_pp.price, Decimal('4620000.00'))
        self.assertEqual(new_pp.markup_category, cat_a)
        self.assertEqual(new_pp.markup_percentage_snapshot, Decimal('10.00'))
        self.assertEqual(old_pp.valid_to, new_pp.valid_from)

        # MarkupCategory DELETE is disabled -> 405
        del_resp = admin_client.delete(
            f'/api/pricing/markup-categories/{cat_a.id}/'
        )
        self.assertEqual(del_resp.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_10_set_price_with_markup_category_and_zero_cost_returns_400(self):
        cat_a = MarkupCategory.objects.get(name='A')
        zero_cost_product = Product.objects.create(
            name='Yangi narxsiz mahsulot',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='ZERO-001',
            is_serialized=False,
        )
        self.assertEqual(get_reference_cost(zero_cost_product), Decimal('0.00'))

        admin_client = self._auth_client(self.admin_user)
        resp = admin_client.post(
            '/api/pricing/set-price/',
            {
                'product_id': zero_cost_product.id,
                'price_type_id': self.cash_type.id,
                'markup_category_id': cat_a.id,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('markup_category', resp.data)
        self.assertEqual(
            ProductPrice.objects.filter(product=zero_cost_product).count(),
            0,
        )
