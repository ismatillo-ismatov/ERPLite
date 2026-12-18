from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from accounts.models import Role, User


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ('name', 'can_view_all_branches', 'is_admin', 'is_system', 'created_at')
    list_filter = ('can_view_all_branches', 'is_admin', 'is_system')
    search_fields = ('name', 'description')


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = (
        'username',
        'first_name',
        'last_name',
        'phone',
        'role',
        'branch',
        'is_active',
        'is_superuser',
    )
    list_filter = UserAdmin.list_filter + ('role', 'branch')
    fieldsets = UserAdmin.fieldsets + (
        (
            "Qo'shimcha",
            {
                'fields': (
                    'phone',
                    'role',
                    'branch',
                    'extra_permissions',
                    'revoked_permissions',
                )
            },
        ),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            "Qo'shimcha",
            {
                'fields': (
                    'phone',
                    'role',
                    'branch',
                    'extra_permissions',
                    'revoked_permissions',
                )
            },
        ),
    )
