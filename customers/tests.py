from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from accounts.models import Role
from customers.models import Customer
from customers.services import validate_customer_for_credit

User = get_user_model()


class CustomersModuleTestCase(TestCase):
    def setUp(self):
        call_command('seed_roles')
        self.admin_role = Role.objects.get(name='Admin')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')
        self.omborchi_role = Role.objects.get(name='Omborchi')

        self.admin_user = User.objects.create_user(
            username='cust_admin',
            first_name='Admin',
            last_name='Bek',
            password='password123',
            role=self.admin_role,
        )
        self.seller_user = User.objects.create_user(
            username='cust_seller',
            first_name='Sotuvchi',
            last_name='Ali',
            password='password123',
            role=self.shartnomachi_role,
        )
        self.omborchi_user = User.objects.create_user(
            username='cust_omborchi',
            password='password123',
            role=self.omborchi_role,
        )

    def _client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_customer_crud_uniqueness_blacklist_and_credit_validation(self):
        seller_client = self._client(self.seller_user)
        admin_client = self._client(self.admin_user)

        # 1. Create customer with formatted phone & empty passport/pinfl
        resp = seller_client.post(
            '/api/customers/',
            {
                'full_name': 'Alisher Navoiy',
                'phone': '+998 90 123-45-67',
                'passport_series_number': '',
                'pinfl': '',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        c1_id = resp.data['id']
        self.assertEqual(resp.data['phone'], '+998901234567')

        # Second customer with empty passport & empty pinfl is allowed (partial unique constraint)
        resp2 = seller_client.post(
            '/api/customers/',
            {
                'full_name': 'Bobur Mirzo',
                'phone': '+998 91 777-88-99',
                'passport_series_number': '',
                'pinfl': '',
            },
            format='json',
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)

        # Duplicate phone (even differently formatted) -> 400
        dup_phone = seller_client.post(
            '/api/customers/',
            {
                'full_name': 'Dublikat Telefon',
                'phone': '+998901234567',
            },
            format='json',
        )
        self.assertEqual(dup_phone.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('phone', dup_phone.data)

        # Invalid PINFL (not 14 digits) -> 400
        bad_pinfl = seller_client.patch(
            f'/api/customers/{c1_id}/',
            {'pinfl': '12345'},
            format='json',
        )
        self.assertEqual(bad_pinfl.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('pinfl', bad_pinfl.data)

        # Valid passport & PINFL update
        ok_patch = seller_client.patch(
            f'/api/customers/{c1_id}/',
            {
                'passport_series_number': 'aa 1234567',
                'pinfl': '30101901234567',
            },
            format='json',
        )
        self.assertEqual(ok_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_patch.data['passport_series_number'], 'AA1234567')
        self.assertEqual(ok_patch.data['pinfl'], '30101901234567')

        # Duplicate non-empty passport -> 400
        dup_pass = seller_client.post(
            '/api/customers/',
            {
                'full_name': 'Dublikat Pasport',
                'phone': '+998931112233',
                'passport_series_number': 'AA1234567',
            },
            format='json',
        )
        self.assertEqual(dup_pass.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('passport_series_number', dup_pass.data)

        # DELETE is disabled -> 405
        del_resp = admin_client.delete(f'/api/customers/{c1_id}/')
        self.assertEqual(del_resp.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        # Seller cannot toggle blacklist -> 403
        bl_forbidden = seller_client.post(
            f'/api/customers/{c1_id}/toggle-blacklist/',
            {'is_blacklisted': True, 'reason': 'Qarzdorlik'},
            format='json',
        )
        self.assertEqual(bl_forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Admin toggle blacklist without reason -> 400
        bl_no_reason = admin_client.post(
            f'/api/customers/{c1_id}/toggle-blacklist/',
            {'is_blacklisted': True, 'reason': '   '},
            format='json',
        )
        self.assertEqual(bl_no_reason.status_code, status.HTTP_400_BAD_REQUEST)

        # Admin toggle blacklist with reason -> 200
        bl_ok = admin_client.post(
            f'/api/customers/{c1_id}/toggle-blacklist/',
            {'is_blacklisted': True, 'reason': "To'lovni kechiktirgan"},
            format='json',
        )
        self.assertEqual(bl_ok.status_code, status.HTTP_200_OK)
        self.assertTrue(bl_ok.data['is_blacklisted'])
        self.assertEqual(bl_ok.data['blacklist_reason'], "To'lovni kechiktirgan")
        self.assertIsNotNone(bl_ok.data['blacklisted_at'])

        # validate_customer_for_credit checks
        with self.assertRaises(ValidationError):
            validate_customer_for_credit(None)

        c1 = Customer.objects.get(pk=c1_id)
        with self.assertRaises(ValidationError):
            validate_customer_for_credit(c1)  # blacklisted

        # Unblacklist -> valid for credit
        unbl = admin_client.post(
            f'/api/customers/{c1_id}/toggle-blacklist/',
            {'is_blacklisted': False},
            format='json',
        )
        self.assertEqual(unbl.status_code, status.HTTP_200_OK)
        c1.refresh_from_db()
        self.assertEqual(validate_customer_for_credit(c1), c1)

        # Customer without passport fails credit validation
        c2 = Customer.objects.get(pk=resp2.data['id'])
        with self.assertRaises(ValidationError):
            validate_customer_for_credit(c2)

        # Archived customer fails credit validation
        c1.is_active = False
        c1.save(update_fields=['is_active'])
        with self.assertRaises(ValidationError):
            validate_customer_for_credit(c1)

        # Omborchi has no customers.view -> 403
        omborchi_client = self._client(self.omborchi_user)
        self.assertEqual(
            omborchi_client.get('/api/customers/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
