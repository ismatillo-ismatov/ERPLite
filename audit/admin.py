from django.contrib import admin

from audit.models import AuditLog, BackupRecord


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = (
        'created_at',
        'actor_name',
        'branch',
        'module',
        'action',
        'entity_type',
        'entity_label',
        'summary',
    )
    list_filter = ('module', 'action', 'branch')
    search_fields = ('actor_name', 'entity_label', 'summary', 'entity_id')
    readonly_fields = (
        'created_at',
        'actor',
        'actor_name',
        'branch',
        'module',
        'action',
        'entity_type',
        'entity_id',
        'entity_label',
        'summary',
        'before_data',
        'after_data',
        'ip_address',
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(BackupRecord)
class BackupRecordAdmin(admin.ModelAdmin):
    list_display = (
        'filename',
        'trigger_type',
        'status',
        'file_size_bytes',
        'is_available',
        'created_by',
        'created_at',
    )
    list_filter = ('trigger_type', 'status', 'is_available')
    search_fields = ('filename', 'error_message')
    readonly_fields = ('created_at',)
