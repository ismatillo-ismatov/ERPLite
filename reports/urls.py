from django.urls import path

from reports.views import (
    DashboardReportView,
    DebtorsReportView,
    InventoryValuationReportView,
    PnLReportView,
    ReportFiltersView,
    SalesPerformanceReportView,
)

urlpatterns = [
    path('filters/', ReportFiltersView.as_view(), name='reports-filters'),
    path('dashboard/', DashboardReportView.as_view(), name='reports-dashboard'),
    path('pnl/', PnLReportView.as_view(), name='reports-pnl'),
    path('debtors/', DebtorsReportView.as_view(), name='reports-debtors'),
    path(
        'inventory-valuation/',
        InventoryValuationReportView.as_view(),
        name='reports-inventory-valuation',
    ),
    path(
        'sales-performance/',
        SalesPerformanceReportView.as_view(),
        name='reports-sales-performance',
    ),
]
