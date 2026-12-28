from datetime import timedelta
from decimal import Decimal
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from contracts.models import Contract, InstallmentTariff, PaymentSchedule
from contracts.services import create_contract
from customers.models import Customer
from finance.models import ExpenseCategory, PaymentMethod
from finance.services import (
    confirm_encashment,
    create_encashment,
    create_expense,
)
from inventory.models import (
    Branch,
    Category,
    Product,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from inventory.services import create_movement
from pricing.models import PriceType
from pricing.services import set_product_price
from sales.services import create_cash_sale

User = get_user_model()

XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'


class ReportsModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')
        call_command('seed_installment_tariffs')
        call_command('seed_finance')

        self.admin_role = Role.objects.get(name='Admin')
        self.buxgalter_role = Role.objects.get(name='Buxgalter')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.omborchi_role = Role.objects.get(name='Omborchi')

        self.branch_main = Branch.objects.create(
            name='Asosiy filial', address='Farg‘ona markaz'
        )
        self.branch_quvasoy = Branch.objects.create(
            name='Quvasoy', address='Quvasoy shahri'
        )

        self.wh_main = Warehouse.objects.create(
            branch=self.branch_main,
            name='Asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )
        self.wh_quvasoy = Warehouse.objects.create(
            branch=self.branch_quvasoy,
            name='Quvasoy ombor',
            warehouse_type=Warehouse.WarehouseType.SHOWROOM,
        )

        self.admin_user = User.objects.create_user(
            username='rep_admin',
            first_name='Aziz',
            last_name='Adminov',
            password='password123',
            role=self.admin_role,
        )
        self.buxgalter_user = User.objects.create_user(
            username='rep_buxgalter',
            first_name='Madina',
            last_name='Buxgalter',
            password='password123',
            role=self.buxgalter_role,
        )
        self.shartnomachi_main = User.objects.create_user(
            username='rep_shartnomachi_main',
            first_name='Jasur',
            last_name='Asosiy',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_main,
        )
        self.shartnomachi_quvasoy = User.objects.create_user(
            username='rep_shartnomachi_quvasoy',
            first_name='Bobur',
            last_name='Quvasoy',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_quvasoy,
        )
        self.omborchi_main = User.objects.create_user(
            username='rep_omborchi_main',
            first_name='Sardor',
            last_name='Omborchi',
            password='password123',
            role=self.omborchi_role,
            branch=self.branch_main,
        )
        self.branchless_shartnomachi = User.objects.create_user(
            username='rep_branchless',
            first_name='NoBranch',
            last_name='User',
            password='password123',
            role=self.shartnomachi_role,
            branch=None,
        )

        self.category_tv = Category.objects.create(name='Televizorlar')
        self.category_phone = Category.objects.create(name='Smartfonlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')

        self.cash_price_type = PriceType.objects.filter(
            is_default=True
        ).first() or PriceType.objects.get(code='CASH')

        self.prod_cash = Product.objects.create(
            name='Samsung A55',
            category=self.category_phone,
            base_unit=self.unit_pcs,
            sku='SAM-A55',
            min_stock=Decimal('5'),
            is_serialized=False,
        )
        self.prod_contract = Product.objects.create(
            name='LG Smart TV 55',
            category=self.category_tv,
            base_unit=self.unit_pcs,
            sku='LG-TV-55',
            min_stock=Decimal('2'),
            is_serialized=False,
        )

        # Stock in Asosiy ombor
        create_movement(
            warehouse=self.wh_main,
            product=self.prod_cash,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('700000.00'),
        )
        create_movement(
            warehouse=self.wh_main,
            product=self.prod_contract,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('1200000.00'),
        )

        # Stock in Quvasoy ombor
        create_movement(
            warehouse=self.wh_quvasoy,
            product=self.prod_cash,
            unit=self.unit_pcs,
            quantity=Decimal('5'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('700000.00'),
        )

        set_product_price(
            product=self.prod_cash,
            price_type=self.cash_price_type,
            price=Decimal('1000000.00'),
            user=self.admin_user,
        )
        set_product_price(
            product=self.prod_contract,
            price_type=self.cash_price_type,
            price=Decimal('1600000.00'),
            user=self.admin_user,
        )

        self.tariff_25 = InstallmentTariff.objects.create(
            name='6 oy +25%',
            months=6,
            markup_percentage=Decimal('25.00'),
            is_active=True,
        )

        self.customer_1 = Customer.objects.create(
            full_name='Alisher Valiyev',
            phone='+998901112233',
            passport_series_number='AA1112233',
            created_by=self.admin_user,
        )
        self.customer_2 = Customer.objects.create(
            full_name='Dilnoza Karimova',
            phone='+998902223344',
            passport_series_number='AA2223344',
            created_by=self.admin_user,
        )
        self.customer_3 = Customer.objects.create(
            full_name='Rustam Toshmatov',
            phone='+998903334455',
            passport_series_number='AA3334455',
            created_by=self.admin_user,
        )
        self.expense_category = ExpenseCategory.objects.first()

    def _auth_client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_1_pnl_accrual_vs_cash_flow_accuracy(self):
        # 1. Naqd savdo: 1 000 000, tan narx 700 000
        create_cash_sale(
            warehouse=self.wh_main,
            customer=self.customer_1,
            items=[{'product': self.prod_cash, 'quantity': Decimal('1')}],
            payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('1000000.00')}
            ],
            user=self.shartnomachi_main,
        )

        # 2. Nasiya shartnoma: 1 600 000 * 1.25 = 2 000 000, tan narx 1 200 000, down_payment 500 000
        create_contract(
            warehouse=self.wh_main,
            customer=self.customer_2,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('500000.00'),
            down_payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('500000.00')}
            ],
            user=self.shartnomachi_main,
        )

        # 3. Xarajat: 200 000
        create_expense(
            branch=self.branch_main,
            category=self.expense_category,
            method=PaymentMethod.CASH,
            amount=Decimal('200000.00'),
            description='Ijara to‘lovi',
            user=self.shartnomachi_main,
        )

        # 4. Tasdiqlangan inkassatsiya: 300 000 (xarajatga qo‘shilmasin!)
        enc = create_encashment(
            branch=self.branch_main,
            method=PaymentMethod.CASH,
            amount=Decimal('300000.00'),
            note='Bosh kassaga',
            user=self.shartnomachi_main,
        )
        confirm_encashment(encashment=enc, user=self.buxgalter_user)

        today = timezone.localdate()
        client = self._auth_client(self.buxgalter_user)
        resp = client.get(
            '/api/reports/pnl/',
            {
                'date_from': today.isoformat(),
                'date_to': today.isoformat(),
                'branch': self.branch_main.id,
            },
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        accrual = resp.data['accrual']
        cash_flow = resp.data['cash_flow']

        self.assertEqual(accrual['cash_sales_revenue'], Decimal('1000000.00'))
        self.assertEqual(accrual['contracts_revenue'], Decimal('2000000.00'))
        self.assertEqual(accrual['total_revenue'], Decimal('3000000.00'))
        self.assertEqual(accrual['total_cogs'], Decimal('1900000.00'))
        self.assertEqual(accrual['gross_profit'], Decimal('1100000.00'))
        self.assertEqual(accrual['total_expenses'], Decimal('200000.00'))
        self.assertEqual(accrual['net_profit'], Decimal('900000.00'))

        self.assertEqual(cash_flow['cash_sales_in'], Decimal('1000000.00'))
        self.assertEqual(cash_flow['contract_down_payments_in'], Decimal('500000.00'))
        self.assertEqual(cash_flow['contract_installments_in'], Decimal('0.00'))
        self.assertEqual(cash_flow['gross_inflow'], Decimal('1500000.00'))
        self.assertEqual(cash_flow['refunds_out'], Decimal('0.00'))
        self.assertEqual(cash_flow['net_inflow'], Decimal('1500000.00'))
        self.assertEqual(cash_flow['expenses_out'], Decimal('200000.00'))
        self.assertEqual(cash_flow['net_operating_cash_flow'], Decimal('1300000.00'))
        self.assertEqual(cash_flow['encashments_out'], Decimal('300000.00'))

        self.assertEqual(len(resp.data['expenses_by_category']), 1)
        self.assertEqual(
            resp.data['expenses_by_category'][0]['amount'], Decimal('200000.00')
        )
        self.assertEqual(
            resp.data['expenses_by_category'][0]['share_percent'], Decimal('100.00')
        )

    def test_2_debtors_aging_buckets(self):
        today = timezone.localdate()

        c_3d = create_contract(
            warehouse=self.wh_main,
            customer=self.customer_1,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('200000.00'),
            down_payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('200000.00')}
            ],
            user=self.shartnomachi_main,
        )
        c_15d = create_contract(
            warehouse=self.wh_main,
            customer=self.customer_2,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('200000.00'),
            down_payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('200000.00')}
            ],
            user=self.shartnomachi_main,
        )
        c_70d = create_contract(
            warehouse=self.wh_main,
            customer=self.customer_3,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('200000.00'),
            down_payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('200000.00')}
            ],
            user=self.shartnomachi_main,
        )
        # Blacklist customer_3 after contract creation due to long overdue
        self.customer_3.is_blacklisted = True
        self.customer_3.blacklist_reason = 'Kechikish'
        self.customer_3.save(update_fields=['is_blacklisted', 'blacklist_reason'])

        # Shift first schedule due_date for each contract
        PaymentSchedule.objects.filter(contract=c_3d, installment_number=1).update(
            due_date=today - timedelta(days=3)
        )
        PaymentSchedule.objects.filter(contract=c_15d, installment_number=1).update(
            due_date=today - timedelta(days=15)
        )
        PaymentSchedule.objects.filter(contract=c_70d, installment_number=1).update(
            due_date=today - timedelta(days=70)
        )

        client = self._auth_client(self.admin_user)
        resp = client.get('/api/reports/debtors/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        buckets_by_key = {b['key']: b for b in resp.data['buckets']}
        self.assertEqual(buckets_by_key['1_7']['count'], 1)
        self.assertEqual(buckets_by_key['8_30']['count'], 1)
        self.assertEqual(buckets_by_key['31_60']['count'], 0)
        self.assertEqual(buckets_by_key['60_plus']['count'], 1)

        items = resp.data['items']
        self.assertEqual(len(items), 3)
        # Ordered descending by overdue_days
        self.assertEqual([i['contract_id'] for i in items], [c_70d.id, c_15d.id, c_3d.id])
        self.assertEqual(
            [i['bucket'] for i in items], ['60_plus', '8_30', '1_7']
        )
        self.assertEqual([i['overdue_days'] for i in items], [70, 15, 3])
        self.assertTrue(items[0]['is_blacklisted'])

        # Filter by bucket=8_30
        filtered = client.get('/api/reports/debtors/', {'bucket': '8_30'})
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered.data['items']), 1)
        self.assertEqual(filtered.data['items'][0]['contract_id'], c_15d.id)

    def test_3_inventory_valuation_and_low_stock_filter(self):
        # Create a low-stock product in wh_main (qty=2 <= min_stock=5)
        low_prod = Product.objects.create(
            name='Xiaomi Redmi 14',
            category=self.category_phone,
            base_unit=self.unit_pcs,
            sku='XIA-R14',
            min_stock=Decimal('5'),
            is_serialized=False,
        )
        create_movement(
            warehouse=self.wh_main,
            product=low_prod,
            unit=self.unit_pcs,
            quantity=Decimal('2'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('500000.00'),
        )

        # In wh_main:
        # prod_cash: 10 * 700,000 = 7,000,000 (min_stock=5 -> not low)
        # prod_contract: 10 * 1,200,000 = 12,000,000 (min_stock=2 -> not low)
        # low_prod: 2 * 500,000 = 1,000,000 (min_stock=5 -> low)
        # Total value in wh_main = 20,000,000
        client = self._auth_client(self.buxgalter_user)
        resp = client.get(
            '/api/reports/inventory-valuation/',
            {'warehouse': self.wh_main.id},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['summary']['total_items_count'], 3)
        self.assertEqual(resp.data['summary']['total_quantity'], Decimal('22'))
        self.assertEqual(
            resp.data['summary']['total_value'], Decimal('20000000.00')
        )
        self.assertEqual(resp.data['summary']['low_stock_count'], 1)

        # low_stock_only=true
        low_resp = client.get(
            '/api/reports/inventory-valuation/',
            {'warehouse': self.wh_main.id, 'low_stock_only': 'true'},
        )
        self.assertEqual(low_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(low_resp.data['summary']['total_items_count'], 1)
        self.assertEqual(low_resp.data['items'][0]['product_name'], 'Xiaomi Redmi 14')
        self.assertTrue(low_resp.data['items'][0]['is_low_stock'])
        self.assertEqual(
            low_resp.data['items'][0]['total_value'], Decimal('1000000.00')
        )

    def test_4_excel_exports_valid_xlsx_and_permission_protected(self):
        create_cash_sale(
            warehouse=self.wh_main,
            customer=self.customer_1,
            items=[{'product': self.prod_cash, 'quantity': Decimal('1')}],
            payments=[
                {'method': PaymentMethod.CARD, 'amount': Decimal('1000000.00')}
            ],
            user=self.shartnomachi_main,
        )

        client = self._auth_client(self.buxgalter_user)

        # P&L Excel (2 sheets: Foyda va Zarar, Xarajatlar)
        pnl_resp = client.get('/api/reports/pnl/', {'export': 'xlsx'})
        self.assertEqual(pnl_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(pnl_resp['Content-Type'], XLSX_MIME)
        wb_pnl = load_workbook(BytesIO(pnl_resp.content))
        self.assertEqual(wb_pnl.sheetnames, ['Foyda va Zarar', 'Xarajatlar'])

        # Debtors Excel
        debtors_resp = client.get('/api/reports/debtors/', {'export': 'xlsx'})
        self.assertEqual(debtors_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(debtors_resp['Content-Type'], XLSX_MIME)
        wb_debtors = load_workbook(BytesIO(debtors_resp.content))
        self.assertEqual(wb_debtors.sheetnames, ['Qarzdorlar'])

        # Inventory Valuation Excel
        inv_resp = client.get(
            '/api/reports/inventory-valuation/', {'export': 'xlsx'}
        )
        self.assertEqual(inv_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(inv_resp['Content-Type'], XLSX_MIME)
        wb_inv = load_workbook(BytesIO(inv_resp.content))
        self.assertEqual(wb_inv.sheetnames, ['Ombor qiymati'])

        # Sales Performance Excel (2 sheets: Filiallar, Xodimlar)
        perf_resp = client.get(
            '/api/reports/sales-performance/', {'export': 'xlsx'}
        )
        self.assertEqual(perf_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(perf_resp['Content-Type'], XLSX_MIME)
        wb_perf = load_workbook(BytesIO(perf_resp.content))
        self.assertEqual(wb_perf.sheetnames, ['Filiallar', 'Xodimlar'])

        # Shartnomachi does NOT have reports.export_excel -> 403 on debtors?export=xlsx
        shartnomachi_client = self._auth_client(self.shartnomachi_main)
        forbidden_xlsx = shartnomachi_client.get(
            '/api/reports/debtors/', {'export': 'xlsx'}
        )
        self.assertEqual(forbidden_xlsx.status_code, status.HTTP_403_FORBIDDEN)

    def test_5_rbac_permissions_enforced(self):
        # Shartnomachi: PnL -> 403, Inventory -> 403, SalesPerf -> 403, Debtors -> 200, Dashboard -> 200
        sh_client = self._auth_client(self.shartnomachi_main)
        self.assertEqual(
            sh_client.get('/api/reports/pnl/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            sh_client.get('/api/reports/inventory-valuation/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            sh_client.get('/api/reports/sales-performance/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            sh_client.get('/api/reports/debtors/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            sh_client.get('/api/reports/dashboard/').status_code,
            status.HTTP_200_OK,
        )

        # Omborchi: Dashboard -> 200, PnL -> 403, Debtors -> 403
        omb_client = self._auth_client(self.omborchi_main)
        self.assertEqual(
            omb_client.get('/api/reports/dashboard/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            omb_client.get('/api/reports/pnl/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            omb_client.get('/api/reports/debtors/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Buxgalter: all 5 endpoints -> 200
        bux_client = self._auth_client(self.buxgalter_user)
        for url in (
            '/api/reports/dashboard/',
            '/api/reports/pnl/',
            '/api/reports/debtors/',
            '/api/reports/inventory-valuation/',
            '/api/reports/sales-performance/',
            '/api/reports/filters/',
        ):
            self.assertEqual(bux_client.get(url).status_code, status.HTTP_200_OK)

    def test_6_strict_branch_isolation(self):
        today = timezone.localdate()

        # Sale in Asosiy filial (1 000 000)
        create_cash_sale(
            warehouse=self.wh_main,
            customer=self.customer_1,
            items=[{'product': self.prod_cash, 'quantity': Decimal('1')}],
            payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('1000000.00')}
            ],
            user=self.shartnomachi_main,
        )
        # Sale in Quvasoy (2 000 000)
        create_cash_sale(
            warehouse=self.wh_quvasoy,
            customer=self.customer_2,
            items=[{'product': self.prod_cash, 'quantity': Decimal('2')}],
            payments=[
                {'method': PaymentMethod.CARD, 'amount': Decimal('2000000.00')}
            ],
            user=self.shartnomachi_quvasoy,
        )

        # Overdue contract in Asosiy filial
        c_main = create_contract(
            warehouse=self.wh_main,
            customer=self.customer_1,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('200000.00'),
            down_payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('200000.00')}
            ],
            user=self.shartnomachi_main,
        )
        PaymentSchedule.objects.filter(contract=c_main, installment_number=1).update(
            due_date=today - timedelta(days=10)
        )

        # Quvasoy employee passes branch=<Asosiy filial ID>, must still ONLY get Quvasoy data!
        quvasoy_client = self._auth_client(self.shartnomachi_quvasoy)

        dash_resp = quvasoy_client.get(
            '/api/reports/dashboard/', {'branch': self.branch_main.id, 'days': 7}
        )
        self.assertEqual(dash_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(dash_resp.data['branch']['id'], self.branch_quvasoy.id)
        self.assertEqual(
            dash_resp.data['kpis']['today_inflow'], Decimal('2000000.00')
        )
        self.assertEqual(
            dash_resp.data['kpis']['cashbox']['total_balance'],
            Decimal('2000000.00'),
        )
        self.assertEqual(dash_resp.data['kpis']['contracts']['active_count'], 0)
        self.assertEqual(len(dash_resp.data['daily_series']), 7)

        debtors_resp = quvasoy_client.get(
            '/api/reports/debtors/', {'branch': self.branch_main.id}
        )
        self.assertEqual(debtors_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(debtors_resp.data['items'], [])

        # Non-all-branches user with branch=None must receive empty data safely
        branchless_client = self._auth_client(self.branchless_shartnomachi)
        empty_dash = branchless_client.get(
            '/api/reports/dashboard/', {'branch': self.branch_main.id}
        )
        self.assertEqual(empty_dash.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_dash.data['kpis']['today_inflow'], Decimal('0.00'))
        self.assertEqual(
            empty_dash.data['kpis']['cashbox']['total_balance'], Decimal('0.00')
        )

        empty_debtors = branchless_client.get('/api/reports/debtors/')
        self.assertEqual(empty_debtors.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_debtors.data['items'], [])

    def test_7_sales_performance_and_dashboard_charts(self):
        # Quvasoy employee sells 2 items = 2,000,000
        create_cash_sale(
            warehouse=self.wh_quvasoy,
            customer=self.customer_2,
            items=[{'product': self.prod_cash, 'quantity': Decimal('2')}],
            payments=[
                {'method': PaymentMethod.TRANSFER, 'amount': Decimal('2000000.00')}
            ],
            user=self.shartnomachi_quvasoy,
        )
        # Main employee sells 1 cash item (1,000,000) + 1 contract (2,000,000) = 3,000,000
        create_cash_sale(
            warehouse=self.wh_main,
            customer=self.customer_1,
            items=[{'product': self.prod_cash, 'quantity': Decimal('1')}],
            payments=[
                {'method': PaymentMethod.CASH, 'amount': Decimal('1000000.00')}
            ],
            user=self.shartnomachi_main,
        )
        create_contract(
            warehouse=self.wh_main,
            customer=self.customer_3,
            tariff=self.tariff_25,
            items=[{'product': self.prod_contract, 'quantity': Decimal('1')}],
            down_payment=Decimal('500000.00'),
            down_payments=[
                {'method': PaymentMethod.CARD, 'amount': Decimal('500000.00')}
            ],
            user=self.shartnomachi_main,
        )

        client = self._auth_client(self.admin_user)
        perf_resp = client.get('/api/reports/sales-performance/')
        self.assertEqual(perf_resp.status_code, status.HTTP_200_OK)

        by_branch = perf_resp.data['by_branch']
        self.assertEqual(len(by_branch), 2)
        self.assertEqual(by_branch[0]['branch_name'], 'Asosiy filial')
        self.assertEqual(by_branch[0]['total_sales_amount'], Decimal('3000000.00'))
        self.assertEqual(by_branch[0]['collected_cash_amount'], Decimal('1500000.00'))
        self.assertEqual(by_branch[1]['branch_name'], 'Quvasoy')
        self.assertEqual(by_branch[1]['total_sales_amount'], Decimal('2000000.00'))

        by_employee = perf_resp.data['by_employee']
        self.assertEqual(len(by_employee), 2)
        self.assertEqual(by_employee[0]['employee_id'], self.shartnomachi_main.id)
        self.assertEqual(by_employee[0]['total_sales_amount'], Decimal('3000000.00'))
        self.assertEqual(by_employee[1]['employee_id'], self.shartnomachi_quvasoy.id)
        self.assertEqual(by_employee[1]['total_sales_amount'], Decimal('2000000.00'))

        # Dashboard 30-day chart & payment methods
        dash30 = client.get('/api/reports/dashboard/', {'days': 30})
        self.assertEqual(dash30.status_code, status.HTTP_200_OK)
        self.assertEqual(len(dash30.data['daily_series']), 30)
        methods = {m['method']: m['amount'] for m in dash30.data['payment_methods']}
        self.assertEqual(methods[PaymentMethod.CASH], Decimal('1000000.00'))
        self.assertEqual(methods[PaymentMethod.CARD], Decimal('500000.00'))
        self.assertEqual(methods[PaymentMethod.TRANSFER], Decimal('2000000.00'))

        # Invalid days rejected with 400
        bad_days = client.get('/api/reports/dashboard/', {'days': 14})
        self.assertEqual(bad_days.status_code, status.HTTP_400_BAD_REQUEST)
