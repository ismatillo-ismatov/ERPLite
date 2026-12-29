from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from customers.models import Customer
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
from pricing.models import PriceType
from pricing.services import set_product_price
from sales.models import CashSale

User = get_user_model()


class SalesModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')

        self.admin_role = Role.objects.get(name='Admin')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.cashier_no_pricing_role = Role.objects.create(
            name='Oddiy Kassir',
            description='Narx tan narxini ko‘ra olmaydigan kassir',
            permissions=['sales.view', 'sales.create'],
            can_view_all_branches=False,
            is_admin=False,
        )

        self.branch_1 = Branch.objects.create(name='Toshkent', address='Chilonzor')
        self.branch_2 = Branch.objects.create(name='Samarqand', address='Registon')
        self.wh_1 = Warehouse.objects.create(
            branch=self.branch_1,
            name='Toshkent do‘kon',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )
        self.wh_2 = Warehouse.objects.create(
            branch=self.branch_2,
            name='Samarqand do‘kon',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )

        self.admin_user = User.objects.create_user(
            username='sales_admin',
            first_name='Admin',
            last_name='Katta',
            password='password123',
            role=self.admin_role,
        )
        self.seller_user = User.objects.create_user(
            username='sales_seller',
            first_name='Sotuvchi',
            last_name='Vali',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_1,
        )
        self.cashier_no_pricing = User.objects.create_user(
            username='sales_cashier_nopr',
            password='password123',
            role=self.cashier_no_pricing_role,
            branch=self.branch_1,
        )

        self.category = Category.objects.create(name='Elektronika')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        # Non-serialized product
        self.cable = Product.objects.create(
            name='USB-C Kabel',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='CBL-001',
            is_serialized=False,
        )
        # Serialized product
        self.phone = Product.objects.create(
            name='iPhone 15 Pro',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='IPH-15P',
            is_serialized=True,
        )

        # Stock IN: 10 cables @ 50,000 cost
        create_movement(
            warehouse=self.wh_1,
            product=self.cable,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('50000.00'),
        )
        # Stock IN: 2 iPhones @ 10,000,000 cost
        create_movement(
            warehouse=self.wh_1,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('10000000.00'),
            serial_numbers=['IMEI-111111111111111', 'IMEI-222222222222222'],
        )
        self.sn_1 = SerialNumber.objects.get(serial_number='IMEI-111111111111111')
        self.sn_2 = SerialNumber.objects.get(serial_number='IMEI-222222222222222')

        # Set active CASH prices
        self.cash_price_type = PriceType.objects.get(code='CASH')
        set_product_price(
            product=self.cable,
            price_type=self.cash_price_type,
            price=Decimal('100000.00'),
            user=self.admin_user,
        )
        set_product_price(
            product=self.phone,
            price_type=self.cash_price_type,
            price=Decimal('12000000.00'),
            user=self.admin_user,
        )

        self.customer = Customer.objects.create(
            full_name='Sardor Rahimov',
            phone='+998901112233',
            created_by=self.admin_user,
        )

    def _client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_cash_sale_without_customer_with_split_payment_completes_and_deducts_stock(self):
        seller_client = self._client(self.seller_user)

        resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'customer': None,
                'items': [
                    {
                        'product': self.cable.id,
                        'quantity': '3',
                    }
                ],
                'payments': [
                    {'method': 'CASH', 'amount': '200000.00'},
                    {'method': 'CARD', 'amount': '100000.00', 'reference': 'TERM-01'},
                ],
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['status'], CashSale.Status.COMPLETED)
        self.assertEqual(resp.data['customer'], None)
        self.assertEqual(resp.data['customer_name'], 'Chakana mijoz')
        self.assertEqual(Decimal(resp.data['subtotal_amount']), Decimal('300000.00'))
        self.assertEqual(Decimal(resp.data['total_amount']), Decimal('300000.00'))
        self.assertEqual(len(resp.data['payments']), 2)
        self.assertTrue(resp.data['sale_number'].startswith('CS-'))

        # Stock deducted: 10 - 3 = 7
        stock = Stock.objects.get(warehouse=self.wh_1, product=self.cable)
        self.assertEqual(stock.quantity, Decimal('7'))

        # Cost/profit hidden for users without pricing.view
        no_pricing_client = self._client(self.cashier_no_pricing)
        detail_resp = no_pricing_client.get(f"/api/sales/cash-sales/{resp.data['id']}/")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertNotIn('total_cost', detail_resp.data)
        self.assertNotIn('profit', detail_resp.data)
        self.assertNotIn('unit_cost', detail_resp.data['items'][0])

        # Visible for seller who has pricing.view
        seller_detail = seller_client.get(f"/api/sales/cash-sales/{resp.data['id']}/")
        self.assertIn('total_cost', seller_detail.data)
        self.assertEqual(Decimal(seller_detail.data['total_cost']), Decimal('150000.00'))
        self.assertEqual(Decimal(seller_detail.data['profit']), Decimal('150000.00'))

        # DELETE is 405
        admin_client = self._client(self.admin_user)
        self.assertEqual(
            admin_client.delete(f"/api/sales/cash-sales/{resp.data['id']}/").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_split_payment_sum_mismatch_returns_400(self):
        seller_client = self._client(self.seller_user)
        resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'items': [{'product': self.cable.id, 'quantity': '2'}],
                'payments': [
                    {'method': 'CASH', 'amount': '100000.00'},
                    {'method': 'CARD', 'amount': '50000.00'},  # total 150k != 200k
                ],
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('payments', resp.data)
        # Stock untouched
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.cable).quantity,
            Decimal('10'),
        )

    def test_seller_discount_creates_pending_sale_without_touching_stock_or_imei(self):
        seller_client = self._client(self.seller_user)
        resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'discount_amount': '500000.00',
                'discount_reason': 'Doimiy mijoz',
                'payments': [{'method': 'CASH', 'amount': '11500000.00'}],
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['status'], CashSale.Status.PENDING_DISCOUNT)
        self.assertIsNone(resp.data['completed_at'])

        # Stock and IMEI MUST remain unchanged
        stock = Stock.objects.get(warehouse=self.wh_1, product=self.phone)
        self.assertEqual(stock.quantity, Decimal('2'))
        self.sn_1.refresh_from_db()
        self.assertEqual(self.sn_1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(self.sn_1.warehouse_id, self.wh_1.id)

        # Admin can reject it without touching stock
        admin_client = self._client(self.admin_user)
        rej = admin_client.post(
            f"/api/sales/cash-sales/{resp.data['id']}/reject-discount/",
            {'reason': 'Chegirma juda katta'},
            format='json',
        )
        self.assertEqual(rej.status_code, status.HTTP_200_OK)
        self.assertEqual(rej.data['status'], CashSale.Status.REJECTED)
        self.assertEqual(rej.data['rejection_reason'], 'Chegirma juda katta')
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('2'),
        )

    def test_admin_approve_discount_deducts_stock_and_fails_if_imei_sold_meanwhile(self):
        seller_client = self._client(self.seller_user)
        admin_client = self._client(self.admin_user)

        # Sale 1 (pending discount for sn_1)
        pending_1 = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'discount_amount': '300000.00',
                'discount_reason': 'Aksiya',
                'payments': [{'method': 'CARD', 'amount': '11700000.00'}],
            },
            format='json',
        )
        self.assertEqual(pending_1.status_code, status.HTTP_201_CREATED)
        sale1_id = pending_1.data['id']

        # Sale 2 (another pending discount ALSO targeting sn_1 while still IN_STOCK)
        pending_2 = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'discount_amount': '200000.00',
                'discount_reason': 'Ikkinchi so‘rov',
                'payments': [{'method': 'CASH', 'amount': '11800000.00'}],
            },
            format='json',
        )
        self.assertEqual(pending_2.status_code, status.HTTP_201_CREATED)
        sale2_id = pending_2.data['id']

        # Admin approves sale 1 -> COMPLETED, stock 2->1, sn_1 -> SOLD
        approve_1 = admin_client.post(
            f'/api/sales/cash-sales/{sale1_id}/approve-discount/',
            {},
            format='json',
        )
        self.assertEqual(approve_1.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_1.data['status'], CashSale.Status.COMPLETED)
        self.assertIsNotNone(approve_1.data['discount_approved_by'])

        self.sn_1.refresh_from_db()
        self.assertEqual(self.sn_1.status, SerialNumber.Status.SOLD)
        self.assertIsNone(self.sn_1.warehouse)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('1'),
        )

        # Approving sale 2 must FAIL with 400 because sn_1 is already SOLD
        approve_2 = admin_client.post(
            f'/api/sales/cash-sales/{sale2_id}/approve-discount/',
            {},
            format='json',
        )
        self.assertEqual(approve_2.status_code, status.HTTP_400_BAD_REQUEST)
        sale2 = CashSale.objects.get(pk=sale2_id)
        self.assertEqual(sale2.status, CashSale.Status.PENDING_DISCOUNT)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('1'),
        )

    def test_admin_below_cost_discount_requires_confirmation_then_succeeds(self):
        admin_client = self._client(self.admin_user)

        # Phone price = 12,000,000, cost = 10,000,000; discount = 3,000,000 -> total 9,000,000 < 10,000,000
        payload = {
            'warehouse': self.wh_1.id,
            'items': [
                {
                    'product': self.phone.id,
                    'quantity': '1',
                    'serial_ids': [self.sn_2.id],
                }
            ],
            'discount_amount': '3000000.00',
            'discount_reason': 'Vitrina namunasi chegirmasi',
            'payments': [{'method': 'CASH', 'amount': '9000000.00'}],
            'allow_below_cost': False,
        }

        resp_blocked = admin_client.post('/api/sales/cash-sales/', payload, format='json')
        self.assertEqual(resp_blocked.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp_blocked.data['code'], 'BELOW_COST_CONFIRMATION_REQUIRED')
        self.assertEqual(Decimal(resp_blocked.data['total_cost']), Decimal('10000000.00'))
        self.assertEqual(Decimal(resp_blocked.data['total_amount']), Decimal('9000000.00'))

        # With allow_below_cost=True -> 201 COMPLETED
        payload['allow_below_cost'] = True
        resp_ok = admin_client.post('/api/sales/cash-sales/', payload, format='json')
        self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp_ok.data['status'], CashSale.Status.COMPLETED)
        self.assertTrue(resp_ok.data['is_below_cost'])
        self.sn_2.refresh_from_db()
        self.assertEqual(self.sn_2.status, SerialNumber.Status.SOLD)

    def test_return_serialized_product_restores_stock_and_imei_and_proportional_refund(self):
        admin_client = self._client(self.admin_user)

        # Sell 2 iPhones (subtotal 24,000,000, discount 2,000,000 -> total 22,000,000)
        sale_resp = admin_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '2',
                        'serial_ids': [self.sn_1.id, self.sn_2.id],
                    }
                ],
                'discount_amount': '2000000.00',
                'discount_reason': '2 dona olgani uchun',
                'payments': [
                    {'method': 'CASH', 'amount': '12000000.00'},
                    {'method': 'TRANSFER', 'amount': '10000000.00', 'reference': 'CLICK-99'},
                ],
            },
            format='json',
        )
        self.assertEqual(sale_resp.status_code, status.HTTP_201_CREATED)
        sale_id = sale_resp.data['id']
        sale_item_id = sale_resp.data['items'][0]['id']

        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('0'),
        )

        # Partial return: return sn_1 (1 of 2) -> proportional refund = 11,000,000.00
        ret_1 = admin_client.post(
            f'/api/sales/cash-sales/{sale_id}/return/',
            {
                'items': [
                    {
                        'sale_item_id': sale_item_id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'refund_method': 'CASH',
                'reason': 'Rangi yoqmadi',
            },
            format='json',
        )
        self.assertEqual(ret_1.status_code, status.HTTP_200_OK)
        self.assertEqual(ret_1.data['status'], CashSale.Status.PARTIALLY_RETURNED)
        self.assertEqual(len(ret_1.data['returns']), 1)
        self.assertEqual(
            Decimal(ret_1.data['returns'][0]['refund_amount']),
            Decimal('11000000.00'),
        )
        self.sn_1.refresh_from_db()
        self.assertEqual(self.sn_1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(self.sn_1.warehouse_id, self.wh_1.id)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('1'),
        )

        # Returning sn_1 again must fail (400)
        ret_dup = admin_client.post(
            f'/api/sales/cash-sales/{sale_id}/return/',
            {
                'items': [
                    {
                        'sale_item_id': sale_item_id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'refund_method': 'CASH',
                'reason': 'Qayta urinish',
            },
            format='json',
        )
        self.assertEqual(ret_dup.status_code, status.HTTP_400_BAD_REQUEST)

        # Full return: return sn_2 -> status RETURNED, total refunded = 22,000,000.00, stock restored to 2
        from finance.models import CashTransaction, PaymentMethod
        from finance.services import record_cash_transaction

        record_cash_transaction(
            branch=self.branch_1,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CARD,
            amount=Decimal('15000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Test karta qoldig‘i',
        )
        ret_2 = admin_client.post(
            f'/api/sales/cash-sales/{sale_id}/return/',
            {
                'items': [
                    {
                        'sale_item_id': sale_item_id,
                        'quantity': '1',
                        'serial_ids': [self.sn_2.id],
                    }
                ],
                'refund_method': 'CARD',
                'reason': 'Ikkinchisini ham qaytardi',
            },
            format='json',
        )
        self.assertEqual(ret_2.status_code, status.HTTP_200_OK)
        self.assertEqual(ret_2.data['status'], CashSale.Status.RETURNED)
        total_refunded = sum(Decimal(r['refund_amount']) for r in ret_2.data['returns'])
        self.assertEqual(total_refunded, Decimal('22000000.00'))

        self.sn_2.refresh_from_db()
        self.assertEqual(self.sn_2.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(self.sn_2.warehouse_id, self.wh_1.id)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('2'),
        )

    def test_cash_sale_detail_returns_all_receipt_print_fields_including_serial_numbers(self):
        seller_client = self._client(self.seller_user)
        create_resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    },
                    {
                        'product': self.cable.id,
                        'quantity': '2',
                    },
                ],
                'payments': [
                    {'method': 'CASH', 'amount': '10000000.00'},
                    {'method': 'CARD', 'amount': '2200000.00', 'reference': 'POS-99'},
                ],
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        sale_id = create_resp.data['id']

        detail_resp = seller_client.get(f'/api/sales/cash-sales/{sale_id}/')
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        data = detail_resp.data

        for key in (
            'sale_number',
            'created_at',
            'completed_at',
            'status',
            'branch_name',
            'warehouse_name',
            'created_by_name',
            'customer_name',
            'customer_phone',
            'subtotal_amount',
            'discount_amount',
            'total_amount',
            'items',
            'payments',
        ):
            self.assertIn(key, data)

        self.assertEqual(data['customer_name'], 'Sardor Rahimov')
        self.assertEqual(data['customer_phone'], '+998901112233')
        self.assertEqual(data['branch_name'], 'Toshkent')
        self.assertEqual(data['created_by_name'], 'Sotuvchi Vali')

        phone_item = next(i for i in data['items'] if i['product'] == self.phone.id)
        for item_key in (
            'product_name',
            'unit_short_name',
            'quantity',
            'unit_price',
            'line_total',
            'serial_numbers',
        ):
            self.assertIn(item_key, phone_item)
        self.assertEqual(phone_item['serial_numbers'], ['IMEI-111111111111111'])

        cable_item = next(i for i in data['items'] if i['product'] == self.cable.id)
        self.assertEqual(cable_item['serial_numbers'], [])

        self.assertEqual(len(data['payments']), 2)
        for p_key in ('method', 'method_display', 'amount', 'reference'):
            self.assertIn(p_key, data['payments'][0])
        self.assertEqual(data['payments'][1]['reference'], 'POS-99')
