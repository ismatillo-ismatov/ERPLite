from django.urls import include, path
from rest_framework.routers import DefaultRouter

from accounts.views import (
    CurrentUserView,
    PermissionCatalogView,
    RoleViewSet,
    UserViewSet,
)

router = DefaultRouter()
router.register(r'roles', RoleViewSet, basename='accounts-roles')
router.register(r'users', UserViewSet, basename='accounts-users')

urlpatterns = [
    path('me/', CurrentUserView.as_view(), name='accounts-me'),
    path('permissions/', PermissionCatalogView.as_view(), name='accounts-permissions'),
    path('', include(router.urls)),
]
