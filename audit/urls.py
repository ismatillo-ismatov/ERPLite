from django.urls import path

from audit.views import (
    AuditLogListView,
    BackupCreateView,
    BackupDownloadView,
    BackupRecordListView,
)

urlpatterns = [
    path('logs/', AuditLogListView.as_view(), name='audit-log-list'),
    path('backups/', BackupRecordListView.as_view(), name='audit-backup-list'),
    path('backups/create/', BackupCreateView.as_view(), name='audit-backup-create'),
    path(
        'backups/<int:pk>/download/',
        BackupDownloadView.as_view(),
        name='audit-backup-download',
    ),
]
