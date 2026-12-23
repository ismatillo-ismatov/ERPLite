from django.urls import include, path
from rest_framework.routers import DefaultRouter

from sales.views import (
    CashSaleViewSet,
    PosProductsView,
    PosSerialsView,
    PosWarehousesView,
)

router = DefaultRouter()
router.register(r'cash-sales', CashSaleViewSet, basename='cash-sale')

urlpatterns = [
    path('', include(router.urls)),
    path('pos-warehouses/', PosWarehousesView.as_view(), name='sales-pos-warehouses'),
    path('pos-products/', PosProductsView.as_view(), name='sales-pos-products'),
    path('pos-serials/', PosSerialsView.as_view(), name='sales-pos-serials'),
]
