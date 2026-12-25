from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from contracts.models import Contract, InstallmentTariff
from customers.models import Customer
from finance.models import (
    Cashbox,
    CashTransaction,
    Encashment,
    Expense,
    ExpenseCategory,
    PaymentMethod,
)
from finance.services import record_cash_transaction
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
from pricing.models import PriceType
from pricing.services import set_product_price
from sales.models import CashSale

User = get_user_model()


class FinanceModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')
        call_command('seed_installment_tariffs')

        self.admin_role = Role.objects.get(name='Admin')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.buxgalter_role = Role.objects.get(name='Buxgalter')

        self.branch_main = Branch.objects.create(
            name='Asosiy filial', address='Farg‘ona markaz'
        )
        self.branch_quvasoy = Branch.objects.create(
            name='Quvasoy', address='Quvasoy shahri'
        )

        self.wh_main = Warehouse.objects.create(
            branch=self.branch_main,
            name='Asosiy do‘kon',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )
        self.wh_quvasoy = Warehouse.objects.create(
            branch=self.branch_quvasoy,
            name='Quvasoy do‘kon',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )

        call_command('seed_finance')

        self.admin_user = User.objects.create_user(
            username='fin_admin',
            first_name='Admin',
            last_name='Bosh',
            password='password123',
            role=self.admin_role,
        )
        self.buxgalter_user = User.objects.create_user(
            username='fin_buxgalter',
            first_name='Madina',
            last_name='Buxgalter',
            password='password123',
            role=self.buxgalter_role,
        )
        self.shartnomachi_main = User.objects.create_user(
            username='fin_shartnomachi_main',
            first_name='Jasur',
            last_name='Asosiy',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_main,
        )
        self.shartnomachi_quvasoy = User.objects.create_user(
            username='fin_shartnomachi_quvasoy',
            first_name='Bobur',
            last_name='Quvasoy',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_quvasoy,
        )

        self.category = Category.objects.create(name='Smartfonlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        self.phone = Product.objects.create(
            name='iPhone 16',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='IPH-16',
            is_serialized=True,
        )
        self.accessory = Product.objects.create(
            name='AirPods Pro',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='ARP-PRO',
            is_serialized=False,
        )

        create_movement(
            warehouse=self.wh_main,
            product=self.phone,
            unit=self.unit_pcs,
            quantity=Decimal('3'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('8000000.00'),
            serial_numbers=[
                'FIN-IMEI-0001',
                'FIN-IMEI-0002',
                'FIN-IMEI-0003',
            ],
        )
        self.sn_1 = SerialNumber.objects.get(serial_number='FIN-IMEI-0001')
        self.sn_2 = SerialNumber.objects.get(serial_number='FIN-IMEI-0002')
        self.sn_3 = SerialNumber.objects.get(serial_number='FIN-IMEI-0003')

        create_movement(
            warehouse=self.wh_main,
            product=self.accessory,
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
            product=self.accessory,
            price_type=self.cash_price_type,
            price=Decimal('1500000.00'),
            user=self.admin_user,
        )

        self.customer = Customer.objects.create(
            full_name='Mijoz Abdulla',
            phone='+998901234567',
            passport_series_number='AA1234567',
            created_by=self.admin_user,
        )
        self.tariff_3 = InstallmentTariff.objects.get(name='3 oylik')
        self.exp_cat_rent = ExpenseCategory.objects.get(name='Ijara')
        self.exp_cat_office = ExpenseCategory.objects.get(name='Tushlik va ofis')

    def _client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    # Test 1: Naqd savdo (Naqd + Karta split) va PENDING_DISCOUNT -> Admin approve
    def test_1_cash_sale_split_payment_and_pending_discount_approval(self):
        seller_client = self._client(self.shartnomachi_main)
        admin_client = self._client(self.admin_user)

        # A) Immediate COMPLETED split payment: 2x accessory = 3,000,000 (2M CASH + 1M CARD)
        resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_main.id,
                'items': [{'product': self.accessory.id, 'quantity': '2'}],
                'payments': [
                    {'method': 'CASH', 'amount': '2000000.00'},
                    {'method': 'CARD', 'amount': '1000000.00', 'reference': 'TERM-77'},
                ],
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['status'], CashSale.Status.COMPLETED)

        cashbox = Cashbox.objects.get(branch=self.branch_main)
        self.assertEqual(cashbox.cash_balance, Decimal('2000000.00'))
        self.assertEqual(cashbox.card_balance, Decimal('1000000.00'))
        self.assertEqual(cashbox.transfer_balance, Decimal('0.00'))
        self.assertEqual(cashbox.total_balance, Decimal('3000000.00'))

        # B) Seller requests discount -> PENDING_DISCOUNT -> MUST NOT enter cashbox yet
        pending_resp = seller_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_main.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_1.id],
                    }
                ],
                'discount_amount': '500000.00',
                'discount_reason': 'Doimiy mijoz',
                'payments': [
                    {'method': 'CASH', 'amount': '5500000.00'},
                    {'method': 'TRANSFER', 'amount': '4000000.00', 'reference': 'CLICK-1'},
                ],
            },
            format='json',
        )
        self.assertEqual(pending_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pending_resp.data['status'], CashSale.Status.PENDING_DISCOUNT)
        sale_pending_id = pending_resp.data['id']

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.cash_balance, Decimal('2000000.00'))
        self.assertEqual(cashbox.transfer_balance, Decimal('0.00'))
        self.assertFalse(
            CashTransaction.objects.filter(cash_sale_id=sale_pending_id).exists()
        )

        # C) Admin approves discount -> COMPLETED -> cashbox updated
        approve_resp = admin_client.post(
            f'/api/sales/cash-sales/{sale_pending_id}/approve-discount/',
            {},
            format='json',
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_resp.data['status'], CashSale.Status.COMPLETED)

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.cash_balance, Decimal('7500000.00'))
        self.assertEqual(cashbox.card_balance, Decimal('1000000.00'))
        self.assertEqual(cashbox.transfer_balance, Decimal('4000000.00'))

    # Test 2: Shartnoma boshlang‘ich to‘lovi, oylik to‘lov va bekor qilish (REFUND)
    def test_2_contract_down_payment_installment_and_cancel_refund(self):
        seller_client = self._client(self.shartnomachi_main)
        admin_client = self._client(self.admin_user)

        # Create contract with down payment 2,000,000 (1.5M CASH + 0.5M CARD)
        create_resp = seller_client.post(
            '/api/contracts/',
            {
                'warehouse': self.wh_main.id,
                'customer': self.customer.id,
                'tariff': self.tariff_3.id,
                'items': [
                    {
                        'product': self.phone.id,
                        'quantity': '1',
                        'serial_ids': [self.sn_2.id],
                    }
                ],
                'down_payment': '2000000.00',
                'down_payments': [
                    {'method': 'CASH', 'amount': '1500000.00'},
                    {'method': 'CARD', 'amount': '500000.00', 'reference': 'UZC-1'},
                ],
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        contract_id = create_resp.data['id']

        cashbox = Cashbox.objects.get(branch=self.branch_main)
        self.assertEqual(cashbox.cash_balance, Decimal('1500000.00'))
        self.assertEqual(cashbox.card_balance, Decimal('500000.00'))

        # Accept monthly installment payment: 1,000,000 TRANSFER
        pay_resp = seller_client.post(
            f'/api/contracts/{contract_id}/pay/',
            {
                'payments': [
                    {'method': 'TRANSFER', 'amount': '1000000.00', 'reference': 'PAYME-2'}
                ],
                'note': '1-oy to‘lovi',
            },
            format='json',
        )
        self.assertEqual(pay_resp.status_code, status.HTTP_200_OK)

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.transfer_balance, Decimal('1000000.00'))
        self.assertTrue(
            CashTransaction.objects.filter(
                contract_id=contract_id,
                source_type=CashTransaction.SourceType.CONTRACT_INSTALLMENT,
            ).exists()
        )

        # Cancel contract with refund 1,200,000 CASH -> deducted from cash_balance
        cancel_resp = admin_client.post(
            f'/api/contracts/{contract_id}/cancel/',
            {
                'reason': 'Mijoz so‘rovi bilan',
                'refund_amount': '1200000.00',
                'refund_method': 'CASH',
            },
            format='json',
        )
        self.assertEqual(cancel_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_resp.data['status'], Contract.Status.CANCELLED)

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.cash_balance, Decimal('300000.00'))
        self.assertTrue(
            CashTransaction.objects.filter(
                contract_id=contract_id,
                source_type=CashTransaction.SourceType.CONTRACT_REFUND,
                direction=CashTransaction.Direction.OUT,
                amount=Decimal('1200000.00'),
            ).exists()
        )

    # Test 3: Xarajat yaratish, yetarli mablag‘ yo‘q -> 400, bekor qilishda pul qaytishi
    def test_3_expense_create_insufficient_balance_and_cancel_refund(self):
        seller_client = self._client(self.shartnomachi_main)
        buxgalter_client = self._client(self.buxgalter_user)

        # Seed 500,000 CASH into main branch cashbox
        record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('500000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Boshlang‘ich qoldiq',
        )

        # Expense > balance (600,000 > 500,000) -> 400 ValidationError
        resp_fail = seller_client.post(
            '/api/finance/expenses/',
            {
                'category': self.exp_cat_rent.id,
                'method': 'CASH',
                'amount': '600000.00',
                'description': 'Ijara to‘lovi',
            },
            format='json',
        )
        self.assertEqual(resp_fail.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Expense.objects.count(), 0)

        # Valid expense 300,000 CASH -> succeeds, cash_balance 500k -> 200k
        resp_ok = seller_client.post(
            '/api/finance/expenses/',
            {
                'category': self.exp_cat_office.id,
                'method': 'CASH',
                'amount': '300000.00',
                'description': 'Ofis uchun tushlik va qog‘oz',
            },
            format='json',
        )
        self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
        expense_id = resp_ok.data['id']
        self.assertTrue(resp_ok.data['expense_number'].startswith('EXP-'))

        cashbox = Cashbox.objects.get(branch=self.branch_main)
        self.assertEqual(cashbox.cash_balance, Decimal('200000.00'))

        # Summary endpoint reflects active expense
        summary_resp = buxgalter_client.get(
            f'/api/finance/expenses/summary/?branch={self.branch_main.id}'
        )
        self.assertEqual(summary_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(summary_resp.data['today_total']), Decimal('300000.00'))
        self.assertEqual(Decimal(summary_resp.data['month_total']), Decimal('300000.00'))
        self.assertEqual(
            summary_resp.data['by_category'][0]['category_name'],
            self.exp_cat_office.name,
        )

        # Shartnomachi cannot cancel expense -> 403
        resp_forbid = seller_client.post(
            f'/api/finance/expenses/{expense_id}/cancel/',
            {'reason': 'Xato'},
            format='json',
        )
        self.assertEqual(resp_forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Buxgalter cancels expense -> status CANCELLED, 300k returned -> cash_balance 500k
        cancel_resp = buxgalter_client.post(
            f'/api/finance/expenses/{expense_id}/cancel/',
            {'reason': 'Noto‘g‘ri kiritilgan'},
            format='json',
        )
        self.assertEqual(cancel_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_resp.data['status'], Expense.Status.CANCELLED)

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.cash_balance, Decimal('500000.00'))
        self.assertTrue(
            CashTransaction.objects.filter(
                expense_id=expense_id,
                source_type=CashTransaction.SourceType.EXPENSE_CANCEL,
                direction=CashTransaction.Direction.IN,
                amount=Decimal('300000.00'),
            ).exists()
        )

    # Test 4: Inkassatsiya 2-bosqichli oqimi
    def test_4_encashment_two_step_workflow(self):
        seller_client = self._client(self.shartnomachi_main)
        buxgalter_client = self._client(self.buxgalter_user)

        record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('2000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Savdo tushumi',
        )

        # Shartnomachi sends encashment 1,200,000 -> PENDING, balance unchanged!
        enc_resp = seller_client.post(
            '/api/finance/encashments/',
            {
                'method': 'CASH',
                'amount': '1200000.00',
                'note': 'Kunlik inkassatsiya',
            },
            format='json',
        )
        self.assertEqual(enc_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(enc_resp.data['status'], Encashment.Status.PENDING)
        enc_id = enc_resp.data['id']

        cashbox = Cashbox.objects.get(branch=self.branch_main)
        self.assertEqual(cashbox.cash_balance, Decimal('2000000.00'))

        # Cashbox API shows pending_encashment_cash = 1,200,000
        cb_resp = seller_client.get('/api/finance/cashboxes/')
        self.assertEqual(cb_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            Decimal(cb_resp.data[0]['pending_encashment_cash']),
            Decimal('1200000.00'),
        )

        # Shartnomachi CANNOT confirm own encashment -> 403
        self_confirm = seller_client.post(
            f'/api/finance/encashments/{enc_id}/confirm/',
            {},
            format='json',
        )
        self.assertEqual(self_confirm.status_code, status.HTTP_403_FORBIDDEN)

        # Buxgalter confirms -> CONFIRMED, balance deducted to 800,000
        confirm_resp = buxgalter_client.post(
            f'/api/finance/encashments/{enc_id}/confirm/',
            {},
            format='json',
        )
        self.assertEqual(confirm_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(confirm_resp.data['status'], Encashment.Status.CONFIRMED)
        self.assertEqual(confirm_resp.data['confirmed_by'], self.buxgalter_user.id)

        cashbox.refresh_from_db()
        self.assertEqual(cashbox.cash_balance, Decimal('800000.00'))
        self.assertTrue(
            CashTransaction.objects.filter(
                encashment_id=enc_id,
                source_type=CashTransaction.SourceType.ENCASHMENT,
                direction=CashTransaction.Direction.OUT,
                amount=Decimal('1200000.00'),
            ).exists()
        )

    # Test 5: Inkassatsiya double-spend himoyasi
    def test_5_encashment_double_spend_protection(self):
        seller_client = self._client(self.shartnomachi_main)

        record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('1000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Kirim 1M',
        )

        # First PENDING encashment: 700,000 -> OK
        r1 = seller_client.post(
            '/api/finance/encashments/',
            {'method': 'CASH', 'amount': '700000.00', 'note': '1-inkassatsiya'},
            format='json',
        )
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)

        # Second encashment: 500,000 (available is only 300,000) -> 400
        r2 = seller_client.post(
            '/api/finance/encashments/',
            {'method': 'CASH', 'amount': '500000.00', 'note': '2-inkassatsiya'},
            format='json',
        )
        self.assertEqual(r2.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('amount', r2.data)

        # Third encashment: 300,000 (exact remaining available) -> OK
        r3 = seller_client.post(
            '/api/finance/encashments/',
            {'method': 'CASH', 'amount': '300000.00', 'note': 'Qoldiq 300k'},
            format='json',
        )
        self.assertEqual(r3.status_code, status.HTTP_201_CREATED)

    # Test 6: Inkassatsiya reject qilinganda REJECTED va kassa balansiga tegilmaydi
    def test_6_encashment_reject_keeps_cashbox_unchanged(self):
        seller_client = self._client(self.shartnomachi_main)
        buxgalter_client = self._client(self.buxgalter_user)

        record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CARD,
            amount=Decimal('1500000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Karta kirim',
        )

        enc_resp = seller_client.post(
            '/api/finance/encashments/',
            {'method': 'CARD', 'amount': '1000000.00'},
            format='json',
        )
        self.assertEqual(enc_resp.status_code, status.HTTP_201_CREATED)
        enc_id = enc_resp.data['id']

        # Missing reason -> 400
        bad_reject = buxgalter_client.post(
            f'/api/finance/encashments/{enc_id}/reject/',
            {'reason': ''},
            format='json',
        )
        self.assertEqual(bad_reject.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid reject -> REJECTED, card_balance still 1,500,000
        reject_resp = buxgalter_client.post(
            f'/api/finance/encashments/{enc_id}/reject/',
            {'reason': 'Summa mos kelmadi'},
            format='json',
        )
        self.assertEqual(reject_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(reject_resp.data['status'], Encashment.Status.REJECTED)
        self.assertEqual(reject_resp.data['rejection_reason'], 'Summa mos kelmadi')

        cashbox = Cashbox.objects.get(branch=self.branch_main)
        self.assertEqual(cashbox.card_balance, Decimal('1500000.00'))
        self.assertFalse(
            CashTransaction.objects.filter(encashment_id=enc_id).exists()
        )

    # Test 7: Filial izolyatsiyasi (Quvasoy vs Asosiy filial; Buxgalter barchasini ko‘radi)
    def test_7_branch_isolation_and_buxgalter_multi_branch_access(self):
        main_client = self._client(self.shartnomachi_main)
        quvasoy_client = self._client(self.shartnomachi_quvasoy)
        buxgalter_client = self._client(self.buxgalter_user)

        # Seed money in both branches
        record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('3000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Asosiy kirim',
        )
        record_cash_transaction(
            branch=self.branch_quvasoy,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('1000000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Quvasoy kirim',
        )

        # Main branch creates expense & encashment
        exp_main = main_client.post(
            '/api/finance/expenses/',
            {
                'category': self.exp_cat_rent.id,
                'method': 'CASH',
                'amount': '400000.00',
                'description': 'Asosiy filial ijarasi',
            },
            format='json',
        )
        self.assertEqual(exp_main.status_code, status.HTTP_201_CREATED)

        enc_quvasoy = quvasoy_client.post(
            '/api/finance/encashments/',
            {'method': 'CASH', 'amount': '500000.00', 'note': 'Quvasoy tushum'},
            format='json',
        )
        self.assertEqual(enc_quvasoy.status_code, status.HTTP_201_CREATED)
        enc_q_id = enc_quvasoy.data['id']

        # Quvasoy user sees ONLY Quvasoy cashbox, NOT Asosiy filial
        q_cashboxes = quvasoy_client.get('/api/finance/cashboxes/')
        self.assertEqual(q_cashboxes.status_code, status.HTTP_200_OK)
        self.assertEqual(len(q_cashboxes.data), 1)
        self.assertEqual(q_cashboxes.data[0]['branch'], self.branch_quvasoy.id)

        # Quvasoy user sees 0 expenses (Asosiy filial's expense is hidden)
        q_expenses = quvasoy_client.get('/api/finance/expenses/')
        self.assertEqual(q_expenses.status_code, status.HTTP_200_OK)
        self.assertEqual(q_expenses.data['count'], 0)
        self.assertEqual(
            quvasoy_client.get(f"/api/finance/expenses/{exp_main.data['id']}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Buxgalter sees BOTH branches' cashboxes & expenses and can confirm Quvasoy encashment
        b_cashboxes = buxgalter_client.get('/api/finance/cashboxes/')
        self.assertEqual(b_cashboxes.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {cb['branch'] for cb in b_cashboxes.data},
            {self.branch_main.id, self.branch_quvasoy.id},
        )

        b_expenses = buxgalter_client.get('/api/finance/expenses/')
        self.assertEqual(b_expenses.status_code, status.HTTP_200_OK)
        self.assertEqual(b_expenses.data['count'], 1)

        confirm_q = buxgalter_client.post(
            f'/api/finance/encashments/{enc_q_id}/confirm/',
            {},
            format='json',
        )
        self.assertEqual(confirm_q.status_code, status.HTTP_200_OK)
        self.assertEqual(confirm_q.data['status'], Encashment.Status.CONFIRMED)
        self.assertEqual(
            Cashbox.objects.get(branch=self.branch_quvasoy).cash_balance,
            Decimal('500000.00'),
        )

    # Test 8: DELETE -> 405 & sync_existing_cash_transactions idempotency
    def test_8_delete_disabled_405_and_sync_command_idempotent(self):
        admin_client = self._client(self.admin_user)

        tx = record_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('500000.00'),
            source_type=CashTransaction.SourceType.MANUAL_IN,
            user=self.admin_user,
            description='Kirim',
        )
        exp = admin_client.post(
            '/api/finance/expenses/',
            {
                'branch': self.branch_main.id,
                'category': self.exp_cat_office.id,
                'method': 'CASH',
                'amount': '100000.00',
                'description': 'Qog‘oz',
            },
            format='json',
        )
        enc = admin_client.post(
            '/api/finance/encashments/',
            {
                'branch': self.branch_main.id,
                'method': 'CASH',
                'amount': '100000.00',
            },
            format='json',
        )

        self.assertEqual(
            admin_client.delete(f'/api/finance/transactions/{tx.id}/').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            admin_client.delete(f"/api/finance/expenses/{exp.data['id']}/").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            admin_client.delete(f"/api/finance/encashments/{enc.data['id']}/").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            admin_client.delete(
                f'/api/finance/expense-categories/{self.exp_cat_office.id}/'
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

        # Create a completed cash sale, then run sync_existing_cash_transactions twice -> no duplicates
        sale_resp = admin_client.post(
            '/api/sales/cash-sales/',
            {
                'warehouse': self.wh_main.id,
                'items': [{'product': self.accessory.id, 'quantity': '1'}],
                'payments': [{'method': 'CASH', 'amount': '1500000.00'}],
            },
            format='json',
        )
        self.assertEqual(sale_resp.status_code, status.HTTP_201_CREATED)

        tx_count_before = CashTransaction.objects.count()
        cash_before = Cashbox.objects.get(branch=self.branch_main).cash_balance

        call_command('sync_existing_cash_transactions')
        call_command('sync_existing_cash_transactions')

        self.assertEqual(CashTransaction.objects.count(), tx_count_before)
        self.assertEqual(
            Cashbox.objects.get(branch=self.branch_main).cash_balance,
            cash_before,
        )
