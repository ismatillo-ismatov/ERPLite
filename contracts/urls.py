from django.urls import include, path
from rest_framework.routers import DefaultRouter

from contracts.views import (
    ContractProductsView,
    ContractSerialsView,
    ContractViewSet,
    ContractWarehousesView,
    InstallmentTariffViewSet,
)

router = DefaultRouter()
router.register(r'tariffs', InstallmentTariffViewSet, basename='installment-tariff')
router.register(r'', ContractViewSet, basename='contract')

urlpatterns = [
    path('warehouses/', ContractWarehousesView.as_view(), name='contracts-warehouses'),
    path('products/', ContractProductsView.as_view(), name='contracts-products'),
    path('serials/', ContractSerialsView.as_view(), name='contracts-serials'),
    path('', include(router.urls)),
]
