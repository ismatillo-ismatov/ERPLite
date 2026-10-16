from django.urls import path,include
from rest_framework.routers import DefaultRouter

from .views import BranchViewsSet,CategoryViewsSet,ProductViewsSet,UnitOfMeasureViewsSet

router = DefaultRouter()
router.register(r'inventory',BranchViewsSet)
router.register(r'category',CategoryViewsSet)
router.register(r'product',ProductViewsSet)
router.register(r'product',UnitOfMeasureViewsSet)

urlpatterns = [
    path('',include(router.urls))
]