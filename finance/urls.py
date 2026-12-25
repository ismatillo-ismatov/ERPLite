from django.urls import include, path
from rest_framework.routers import DefaultRouter

from finance.views import (
    CashboxViewSet,
    CashTransactionViewSet,
    EncashmentViewSet,
    ExpenseCategoryViewSet,
    ExpenseViewSet,
    FinanceBranchesView,
)

router = DefaultRouter()
router.register('cashboxes', CashboxViewSet, basename='cashbox')
router.register('transactions', CashTransactionViewSet, basename='cash-transaction')
router.register('encashments', EncashmentViewSet, basename='encashment')
router.register('expense-categories', ExpenseCategoryViewSet, basename='expense-category')
router.register('expenses', ExpenseViewSet, basename='expense')

urlpatterns = [
    path('branches/', FinanceBranchesView.as_view(), name='finance-branches'),
    path('', include(router.urls)),
]
