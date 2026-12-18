from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Role
from accounts.permissions import ALL_PERMISSION_CODES
from inventory.models import (
    Branch,
    Category,
    InventoryCount,
    InventoryCountItem,
    Product,
    StockMovement,
    UnitOfMeasure,
    Warehouse,
)
from inventory.services import (
    create_movement,
    record_count_item,
    start_inventory_count,
)

User = get_user_model()


class DynamicRBACTestCase(TestCase):
    def setUp(self):
        self.admin_role = Role.objects.get(name='Admin')
        self.omborchi_role = Role.objects.get(name='Omborchi')
        self.shartnomachi_role = Role.objects.get(name='Shartnomachi')

        self.branch_1 = Branch.objects.create(name='Toshkent filiali', address='Chilonzor')
        self.branch_2 = Branch.objects.create(name='Samarqand filiali', address='Registon')

        self.wh_1 = Warehouse.objects.create(
            branch=self.branch_1,
            name='Toshkent asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )
        self.wh_2 = Warehouse.objects.create(
            branch=self.branch_2,
            name='Samarqand asosiy ombor',
            warehouse_type=Warehouse.WarehouseType.MAIN,
        )

        self.category = Category.objects.create(name='Elektronika')
        self.unit_pcs = UnitOfMeasure.objects.create(name='Dona', short_name='dona')
        self.product = Product.objects.create(
            name='USB-C Kabel',
            category=self.category,
            base_unit=self.unit_pcs,
            sku='RBAC-CBL-001',
            is_serialized=False,
        )

        self.admin_user = User.objects.create_user(
            username='admin_user',
            first_name='Aziz',
            last_name='Karimov',
            password='strong-password-123',
            role=self.admin_role,
        )
        self.omborchi_b1 = User.objects.create_user(
            username='omborchi_b1',
            first_name='Bekzod',
            last_name='Aliyev',
            password='strong-password-123',
            role=self.omborchi_role,
            branch=self.branch_1,
        )

        create_movement(
            warehouse=self.wh_1,
            product=self.product,
            unit=self.unit_pcs,
            quantity=Decimal('10'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('50.00'),
        )
        create_movement(
            warehouse=self.wh_2,
            product=self.product,
            unit=self.unit_pcs,
            quantity=Decimal('20'),
            movement_type=StockMovement.MovementType.IN,
            reason=StockMovement.Reason.PURCHASE,
            user=self.admin_user,
            unit_cost=Decimal('50.00'),
        )

    def _auth_client(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def _create_ready_count(self, warehouse, created_by):
        inv_count = InventoryCount.objects.create(
            warehouse=warehouse,
            created_by=created_by,
        )
        start_inventory_count(inventory_count=inv_count, user=created_by)
        item = InventoryCountItem.objects.get(
            inventory_count=inv_count,
            product=self.product,
        )
        record_count_item(count_item=item, actual_quantity=item.system_quantity)
        return inv_count

    def test_1_admin_role_crud_and_delete_protections(self):
        client = self._auth_client(self.admin_user)

        # Create a custom role
        create_resp = client.post(
            '/api/accounts/roles/',
            {
                'name': 'Auditor',
                'description': 'Tekshiruvchi',
                'permissions': ['inventory.view', 'inventory.count'],
                'can_view_all_branches': True,
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        role_id = create_resp.data['id']
        self.assertEqual(create_resp.data['name'], 'Auditor')
        self.assertTrue(create_resp.data['can_view_all_branches'])

        # Reject invalid permission codes
        invalid_perm_resp = client.patch(
            f'/api/accounts/roles/{role_id}/',
            {'permissions': ['inventory.view', 'unknown.perm']},
            format='json',
        )
        self.assertEqual(invalid_perm_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Update role
        patch_resp = client.patch(
            f'/api/accounts/roles/{role_id}/',
            {
                'name': 'Bosh Auditor',
                'permissions': ['inventory.view', 'inventory.complete_count'],
            },
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['name'], 'Bosh Auditor')

        # Delete empty role -> 204
        delete_resp = client.delete(f'/api/accounts/roles/{role_id}/')
        self.assertEqual(delete_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Role.objects.filter(pk=role_id).exists())

        # Cannot delete role that has assigned users -> 400
        delete_assigned_resp = client.delete(
            f'/api/accounts/roles/{self.omborchi_role.id}/'
        )
        self.assertEqual(delete_assigned_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Role.objects.filter(pk=self.omborchi_role.id).exists())

        # Cannot delete system role (Admin) -> 400
        delete_system_resp = client.delete(
            f'/api/accounts/roles/{self.admin_role.id}/'
        )
        self.assertEqual(delete_system_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Role.objects.filter(pk=self.admin_role.id).exists())

    def test_2_branch_validation_on_user_creation(self):
        client = self._auth_client(self.admin_user)

        # Omborchi without branch -> 400 ValidationError
        no_branch_resp = client.post(
            '/api/accounts/users/',
            {
                'username': 'new_omborchi_fail',
                'first_name': 'Sardor',
                'last_name': 'Tursunov',
                'password': 'password123',
                'role': self.omborchi_role.id,
                'branch': None,
            },
            format='json',
        )
        self.assertEqual(no_branch_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('branch', no_branch_resp.data)

        # Omborchi with branch -> 201
        with_branch_resp = client.post(
            '/api/accounts/users/',
            {
                'username': 'new_omborchi_ok',
                'first_name': 'Sardor',
                'last_name': 'Tursunov',
                'phone': '+998901234567',
                'password': 'password123',
                'role': self.omborchi_role.id,
                'branch': self.branch_1.id,
            },
            format='json',
        )
        self.assertEqual(with_branch_resp.status_code, status.HTTP_201_CREATED)
        created_omborchi = User.objects.get(username='new_omborchi_ok')
        self.assertTrue(created_omborchi.check_password('password123'))
        self.assertNotEqual(created_omborchi.password, 'password123')

        # Admin with branch=None -> 201
        admin_resp = client.post(
            '/api/accounts/users/',
            {
                'username': 'second_admin',
                'first_name': 'Dilshod',
                'last_name': 'Nazarov',
                'password': 'password123',
                'role': self.admin_role.id,
                'branch': None,
            },
            format='json',
        )
        self.assertEqual(admin_resp.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(admin_resp.data['branch'])
        self.assertTrue(admin_resp.data['can_view_all_branches'])

    def test_3_user_delete_forbidden_405_and_toggle_active_and_reset_password(self):
        client = self._auth_client(self.admin_user)

        # DELETE user -> 405 Method Not Allowed
        del_resp = client.delete(f'/api/accounts/users/{self.omborchi_b1.id}/')
        self.assertEqual(del_resp.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTrue(User.objects.filter(pk=self.omborchi_b1.id).exists())

        # toggle-active deactivates and reactivates another user
        toggle_off = client.post(
            f'/api/accounts/users/{self.omborchi_b1.id}/toggle-active/'
        )
        self.assertEqual(toggle_off.status_code, status.HTTP_200_OK)
        self.assertFalse(toggle_off.data['is_active'])
        self.omborchi_b1.refresh_from_db()
        self.assertFalse(self.omborchi_b1.is_active)

        toggle_on = client.post(
            f'/api/accounts/users/{self.omborchi_b1.id}/toggle-active/'
        )
        self.assertEqual(toggle_on.status_code, status.HTTP_200_OK)
        self.assertTrue(toggle_on.data['is_active'])

        # Admin cannot block self via toggle-active or PATCH
        self_toggle = client.post(
            f'/api/accounts/users/{self.admin_user.id}/toggle-active/'
        )
        self.assertEqual(self_toggle.status_code, status.HTTP_400_BAD_REQUEST)
        self.admin_user.refresh_from_db()
        self.assertTrue(self.admin_user.is_active)

        self_patch = client.patch(
            f'/api/accounts/users/{self.admin_user.id}/',
            {'is_active': False},
            format='json',
        )
        self.assertEqual(self_patch.status_code, status.HTTP_400_BAD_REQUEST)
        self.admin_user.refresh_from_db()
        self.assertTrue(self.admin_user.is_active)

        # reset-password hashes new password
        reset_resp = client.post(
            f'/api/accounts/users/{self.omborchi_b1.id}/reset-password/',
            {'new_password': 'new-secure-password'},
            format='json',
        )
        self.assertEqual(reset_resp.status_code, status.HTTP_200_OK)
        self.omborchi_b1.refresh_from_db()
        self.assertTrue(self.omborchi_b1.check_password('new-secure-password'))
        self.assertNotEqual(self.omborchi_b1.password, 'new-secure-password')

    def test_4_omborchi_complete_count_requires_extra_permission_and_revoked_works(self):
        inv_count = self._create_ready_count(self.wh_1, self.omborchi_b1)
        client = self._auth_client(self.omborchi_b1)

        # Without extra_permissions -> 403
        forbidden_resp = client.post(f'/api/inventory/counts/{inv_count.id}/complete/')
        self.assertEqual(forbidden_resp.status_code, status.HTTP_403_FORBIDDEN)
        inv_count.refresh_from_db()
        self.assertEqual(inv_count.status, InventoryCount.Status.IN_PROGRESS)

        # With extra_permissions=['inventory.complete_count'] -> 200
        self.omborchi_b1.extra_permissions = ['inventory.complete_count']
        self.omborchi_b1.save(update_fields=['extra_permissions'])

        allowed_resp = client.post(f'/api/inventory/counts/{inv_count.id}/complete/')
        self.assertEqual(allowed_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(allowed_resp.data['status'], InventoryCount.Status.COMPLETED)

        # Revoking inventory.manage blocks creating products -> 403
        self.omborchi_b1.revoked_permissions = ['inventory.manage']
        self.omborchi_b1.save(update_fields=['revoked_permissions'])
        revoked_resp = client.post(
            '/api/products/',
            {
                'name': 'Test mahsulot',
                'category': self.category.id,
                'base_unit': self.unit_pcs.id,
                'sku': 'REVOKED-001',
            },
            format='json',
        )
        self.assertEqual(revoked_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_5_omborchi_sees_only_own_branch_while_admin_sees_all_branches(self):
        omborchi_client = self._auth_client(self.omborchi_b1)

        # Omborchi sees only branch_1 warehouses and stocks
        wh_resp = omborchi_client.get('/api/warehouses/')
        self.assertEqual(wh_resp.status_code, status.HTTP_200_OK)
        self.assertEqual([w['id'] for w in wh_resp.data['results']], [self.wh_1.id])

        stocks_resp = omborchi_client.get('/api/stocks/')
        self.assertEqual(stocks_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [s['warehouse'] for s in stocks_resp.data['results']],
            [self.wh_1.id],
        )

        # Omborchi cannot access branch_2 warehouse directly
        other_resp = omborchi_client.get(f'/api/warehouses/{self.wh_2.id}/')
        self.assertEqual(other_resp.status_code, status.HTTP_404_NOT_FOUND)

        # Admin sees all branches' warehouses and stocks
        admin_client = self._auth_client(self.admin_user)
        admin_wh_resp = admin_client.get('/api/warehouses/')
        self.assertEqual(admin_wh_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {w['id'] for w in admin_wh_resp.data['results']},
            {self.wh_1.id, self.wh_2.id},
        )

        admin_stocks_resp = admin_client.get('/api/stocks/')
        self.assertEqual(admin_stocks_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {s['warehouse'] for s in admin_stocks_resp.data['results']},
            {self.wh_1.id, self.wh_2.id},
        )

        # Also check /api/accounts/me/ and /api/accounts/permissions/
        me_resp = admin_client.get('/api/accounts/me/')
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data['role'], self.admin_role.id)
        self.assertEqual(me_resp.data['role_name'], 'Admin')
        self.assertTrue(me_resp.data['can_view_all_branches'])
        self.assertEqual(set(me_resp.data['permissions']), set(ALL_PERMISSION_CODES))

        perms_resp = admin_client.get('/api/accounts/permissions/')
        self.assertEqual(perms_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(perms_resp.data), len(ALL_PERMISSION_CODES))
