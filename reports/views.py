from django.http import HttpResponse
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from reports.excel import (
    build_debtors_excel,
    build_inventory_valuation_excel,
    build_pnl_excel,
    build_sales_performance_excel,
)
from reports.services import (
    get_dashboard_data,
    get_debtors_report,
    get_inventory_valuation_report,
    get_pnl_report,
    get_report_filters,
    get_sales_performance_report,
)

XLSX_CONTENT_TYPE = (
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
)


def _excel_response(content: bytes, prefix: str) -> HttpResponse:
    date_tag = timezone.localdate().strftime('%Y%m%d')
    response = HttpResponse(content, content_type=XLSX_CONTENT_TYPE)
    response['Content-Disposition'] = (
        f'attachment; filename="{prefix}_{date_tag}.xlsx"'
    )
    return response


def _check_excel_export_requested(request) -> bool:
    export_param = (request.query_params.get('export') or '').strip().lower()
    if export_param == 'xlsx':
        if not request.user.has_erp_perm('reports.export_excel'):
            raise PermissionDenied(
                "Hisobotlarni Excel (.xlsx) ga eksport qilish uchun ruxsat yo‘q"
            )
        return True
    return False


class ReportFiltersView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = (
        'reports.view_dashboard',
        'reports.view_pnl',
        'reports.view_debtors',
        'reports.view_inventory',
        'reports.view_sales_performance',
    )

    def get(self, request):
        return Response(get_report_filters(request.user))


class DashboardReportView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'reports.view_dashboard'

    def get(self, request):
        branch_id = request.query_params.get('branch')
        days = request.query_params.get('days', 7)
        data = get_dashboard_data(request.user, branch_id=branch_id, days=days)
        return Response(data)


class PnLReportView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'reports.view_pnl'

    def get(self, request):
        want_xlsx = _check_excel_export_requested(request)
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')
        branch_id = request.query_params.get('branch')

        data = get_pnl_report(
            request.user,
            date_from=date_from,
            date_to=date_to,
            branch_id=branch_id,
        )
        if want_xlsx:
            return _excel_response(build_pnl_excel(data), 'pnl_report')
        return Response(data)


class DebtorsReportView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'reports.view_debtors'

    def get(self, request):
        want_xlsx = _check_excel_export_requested(request)
        branch_id = request.query_params.get('branch')
        bucket = request.query_params.get('bucket')
        search = request.query_params.get('search', '')

        data = get_debtors_report(
            request.user,
            branch_id=branch_id,
            bucket=bucket,
            search=search,
        )
        if want_xlsx:
            return _excel_response(build_debtors_excel(data), 'debtors_report')
        return Response(data)


class InventoryValuationReportView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'reports.view_inventory'

    def get(self, request):
        want_xlsx = _check_excel_export_requested(request)
        branch_id = request.query_params.get('branch')
        warehouse_id = request.query_params.get('warehouse')
        category_id = request.query_params.get('category')
        low_stock_only = request.query_params.get('low_stock_only', False)
        search = request.query_params.get('search', '')

        data = get_inventory_valuation_report(
            request.user,
            branch_id=branch_id,
            warehouse_id=warehouse_id,
            category_id=category_id,
            low_stock_only=low_stock_only,
            search=search,
        )
        if want_xlsx:
            return _excel_response(
                build_inventory_valuation_excel(data), 'inventory_valuation'
            )
        return Response(data)


class SalesPerformanceReportView(APIView):
    permission_classes = [HasERPPermission]
    required_permission = 'reports.view_sales_performance'

    def get(self, request):
        want_xlsx = _check_excel_export_requested(request)
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')
        branch_id = request.query_params.get('branch')

        data = get_sales_performance_report(
            request.user,
            date_from=date_from,
            date_to=date_to,
            branch_id=branch_id,
        )
        if want_xlsx:
            return _excel_response(
                build_sales_performance_excel(data), 'sales_performance'
            )
        return Response(data)
