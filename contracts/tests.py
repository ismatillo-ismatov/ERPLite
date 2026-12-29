from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from contracts.models import (
    Contract,
    ContractItemSerial,
    ContractPayment,
    InstallmentTariff,
    PaymentSchedule,
)
from contracts.services import add_months, calculate_schedule_amounts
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

User = get_user_model()


class ContractsModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')
        call_command('seed_installment_tariffs')

        self.admin_role = Role.objects.get(name='Admin')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.viewer_no_pricing_role = Role.objects.create(
            name='Shartnoma kuzatuvchi',
            description='Faqat shartnomalarni ko‘rish (pricing.view yo‘q)',
            permissions=['contracts.view'],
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
            username='contract_admin',
            first_name='Admin',
            last_name='Bosh',
            password='password123',
            role=self.admin_role,
        )
        self.shartnomachi_b1 = User.objects.create_user(
            username='shartnomachi_b1',
            first_name='Aziz',
            last_name='Shartnomachi',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_1,
        )
        self.shartnomachi_b2 = User.objects.create_user(
            username='shartnomachi_b2',
            first_name='Dilshod',
            last_name='Samarqand',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_2,
        )
        self.viewer_b1 = User.objects.create_user(
            username='viewer_b1',
            password='password123',
            role=self.viewer_no_pricing_role,
            branch=self.branch_1,
        )

        self.category = Category.objects.create(name='Smartfonlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        # Serialized phone with 10,000,000 cash price
        self.phone = Product.objects.create(
            name='Samsung S25 Ultra',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='SMS-S25U',
            is_serialized=True,
        )
        # Non-serialized accessory
        self.earbuds = Product.objects.create(
            name='Galaxy Buds 3',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='GLX-B3',
            is_serialized=False,
        )

        create_movement(
            warehouse=self.wh_1,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('3'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('8000000.00'),
            serial_numbers=[
                'IMEI-900000000000001',
                'IMEI-900000000000002',
                'IMEI-900000000000003',
            ],
        )
        self.sn_1 = SerialNumber.objects.get(serial_number='IMEI-900000000000001')
        self.sn_2 = SerialNumber.objects.get(serial_number='IMEI-900000000000002')
        self.sn_3 = SerialNumber.objects.get(serial_number='IMEI-900000000000003')

        create_movement(
            warehouse=self.wh_1,
            product=self.earbuds,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('1000000.00'),
        )

        self.cash_price_type = PriceType.objects.get(code='CASH')
        set_product_price(
            product=self.phone,
            price_type=self.cash_price_type,
            price=Decimal('10000000.00'),
            user=self.admin_user,
        )
        set_product_price(
            product=self.earbuds,
            price_type=self.cash_price_type,
            price=Decimal('1500000.00'),
            user=self.admin_user,
        )

        self.tariff_3 = InstallmentTariff.objects.get(name='3 oylik')
        self.tariff_6 = InstallmentTariff.objects.get(name='6 oylik')
        self.tariff_12 = InstallmentTariff.objects.get(name='12 oylik')

        # Valid customer with passport
        self.customer_valid = Customer.objects.create(
            full_name='Alisher Navoiy',
            phone='+998901234567',
            passport_series_number='AA1234567',
            created_by=self.admin_user,
        )
        # Customer without passport
        self.customer_no_passport = Customer.objects.create(
            full_name='Pasportsiz Mijoz',
            phone='+998901111111',
            passport_series_number='',
            created_by=self.admin_user,
        )
        # Blacklisted customer (even with passport)
        self.customer_blacklisted = Customer.objects.create(
            full_name='Qora Mijoz',
            phone='+998902222222',
            passport_series_number='AB7654321',
            is_blacklisted=True,
            blacklist_reason='Avvalgi qarzdorlik',
            created_by=self.admin_user,
        )

    def _client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    # Test 1: Pasportsiz yoki qora ro‘yxatdagi mijozga shartnoma tuzishda 400 ValidationError
    def test_1_customer_without_passport_or_blacklisted_returns_400(self):
        client = self._client(self.shartnomachi_b1)

        # Without passport -> 400
        resp_no_pass = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_no_passport.id,
                'tariff': self.tariff_6.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'down_payment': '0.00',
            },
            format='json',
        )
        self.assertEqual(resp_no_pass.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('customer', resp_no_pass.data)

        # Blacklisted -> 400
        resp_bl = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_blacklisted.id,
                'tariff': self.tariff_6.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'down_payment': '0.00',
            },
            format='json',
        )
        self.assertEqual(resp_bl.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('customer', resp_bl.data)

        # Stock and serial untouched
        self.sn_1.refresh_from_db()
        self.assertEqual(self.sn_1.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('3'),
        )

    # Test 2: Formula, split down payment, schedule sum & dates, stock + IMEI SOLD
    def test_2_formula_split_down_payment_schedule_and_stock_deduction(self):
        client = self._client(self.shartnomachi_b1)
        c_date = date(2026, 6, 15)

        resp = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_6.id,
                'contract_date': c_date.isoformat(),
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'down_payment': '2400000.00',
                'down_payments': [
                    {'method': 'CASH', 'amount': '1400000.00'},
                    {'method': 'CARD', 'amount': '1000000.00', 'reference': 'UZCARD-01'},
                ],
                'guarantor_name': 'Karim Aka',
                'guarantor_phone': '+998909998877',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        data = resp.data

        self.assertTrue(data['contract_number'].startswith('CN-'))
        self.assertEqual(data['status'], Contract.Status.ACTIVE)
        self.assertEqual(Decimal(data['base_cash_amount']), Decimal('10000000.00'))
        self.assertEqual(Decimal(data['markup_amount']), Decimal('2400000.00'))
        self.assertEqual(Decimal(data['total_amount']), Decimal('12400000.00'))
        self.assertEqual(Decimal(data['down_payment']), Decimal('2400000.00'))
        self.assertEqual(Decimal(data['financed_amount']), Decimal('10000000.00'))
        self.assertEqual(Decimal(data['paid_amount']), Decimal('2400000.00'))
        self.assertEqual(Decimal(data['remaining_amount']), Decimal('10000000.00'))
        self.assertEqual(data['months_snapshot'], 6)
        self.assertEqual(Decimal(data['markup_percentage_snapshot']), Decimal('24.00'))

        # 6 schedule rows summing to EXACTLY 10,000,000, starting next month
        schedules = data['schedules']
        self.assertEqual(len(schedules), 6)
        self.assertEqual(
            sum(Decimal(s['planned_amount']) for s in schedules),
            Decimal('10000000.00'),
        )
        self.assertEqual(schedules[0]['due_date'], '2026-07-15')
        self.assertEqual(schedules[5]['due_date'], '2026-12-15')

        # 2 down payment records
        self.assertEqual(len(data['payments']), 2)
        self.assertTrue(
            all(p['kind'] == ContractPayment.PaymentKind.DOWN_PAYMENT for p in data['payments'])
        )

        # Stock & IMEI updated
        self.sn_1.refresh_from_db()
        self.assertEqual(self.sn_1.status, SerialNumber.Status.SOLD)
        self.assertIsNone(self.sn_1.warehouse)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('2'),
        )

        # total_cost visible to shartnomachi (has pricing.view), hidden for viewer_b1 (no pricing.view)
        self.assertIn('total_cost', data)
        self.assertEqual(Decimal(data['total_cost']), Decimal('8000000.00'))

        viewer_client = self._client(self.viewer_b1)
        viewer_detail = viewer_client.get(f"/api/contracts/{data['id']}/")
        self.assertEqual(viewer_detail.status_code, status.HTTP_200_OK)
        self.assertNotIn('total_cost', viewer_detail.data)
        self.assertNotIn('unit_cost', viewer_detail.data['items'][0])

        # Branch isolation: branch_2 shartnomachi cannot see branch_1 contract
        b2_client = self._client(self.shartnomachi_b2)
        self.assertEqual(
            b2_client.get(f"/api/contracts/{data['id']}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # DELETE is 405
        admin_client = self._client(self.admin_user)
        self.assertEqual(
            admin_client.delete(f"/api/contracts/{data['id']}/").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            admin_client.delete(f'/api/contracts/tariffs/{self.tariff_6.id}/').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    # Test 3: 31-kun sana siljishi testi
    def test_3_month_end_date_shifting_jan_31(self):
        self.assertEqual(add_months(date(2026, 1, 31), 1), date(2026, 2, 28))
        self.assertEqual(add_months(date(2026, 1, 31), 2), date(2026, 3, 31))
        self.assertEqual(add_months(date(2026, 1, 31), 3), date(2026, 4, 30))

        client = self._client(self.shartnomachi_b1)
        resp = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'contract_date': '2026-01-31',
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '0.00',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        due_dates = [s['due_date'] for s in resp.data['schedules']]
        self.assertEqual(due_dates, ['2026-02-28', '2026-03-31', '2026-04-30'])

    # Test 4: Boshlang‘ich to‘lovsiz (0) muvaffaqiyatli; down_payment >= total_amount -> 400
    def test_4_zero_down_payment_ok_and_excessive_down_payment_400(self):
        client = self._client(self.shartnomachi_b1)

        # 0 down payment succeeds
        resp_ok = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '0.00',
                'down_payments': [],
            },
            format='json',
        )
        self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
        # 1,500,000 * 1.12 = 1,680,000
        self.assertEqual(Decimal(resp_ok.data['total_amount']), Decimal('1680000.00'))
        self.assertEqual(Decimal(resp_ok.data['down_payment']), Decimal('0.00'))
        self.assertEqual(Decimal(resp_ok.data['financed_amount']), Decimal('1680000.00'))
        self.assertEqual(Decimal(resp_ok.data['paid_amount']), Decimal('0.00'))
        self.assertEqual(len(resp_ok.data['payments']), 0)

        # down_payment == total_amount -> 400
        resp_eq = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '1680000.00',
                'down_payments': [{'method': 'CASH', 'amount': '1680000.00'}],
            },
            format='json',
        )
        self.assertEqual(resp_eq.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('down_payment', resp_eq.data)

        # down_payment > total_amount -> 400
        resp_gt = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '2000000.00',
                'down_payments': [{'method': 'CASH', 'amount': '2000000.00'}],
            },
            format='json',
        )
        self.assertEqual(resp_gt.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('down_payment', resp_gt.data)

    # Test 5: FIFO to‘lov va to‘liq yopish + ortiqcha to‘lovda 400
    def test_5_fifo_payment_allocation_completion_and_overpayment_400(self):
        client = self._client(self.shartnomachi_b1)

        # 1,500,000 + 12% = 1,680,000 across 3 months -> 560,000 each
        create_resp = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '0.00',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        contract_id = create_resp.data['id']
        self.assertEqual(
            [Decimal(s['planned_amount']) for s in create_resp.data['schedules']],
            [Decimal('560000.00'), Decimal('560000.00'), Decimal('560000.00')],
        )

        # Pay 700,000 (split: 500,000 CASH + 200,000 CARD) -> 1st PAID (560k), 2nd PARTIAL (140k)
        pay_1 = client.post(
            f'/api/contracts/{contract_id}/pay/',
            {
                'payments': [
                    {'method': 'CASH', 'amount': '500000.00'},
                    {'method': 'CARD', 'amount': '200000.00', 'reference': 'HUMO-1'},
                ],
                'note': '1-to‘lov',
            },
            format='json',
        )
        self.assertEqual(pay_1.status_code, status.HTTP_200_OK)
        self.assertEqual(pay_1.data['status'], Contract.Status.ACTIVE)
        self.assertEqual(Decimal(pay_1.data['paid_amount']), Decimal('700000.00'))
        self.assertEqual(Decimal(pay_1.data['remaining_amount']), Decimal('980000.00'))

        s1, s2, s3 = pay_1.data['schedules']
        self.assertEqual(s1['status'], PaymentSchedule.Status.PAID)
        self.assertEqual(Decimal(s1['paid_amount']), Decimal('560000.00'))
        self.assertIsNotNone(s1['paid_at'])
        self.assertEqual(s2['status'], PaymentSchedule.Status.PARTIAL)
        self.assertEqual(Decimal(s2['paid_amount']), Decimal('140000.00'))
        self.assertEqual(s3['status'], PaymentSchedule.Status.PENDING)
        self.assertEqual(Decimal(s3['paid_amount']), Decimal('0.00'))

        # Overpayment (> remaining 980,000) -> 400
        overpay = client.post(
            f'/api/contracts/{contract_id}/pay/',
            {
                'payments': [{'method': 'CASH', 'amount': '980001.00'}],
            },
            format='json',
        )
        self.assertEqual(overpay.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('payments', overpay.data)

        # Pay exact remaining 980,000 -> COMPLETED
        pay_2 = client.post(
            f'/api/contracts/{contract_id}/pay/',
            {
                'payments': [{'method': 'TRANSFER', 'amount': '980000.00', 'reference': 'PAYME-99'}],
                'note': 'To‘liq yopish',
            },
            format='json',
        )
        self.assertEqual(pay_2.status_code, status.HTTP_200_OK)
        self.assertEqual(pay_2.data['status'], Contract.Status.COMPLETED)
        self.assertIsNotNone(pay_2.data['completed_at'])
        self.assertEqual(Decimal(pay_2.data['remaining_amount']), Decimal('0.00'))
        self.assertTrue(
            all(s['status'] == PaymentSchedule.Status.PAID for s in pay_2.data['schedules'])
        )

    # Test 6: Penya yo‘qligi va kechikish hisobi (is_overdue, overdue_days, summary, overdue_only)
    def test_6_no_penalties_and_overdue_tracking(self):
        client = self._client(self.shartnomachi_b1)
        past_date = timezone.localdate() - timedelta(days=45)

        resp = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_3.id,
                'contract_date': past_date.isoformat(),
                'items': [{'product': self.earbuds.id, 'quantity': '1'}],
                'down_payment': '0.00',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        contract_id = resp.data['id']
        original_total = Decimal(resp.data['total_amount'])
        original_remaining = Decimal(resp.data['remaining_amount'])

        detail = client.get(f'/api/contracts/{contract_id}/')
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertTrue(detail.data['is_overdue'])
        self.assertGreater(detail.data['overdue_days'], 0)
        self.assertGreater(Decimal(detail.data['overdue_amount']), Decimal('0.00'))

        # ZERO penalty: total_amount and remaining_amount are strictly unchanged
        self.assertEqual(Decimal(detail.data['total_amount']), original_total)
        self.assertEqual(Decimal(detail.data['remaining_amount']), original_remaining)

        # overdue_only=true filter & summary endpoint
        overdue_list = client.get('/api/contracts/?overdue_only=true')
        self.assertEqual(overdue_list.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [c['id'] for c in overdue_list.data['results']],
            [contract_id],
        )

        summary = client.get('/api/contracts/summary/')
        self.assertEqual(summary.status_code, status.HTTP_200_OK)
        self.assertEqual(summary.data['active_count'], 1)
        self.assertEqual(summary.data['overdue_count'], 1)
        self.assertEqual(Decimal(summary.data['total_remaining_amount']), original_remaining)
        self.assertEqual(
            Decimal(summary.data['total_overdue_amount']),
            Decimal(detail.data['overdue_amount']),
        )

    # Test 7: Bekor qilish (cancel) — IMEI IN_STOCK ga qaytadi, REFUND yozuvi, CANCELLED
    def test_7_cancel_contract_returns_imei_and_creates_refund(self):
        shartnomachi_client = self._client(self.shartnomachi_b1)
        admin_client = self._client(self.admin_user)

        create_resp = shartnomachi_client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': self.customer_valid.id,
                'tariff': self.tariff_6.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_2.id],
                    }
                ],
                'down_payment': '2000000.00',
                'down_payments': [{'method': 'CASH', 'amount': '2000000.00'}],
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        contract_id = create_resp.data['id']

        self.sn_2.refresh_from_db()
        self.assertEqual(self.sn_2.status, SerialNumber.Status.SOLD)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('2'),
        )

        # Shartnomachi does NOT have contracts.cancel -> 403
        forbidden_cancel = shartnomachi_client.post(
            f'/api/contracts/{contract_id}/cancel/',
            {'reason': 'Mijoz rad etdi'},
            format='json',
        )
        self.assertEqual(forbidden_cancel.status_code, status.HTTP_403_FORBIDDEN)

        # Admin cancels contract -> returns IMEI to IN_STOCK, creates REFUND payment, status CANCELLED
        from finance.models import CashTransaction, PaymentMethod
        from finance.services import record_cash_transaction

        record_cash_transaction(
            branch=self.branch_1,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CARD,
            amount=Decimal('5000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Test karta qoldig‘i',
        )
        cancel_resp = admin_client.post(
            f'/api/contracts/{contract_id}/cancel/',
            {
                'reason': 'Mijoz shartnomani bekor qilishni so‘radi',
                'refund_amount': '1800000.00',
                'refund_method': 'CARD',
            },
            format='json',
        )
        self.assertEqual(cancel_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_resp.data['status'], Contract.Status.CANCELLED)
        self.assertEqual(
            cancel_resp.data['cancel_reason'],
            'Mijoz shartnomani bekor qilishni so‘radi',
        )
        self.assertIsNotNone(cancel_resp.data['cancelled_by'])
        self.assertIsNotNone(cancel_resp.data['cancelled_at'])

        # IMEI back to IN_STOCK in original warehouse & stock restored to 3
        self.sn_2.refresh_from_db()
        self.assertEqual(self.sn_2.status, SerialNumber.Status.IN_STOCK)
        self.assertEqual(self.sn_2.warehouse_id, self.wh_1.id)
        self.assertEqual(
            Stock.objects.get(warehouse=self.wh_1, product=self.phone).quantity,
            Decimal('3'),
        )
        self.assertTrue(
            ContractItemSerial.objects.get(serial_number=self.sn_2).is_returned
        )

        # REFUND payment created
        refund_payments = [
            p
            for p in cancel_resp.data['payments']
            if p['kind'] == ContractPayment.PaymentKind.REFUND
        ]
        self.assertEqual(len(refund_payments), 1)
        self.assertEqual(Decimal(refund_payments[0]['amount']), Decimal('1800000.00'))
        self.assertEqual(refund_payments[0]['method'], ContractPayment.PaymentMethod.CARD)

    # Extra unit test for calculate_schedule_amounts edge cases
    def test_8_calculate_schedule_amounts_exact_sum(self):
        amounts = calculate_schedule_amounts(Decimal('10000000.00'), 6)
        self.assertEqual(len(amounts), 6)
        self.assertEqual(sum(amounts), Decimal('10000000.00'))
        self.assertEqual(amounts[:5], [Decimal('1666000.00')] * 5)
        self.assertEqual(amounts[5], Decimal('1670000.00'))

        # Small amount fallback
        small = calculate_schedule_amounts(Decimal('2500.00'), 6)
        self.assertEqual(len(small), 6)
        self.assertEqual(sum(small), Decimal('2500.00'))
        self.assertTrue(all(a > Decimal('0') for a in small))

        # 1 month
        single = calculate_schedule_amounts(Decimal('550000.00'), 1)
        self.assertEqual(single, [Decimal('550000.00')])

    def test_9_contract_detail_returns_all_print_fields_and_customer_details(self):
        full_customer = Customer.objects.create(
            full_name='Bobur Mirzo',
            phone='+998909876543',
            extra_phone='+998901239988',
            passport_series_number='AD7654321',
            pinfl='31505900120034',
            address='Toshkent sh., Yunusobod 4-mavze, 12-uy',
            workplace='Artel MChJ',
            created_by=self.admin_user,
        )
        client = self._client(self.shartnomachi_b1)
        create_resp = client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_1.id,
                'customer': full_customer.id,
                'tariff': self.tariff_6.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_3.id],
                    }
                ],
                'down_payment': '2000000.00',
                'down_payments': [
                    {'method': 'CASH', 'amount': '2000000.00', 'reference': 'DP-01'}
                ],
                'guarantor_name': 'Rustam Kafil',
                'guarantor_phone': '+998905556677',
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        contract_id = create_resp.data['id']

        detail_resp = client.get(f'/api/contracts/{contract_id}/')
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        data = detail_resp.data

        for key in (
            'contract_number',
            'contract_date',
            'status',
            'branch_name',
            'warehouse_name',
            'created_by_name',
            'customer_name',
            'customer_phone',
            'customer_extra_phone',
            'customer_passport',
            'customer_pinfl',
            'customer_address',
            'customer_workplace',
            'tariff_name',
            'months_snapshot',
            'markup_percentage_snapshot',
            'base_cash_amount',
            'markup_amount',
            'total_amount',
            'down_payment',
            'financed_amount',
            'paid_amount',
            'remaining_amount',
            'guarantor_name',
            'guarantor_phone',
            'next_due_date',
            'next_due_amount',
            'items',
            'schedules',
            'payments',
        ):
            self.assertIn(key, data)

        self.assertEqual(data['customer_passport'], 'AD7654321')
        self.assertEqual(data['customer_pinfl'], '31505900120034')
        self.assertEqual(
            data['customer_address'], 'Toshkent sh., Yunusobod 4-mavze, 12-uy'
        )
        self.assertEqual(data['customer_workplace'], 'Artel MChJ')
        self.assertEqual(data['customer_extra_phone'], '+998901239988')
        self.assertEqual(data['guarantor_name'], 'Rustam Kafil')
        self.assertEqual(data['guarantor_phone'], '+998905556677')
        self.assertEqual(data['items'][0]['serial_numbers'], ['IMEI-900000000000003'])
        self.assertEqual(len(data['schedules']), 6)
        self.assertEqual(len(data['payments']), 1)
        for p_key in (
            'id',
            'kind',
            'method',
            'amount',
            'reference',
            'note',
            'created_at',
            'created_by_name',
        ):
            self.assertIn(p_key, data['payments'][0])
