from django.urls import include, path
from rest_framework.routers import DefaultRouter

from pricing.views import (
    CurrentPricesView,
    MarkupCategoryViewSet,
    PriceTypeViewSet,
    ProductPriceHistoryView,
    SetProductPriceView,
)

router = DefaultRouter()
router.register(r'price-types', PriceTypeViewSet, basename='price-type')
router.register(r'markup-categories', MarkupCategoryViewSet, basename='markup-category')

urlpatterns = [
    path('', include(router.urls)),
    path('current/', CurrentPricesView.as_view(), name='pricing-current'),
    path('set-price/', SetProductPriceView.as_view(), name='pricing-set-price'),
    path('history/', ProductPriceHistoryView.as_view(), name='pricing-history'),
]
