from datetime import date

from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasERPPermission
from audit.backup_service import (
    BackupError,
    create_database_backup,
    get_backup_retention_days,
    resolve_backup_filepath,
)
from audit.models import AuditLog, BackupRecord
from audit.serializers import AuditLogSerializer, BackupRecordSerializer
from audit.services import get_client_ip


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value.strip())
    except ValueError:
        return None


class AuditLogPagination(PageNumberPagination):
    page_size = 30
    page_size_query_param = 'page_size'
    max_page_size = 100


class AuditLogListView(generics.ListAPIView):
    http_method_names = ['get', 'head', 'options']
    serializer_class = AuditLogSerializer
    permission_classes = [HasERPPermission]
    required_permission = 'audit.view'
    pagination_class = AuditLogPagination

    def get_queryset(self):
        user = self.request.user
        qs = AuditLog.objects.select_related('actor', 'branch').order_by(
            '-created_at', '-id'
        )

        if not user.can_view_all_branches():
            if user.branch_id:
                qs = qs.filter(Q(branch_id=user.branch_id) | Q(actor_id=user.id))
            else:
                qs = qs.filter(actor_id=user.id)

        params = self.request.query_params
        module = (params.get('module') or '').strip().upper()
        action = (params.get('action') or '').strip().upper()
        actor = (params.get('actor') or '').strip()
        branch = (params.get('branch') or '').strip()
        date_from = _parse_date(params.get('date_from'))
        date_to = _parse_date(params.get('date_to'))
        search = (params.get('search') or '').strip()

        if module:
            qs = qs.filter(module=module)
        if action:
            qs = qs.filter(action=action)
        if actor.isdigit():
            qs = qs.filter(actor_id=int(actor))
        if branch.isdigit():
            qs = qs.filter(branch_id=int(branch))
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)
        if search:
            qs = qs.filter(
                Q(entity_label__icontains=search)
                | Q(summary__icontains=search)
                | Q(actor_name__icontains=search)
                | Q(action__icontains=search)
                | Q(entity_type__icontains=search)
            )

        return qs


class BackupRecordListView(generics.ListAPIView):
    http_method_names = ['get', 'head', 'options']
    queryset = BackupRecord.objects.select_related('created_by').order_by(
        '-created_at', '-id'
    )
    serializer_class = BackupRecordSerializer
    permission_classes = [HasERPPermission]
    required_permission = 'audit.manage_backups'
    pagination_class = AuditLogPagination

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        last_success = (
            BackupRecord.objects.select_related('created_by')
            .filter(status=BackupRecord.Status.SUCCESS)
            .order_by('-created_at', '-id')
            .first()
        )
        if isinstance(response.data, dict):
            response.data['retention_days'] = get_backup_retention_days()
            response.data['last_successful_backup'] = (
                BackupRecordSerializer(last_success).data if last_success else None
            )
        return response


class BackupCreateView(APIView):
    http_method_names = ['post', 'options']
    permission_classes = [HasERPPermission]
    required_permission = 'audit.manage_backups'

    def post(self, request):
        try:
            record = create_database_backup(
                trigger_type=BackupRecord.TriggerType.MANUAL,
                user=request.user,
                ip_address=get_client_ip(request),
            )
        except BackupError as exc:
            payload = {'detail': str(exc)}
            if exc.record is not None:
                payload['record'] = BackupRecordSerializer(exc.record).data
            return Response(payload, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response(
            BackupRecordSerializer(record).data,
            status=status.HTTP_201_CREATED,
        )


class BackupDownloadView(APIView):
    http_method_names = ['get', 'head', 'options']
    permission_classes = [HasERPPermission]
    required_permission = 'audit.manage_backups'

    def get(self, request, pk):
        record = get_object_or_404(BackupRecord, pk=pk)
        filepath = resolve_backup_filepath(record.filename)

        if (
            not record.is_available
            or record.status != BackupRecord.Status.SUCCESS
            or filepath is None
            or not filepath.is_file()
        ):
            return Response(
                {'detail': "Backup fayli diskda mavjud emas"},
                status=status.HTTP_404_NOT_FOUND,
            )

        return FileResponse(
            open(filepath, 'rb'),
            as_attachment=True,
            filename=filepath.name,
            content_type='application/gzip',
        )
