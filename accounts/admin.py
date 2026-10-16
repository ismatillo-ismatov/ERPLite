from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from accounts.models import User
# Register your models here.


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = ('username','email','role','is_staff')
    fieldsets = UserAdmin.fieldsets + (
        ("Qo'shimcha", {'fields': ('role',)}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("Qo'shimcha", {'fields': ('role',)}),
    )