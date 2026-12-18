from django.contrib.auth.models import AbstractUser
from django.db import models


class Role(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.CharField(max_length=255, blank=True)
    permissions = models.JSONField(default=list, blank=True)
    can_view_all_branches = models.BooleanField(default=False)
    is_admin = models.BooleanField(default=False)
    is_system = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return self.name


class User(AbstractUser):
    role = models.ForeignKey(
        Role,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='users',
    )
    branch = models.ForeignKey(
        'inventory.Branch',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='users',
    )
    phone = models.CharField(max_length=30, blank=True)
    extra_permissions = models.JSONField(default=list, blank=True)
    revoked_permissions = models.JSONField(default=list, blank=True)

    def can_view_all_branches(self) -> bool:
        return bool(
            self.is_superuser
            or (
                self.role_id
                and self.role
                and (self.role.is_admin or self.role.can_view_all_branches)
            )
        )

    def get_all_permissions_list(self) -> list[str]:
        from accounts.permissions import ALL_PERMISSION_CODES

        if self.is_superuser or (self.role_id and self.role and self.role.is_admin):
            return list(ALL_PERMISSION_CODES)

        role_perms = set(self.role.permissions or []) if (self.role_id and self.role) else set()
        extra_perms = set(self.extra_permissions or [])
        revoked_perms = set(self.revoked_permissions or [])
        effective = (role_perms | extra_perms) - revoked_perms
        return sorted(effective)

    def get_erp_permissions(self) -> list[str]:
        return self.get_all_permissions_list()

    def has_erp_perm(self, perm_code: str) -> bool:
        if self.is_superuser or (self.role_id and self.role and self.role.is_admin):
            return True
        return perm_code in self.get_all_permissions_list()

    def __str__(self):
        return self.username
