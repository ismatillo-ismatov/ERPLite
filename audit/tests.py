import gzip
import json
import tempfile
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from accounts.models import CompanySettings, Role
from audit.backup_service import cleanup_old_backups, resolve_backup_filepath
from audit.models import AuditLog, BackupRecord
from audit.services import log_audit, serialize_for_audit
from customers.models import Customer
from customers.services import toggle_customer_blacklist
from finance.models import CashTransaction, Encashment, ExpenseCategory, PaymentMethod
from finance.services import (
    confirm_encashment,
    create_encashment,
    create_expense,
    create_manual_cash_transaction,
)
from inventory.models import Branch, Category, Product, StockMovement, UnitOfMeasure, Warehouse
from inventory.services import create_movement
from pricing.models import PriceType
from pricing.services import set_product_price

User = get_user_model()


class AuditAndBackupTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        call_command('seed_price_types')
        call_command('seed_finance')

        self.admin_role = Role.objects.get(name='Admin')
        self.buxgalter_role = Role.objects.get(name='Buxgalter')
        self.omborchi_role = Role.objects.get(name='Omborchi')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')

        self.branch_main = Branch.objects.create(
            name='Asosiy filial', address='Farg‘ona markaz'
        )
        self.branch_second = Branch.objects.create(
            name='Marg‘ilon filiali', address='Marg‘ilon'
        )
        self.wh_main = Warehouse.objects.create(
            branch=self.branch_main,
            name='Asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )

        self.admin_user = User.objects.create_user(
            username='audit_admin',
            first_name='Admin',
            last_name='Bosh',
            password='password123',
            role=self.admin_role,
        )
        self.buxgalter_user = User.objects.create_user(
            username='audit_buxgalter',
            first_name='Malika',
            last_name='Buxgalter',
            password='password123',
            role=self.buxgalter_role,
        )
        self.omborchi_user = User.objects.create_user(
            username='audit_omborchi',
            first_name='Sardor',
            last_name='Omborchi',
            password='password123',
            role=self.omborchi_role,
            branch=self.branch_main,
        )
        self.branch_auditor = User.objects.create_user(
            username='audit_branch_viewer',
            first_name='Dilshod',
            last_name='Filial',
            password='password123',
            role=self.shartnomachi_role,
            branch=self.branch_main,
            extra_permissions=['audit.view'],
        )

        self.category = Category.objects.create(name='Smartfonlar')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')
        self.product = Product.objects.create(
            name='iPhone 15',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='IPH15-TEST',
            is_serialized=False,
        )
        self.cash_price_type = PriceType.objects.get(code='CASH')
        self.expense_category = ExpenseCategory.objects.first()

        self.client = APIClient()

    # 1. Immutability testi
    def test_audit_log_immutability_and_api_405(self):
        entry = log_audit(
            module=AuditLog.Module.SETTINGS,
            action='COMPANY_SETTINGS_UPDATED',
            entity_type='CompanySettings',
            entity_id='1',
            entity_label='ERPLite',
            summary='Test immutability',
            actor=self.admin_user,
        )

        # .save() orqali tahrirlash taqiqlangan
        entry.summary = 'O‘zgartirilgan izoh'
        with self.assertRaises(ValueError):
            entry.save()

        # .delete() taqiqlangan
        with self.assertRaises(ValueError):
            entry.delete()

        # QuerySet .update() va .delete() taqiqlangan
        with self.assertRaises(ValueError):
            AuditLog.objects.update(summary='Hack')

        with self.assertRaises(ValueError):
            AuditLog.objects.filter(pk=entry.pk).update(summary='Hack')

        with self.assertRaises(ValueError):
            AuditLog.objects.delete()

        with self.assertRaises(ValueError):
            AuditLog.objects.filter(pk=entry.pk).delete()

        # API darajasida POST/PATCH/DELETE -> 405
        self.client.force_authenticate(user=self.admin_user)
        self.assertEqual(
            self.client.post('/api/audit/logs/', {'summary': 'x'}, format='json').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.patch('/api/audit/logs/', {'summary': 'x'}, format='json').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.delete('/api/audit/logs/').status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    # 2. Rollback testi
    def test_transaction_rollback_reverts_audit_log(self):
        initial_count = AuditLog.objects.count()

        # Kassada mablag‘ yetarli emas -> create_expense xato beradi va rollback qiladi
        with self.assertRaises(ValidationError):
            create_expense(
                branch=self.branch_main,
                category=self.expense_category,
                method=PaymentMethod.CASH,
                amount=Decimal('500000.00'),
                description='Yetarsiz kassa xarajati',
                user=self.admin_user,
            )
        self.assertEqual(AuditLog.objects.count(), initial_count)

        # @transaction.atomic ichida log_audit dan keyin xato yuz bersa ham rollback bo‘ladi
        with self.assertRaises(RuntimeError):
            with transaction.atomic():
                create_manual_cash_transaction(
                    branch=self.branch_main,
                    direction=CashTransaction.Direction.IN,
                    method=PaymentMethod.CASH,
                    amount=Decimal('100000.00'),
                    description='Rollback sinov kirim',
                    user=self.admin_user,
                )
                # Atomic ichida yozuv yaratilgan bo‘ladi, lekin xato bilan bekor qilinadi
                self.assertEqual(AuditLog.objects.count(), initial_count + 1)
                raise RuntimeError('Simulated failure')

        self.assertEqual(AuditLog.objects.count(), initial_count)

    # 3. Biznes-integratsiya testi
    def test_business_integrations_create_audit_logs(self):
        # 3a. set_product_price (birinchi va qayta belgilash)
        set_product_price(
            product=self.product,
            price_type=self.cash_price_type,
            price=Decimal('10000000.00'),
            user=self.admin_user,
            note='Boshlang‘ich narx',
        )
        set_product_price(
            product=self.product,
            price_type=self.cash_price_type,
            price=Decimal('11500000.00'),
            user=self.admin_user,
            note='Yangi partiya narxi',
        )
        price_log = AuditLog.objects.filter(
            module=AuditLog.Module.PRICING,
            action='PRICE_SET',
        ).first()
        self.assertIsNotNone(price_log)
        self.assertEqual(price_log.before_data['price'], '10000000.00')
        self.assertEqual(price_log.after_data['price'], '11500000.00')

        # 3b. Kassaga qo‘lda kirim, xarajat va inkassatsiya tasdiqlash
        create_manual_cash_transaction(
            branch=self.branch_main,
            direction=CashTransaction.Direction.IN,
            method=PaymentMethod.CASH,
            amount=Decimal('2000000.00'),
            description='Kassani to‘ldirish',
            user=self.admin_user,
        )
        self.assertTrue(
            AuditLog.objects.filter(
                module=AuditLog.Module.FINANCE,
                action='MANUAL_CASH_TX',
                branch=self.branch_main,
            ).exists()
        )

        expense = create_expense(
            branch=self.branch_main,
            category=self.expense_category,
            method=PaymentMethod.CASH,
            amount=Decimal('250000.00'),
            description='Ofis jihozlari',
            user=self.admin_user,
        )
        expense_log = AuditLog.objects.filter(
            module=AuditLog.Module.FINANCE,
            action='EXPENSE_CREATED',
            entity_id=str(expense.id),
        ).first()
        self.assertIsNotNone(expense_log)
        self.assertEqual(expense_log.entity_label, expense.expense_number)
        self.assertEqual(expense_log.after_data['amount'], '250000.00')

        enc = create_encashment(
            branch=self.branch_main,
            method=PaymentMethod.CASH,
            amount=Decimal('500000.00'),
            note='Bosh ofisga',
            user=self.admin_user,
        )
        confirm_encashment(encashment=enc, user=self.buxgalter_user)
        enc_log = AuditLog.objects.filter(
            module=AuditLog.Module.FINANCE,
            action='ENCASHMENT_CONFIRMED',
            entity_id=str(enc.id),
        ).first()
        self.assertIsNotNone(enc_log)
        self.assertEqual(enc_log.before_data['status'], Encashment.Status.PENDING)
        self.assertEqual(enc_log.after_data['status'], Encashment.Status.CONFIRMED)
        self.assertEqual(enc_log.actor_id, self.buxgalter_user.id)

        # 3c. CompanySettings yangilanishi
        CompanySettings.get_solo()
        self.client.force_authenticate(user=self.admin_user)
        resp = self.client.patch(
            '/api/settings/company/',
            {'company_name': 'ERPLite Pro', 'phone': '+998901234567'},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        settings_log = AuditLog.objects.filter(
            module=AuditLog.Module.SETTINGS,
            action='COMPANY_SETTINGS_UPDATED',
        ).first()
        self.assertIsNotNone(settings_log)
        self.assertEqual(settings_log.before_data['company_name'], 'ERPLite')
        self.assertEqual(settings_log.after_data['company_name'], 'ERPLite Pro')

        # 3d. Qo‘lda qoldiq tuzatish va mijoz qora ro‘yxati
        create_movement(
            warehouse=self.wh_main,
            product=self.product,
            unit=self.unit_pcs,
            quantity=Decimal('5'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.ADJUSTMENT,
            user=self.admin_user,
            note='Boshlang‘ich qoldiq tuzatish',
        )
        self.assertTrue(
            AuditLog.objects.filter(
                module=AuditLog.Module.INVENTORY,
                action='STOCK_ADJUSTED',
                branch=self.branch_main,
            ).exists()
        )

        customer = Customer.objects.create(
            full_name='Ali Valiyev',
            phone='+998901112233',
            created_by=self.admin_user,
        )
        toggle_customer_blacklist(
            customer=customer,
            is_blacklisted=True,
            reason='To‘lov kechikishi',
            user=self.admin_user,
        )
        bl_log = AuditLog.objects.filter(
            module=AuditLog.Module.CUSTOMERS,
            action='CUSTOMER_BLACKLIST_TOGGLED',
            entity_id=str(customer.id),
        ).first()
        self.assertIsNotNone(bl_log)
        self.assertFalse(bl_log.before_data['is_blacklisted'])
        self.assertTrue(bl_log.after_data['is_blacklisted'])

    # 4. Backup testi
    def test_backup_create_download_and_retention(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(BACKUP_DIR=tmpdir, BACKUP_RETENTION_DAYS=30):
                self.client.force_authenticate(user=self.admin_user)

                create_resp = self.client.post('/api/audit/backups/create/')
                self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
                data = create_resp.data
                self.assertEqual(data['status'], BackupRecord.Status.SUCCESS)
                self.assertEqual(data['trigger_type'], BackupRecord.TriggerType.MANUAL)
                self.assertTrue(data['is_available'])
                self.assertGreater(data['file_size_bytes'], 0)
                self.assertTrue(data['filename'].endswith('.sql.gz'))

                backup_path = Path(tmpdir) / data['filename']
                self.assertTrue(backup_path.is_file())

                # AuditLog ga yozilganini tekshirish
                self.assertTrue(
                    AuditLog.objects.filter(
                        module=AuditLog.Module.BACKUP,
                        action='BACKUP_CREATED',
                        entity_label=data['filename'],
                    ).exists()
                )

                # Download testi
                dl_resp = self.client.get(f"/api/audit/backups/{data['id']}/download/")
                self.assertEqual(dl_resp.status_code, status.HTTP_200_OK)
                content = b''.join(dl_resp.streaming_content)
                self.assertGreater(len(content), 0)
                decompressed = gzip.decompress(content)
                self.assertGreater(len(decompressed), 0)

                # Path traversal himoyasi
                self.assertIsNone(resolve_backup_filepath('../etc/passwd'))
                self.assertIsNone(resolve_backup_filepath('/etc/passwd'))
                self.assertIsNone(resolve_backup_filepath('sub/file.sql.gz'))

                # Retention cleanup testi
                record = BackupRecord.objects.get(pk=data['id'])
                old_time = timezone.now() - timedelta(days=45)
                BackupRecord.objects.filter(pk=record.pk).update(created_at=old_time)
                cleaned = cleanup_old_backups(keep_days=30)
                self.assertEqual(cleaned, 1)
                record.refresh_from_db()
                self.assertFalse(record.is_available)
                self.assertFalse(backup_path.exists())

                # O‘chirilgan backupni yuklab olish -> 404
                dl_missing = self.client.get(f"/api/audit/backups/{data['id']}/download/")
                self.assertEqual(dl_missing.status_code, status.HTTP_404_NOT_FOUND)

    # 5. RBAC va filial izolyatsiyasi testi
    def test_rbac_and_branch_isolation(self):
        log_audit(
            module=AuditLog.Module.FINANCE,
            action='EXPENSE_CREATED',
            entity_type='Expense',
            entity_id='10',
            entity_label='EXP-MAIN-1',
            summary='Asosiy filial xarajati',
            actor=self.admin_user,
            branch=self.branch_main,
        )
        log_audit(
            module=AuditLog.Module.FINANCE,
            action='EXPENSE_CREATED',
            entity_type='Expense',
            entity_id='11',
            entity_label='EXP-SECOND-1',
            summary='Marg‘ilon filiali xarajati',
            actor=self.admin_user,
            branch=self.branch_second,
        )

        # Omborchi -> 403
        self.client.force_authenticate(user=self.omborchi_user)
        self.assertEqual(
            self.client.get('/api/audit/logs/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get('/api/audit/backups/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Buxgalter -> logs 200, backups 403
        self.client.force_authenticate(user=self.buxgalter_user)
        bux_logs = self.client.get('/api/audit/logs/')
        self.assertEqual(bux_logs.status_code, status.HTTP_200_OK)
        self.assertEqual(bux_logs.data['count'], 2)
        self.assertEqual(
            self.client.get('/api/audit/backups/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/audit/backups/create/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin -> ikkisiga ham 200
        self.client.force_authenticate(user=self.admin_user)
        self.assertEqual(
            self.client.get('/api/audit/logs/').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get('/api/audit/backups/').status_code,
            status.HTTP_200_OK,
        )

        # Filialga bog‘langan foydalanuvchi faqat o‘z filiali yozuvlarini ko‘radi
        self.client.force_authenticate(user=self.branch_auditor)
        branch_logs = self.client.get('/api/audit/logs/')
        self.assertEqual(branch_logs.status_code, status.HTTP_200_OK)
        labels = [item['entity_label'] for item in branch_logs.data['results']]
        self.assertIn('EXP-MAIN-1', labels)
        self.assertNotIn('EXP-SECOND-1', labels)

    # 6. serialize_for_audit xavfsizlik testi
    def test_serialize_for_audit_handles_special_types(self):
        sample_uuid = uuid.uuid4()
        payload = {
            'amount': Decimal('125000.50'),
            'day': date(2026, 12, 29),
            'ts': datetime(2026, 12, 29, 10, 30, 0),
            'uid': sample_uuid,
            'nested': [{'v': Decimal('3.14')}],
            'branch_obj': self.branch_main,
        }
        serialized = serialize_for_audit(payload)
        encoded = json.dumps(serialized)
        self.assertIn('125000.50', encoded)
        self.assertIn('2026-12-29', encoded)
        self.assertIn(str(sample_uuid), encoded)
