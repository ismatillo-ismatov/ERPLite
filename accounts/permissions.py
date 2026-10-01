from zoneinfo import reset_tzpath

from django.contrib.auth.base_user import AbstractBaseUser
from rest_framework import permissions

from accounts.models import User


class IsAdmin(permissions.BasePermission):
    def has_permission(self,request,view):
        return request.user.is_authenticated and request.user.role == request.user.Role.ADMIN


class IsWarehouse(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == request.user.Role.WAREHOUSE

class IsSales(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == request.user.Role.SALES

class IsAccountant(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.role == request.user.Role.ACCOUNTANT