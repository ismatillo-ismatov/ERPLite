from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    BranchViewSet,
    CategoryViewSet,
    InventoryCountViewSet,
    ProductViewSet,
    SerialNumberViewSet,
    StockMovementViewSet,
    StockViewSet,
    UnitOfMeasureViewSet,
    WarehouseViewSet,
)

router = DefaultRouter()
router.register(r'branches', BranchViewSet)
router.register(r'warehouses', WarehouseViewSet)
router.register(r'categories', CategoryViewSet)
router.register(r'products', ProductViewSet)
router.register(r'units', UnitOfMeasureViewSet)
router.register(r'stocks', StockViewSet)
router.register(r'serial-numbers', SerialNumberViewSet)
router.register(r'movements', StockMovementViewSet)
router.register(r'inventory/counts', InventoryCountViewSet, basename='inventory-count')
router.register(r'inventory/branches', BranchViewSet, basename='inventory-branch')
router.register(r'inventory/warehouses', WarehouseViewSet, basename='inventory-warehouse')
router.register(r'inventory/categories', CategoryViewSet, basename='inventory-category')
router.register(r'inventory/units', UnitOfMeasureViewSet, basename='inventory-unit')

urlpatterns = [
    path('', include(router.urls)),
]
