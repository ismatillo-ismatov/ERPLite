from rest_framework import serializers

from audit.models import AuditLog, BackupRecord
from audit.services import get_actor_display_name


class AuditLogSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(
        source='branch.name', read_only=True, default=None
    )
    module_display = serializers.CharField(
        source='get_module_display', read_only=True
    )

    class Meta:
        model = AuditLog
        fields = [
            'id',
            'created_at',
            'actor',
            'actor_name',
            'branch',
            'branch_name',
            'module',
            'module_display',
            'action',
            'entity_type',
            'entity_id',
            'entity_label',
            'summary',
            'before_data',
            'after_data',
            'ip_address',
        ]
        read_only_fields = fields


class BackupRecordSerializer(serializers.ModelSerializer):
    trigger_type_display = serializers.CharField(
        source='get_trigger_type_display', read_only=True
    )
    status_display = serializers.CharField(
        source='get_status_display', read_only=True
    )
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = BackupRecord
        fields = [
            'id',
            'filename',
            'file_size_bytes',
            'trigger_type',
            'trigger_type_display',
            'status',
            'status_display',
            'error_message',
            'created_by',
            'created_by_name',
            'created_at',
            'is_available',
        ]
        read_only_fields = fields

    def get_created_by_name(self, obj) -> str:
        if not obj.created_by_id or not obj.created_by:
            return 'Tizim (Avtomatik)'
        return get_actor_display_name(obj.created_by)
