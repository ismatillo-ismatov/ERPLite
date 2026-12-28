from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models

DEFAULT_CONTRACT_TERMS = (
    "1. Ushbu shartnoma bo‘yicha tovarlar muddatli to‘lov (nasiya) asosida, "
    "tasdiqlangan to‘lov jadvaliga muvofiq sotiladi.\n"
    "2. To‘lov muddati kechiktirilgan taqdirda hech qanday penya yoki jarima hisoblanmaydi.\n"
    "3. Xaridor har oylik to‘lovlarni jadvalda belgilangan sanadan kechiktirmasdan "
    "to‘lash majburiyatini oladi.\n"
    "4. Shartnoma bekor qilinganda o‘zaro hisob-kitob tovar holati va amaldagi qonunchilik "
    "asosida amalga oshiriladi."
)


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


class CompanySettings(models.Model):
    company_name = models.CharField(max_length=150, default='ERPLite')
    legal_name = models.CharField(max_length=200, blank=True)
    phone = models.CharField(max_length=50, blank=True)
    address = models.CharField(max_length=255, blank=True)
    inn = models.CharField(max_length=30, blank=True)
    receipt_header = models.CharField(max_length=255, blank=True)
    receipt_footer = models.CharField(
        max_length=255,
        default='Xaridingiz uchun rahmat!',
    )
    contract_terms = models.TextField(
        blank=True,
        default=DEFAULT_CONTRACT_TERMS,
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='updated_company_settings',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Kompaniya sozlamalari'
        verbose_name_plural = 'Kompaniya sozlamalari'

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return self.company_name
