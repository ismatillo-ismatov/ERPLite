import ipaddress
from datetime import date, datetime, time
from decimal import Decimal
from uuid import UUID

from django.db import models

from audit.models import AuditLog


def serialize_for_audit(data):
    """
    Rekursiv ravishda obyektlarni JSON-serializable ko‘rinishga o‘tkazadi:
    Decimal -> str, date/datetime/time -> isoformat(), UUID -> str.
    Hech qachon JSON serializatsiya xatosi chiqmasligini kafolatlaydi.
    """
    if data is None or isinstance(data, (bool, int, float, str)):
        return data
    if isinstance(data, Decimal):
        return str(data)
    if isinstance(data, (datetime, date, time)):
        return data.isoformat()
    if isinstance(data, UUID):
        return str(data)
    if isinstance(data, dict):
        return {str(k): serialize_for_audit(v) for k, v in data.items()}
    if isinstance(data, (list, tuple, set, frozenset)):
        return [serialize_for_audit(item) for item in data]
    if isinstance(data, models.Model):
        return str(data)
    return str(data)


def get_actor_display_name(actor) -> str:
    if not actor:
        return 'Tizim'
    first_name = (getattr(actor, 'first_name', '') or '').strip()
    last_name = (getattr(actor, 'last_name', '') or '').strip()
    full_name = f'{first_name} {last_name}'.strip()
    if full_name:
        return full_name[:150]
    username = (getattr(actor, 'username', '') or '').strip()
    return (username or str(actor))[:150]


def get_client_ip(request) -> str | None:
    if request is None:
        return None
    meta = getattr(request, 'META', {}) or {}
    xff = meta.get('HTTP_X_FORWARDED_FOR')
    raw_ip = xff.split(',')[0].strip() if xff else (meta.get('REMOTE_ADDR') or '').strip()
    if not raw_ip:
        return None
    try:
        ipaddress.ip_address(raw_ip)
        return raw_ip
    except ValueError:
        return None


def log_audit(
    *,
    module: str,
    action: str,
    entity_type: str,
    summary: str,
    actor=None,
    branch=None,
    entity_id='',
    entity_label='',
    before_data=None,
    after_data=None,
    ip_address=None,
) -> AuditLog:
    actor_obj = actor if (actor is not None and getattr(actor, 'pk', None) is not None) else None
    actor_name = get_actor_display_name(actor_obj)

    valid_ip = None
    if ip_address:
        try:
            ipaddress.ip_address(str(ip_address).strip())
            valid_ip = str(ip_address).strip()
        except ValueError:
            valid_ip = None

    return AuditLog.objects.create(
        actor=actor_obj,
        actor_name=actor_name,
        branch=branch,
        module=str(module)[:32],
        action=str(action)[:64],
        entity_type=str(entity_type)[:64],
        entity_id='' if entity_id is None else str(entity_id)[:64],
        entity_label='' if entity_label is None else str(entity_label)[:150],
        summary=str(summary or '')[:255],
        before_data=serialize_for_audit(before_data) if before_data is not None else None,
        after_data=serialize_for_audit(after_data) if after_data is not None else None,
        ip_address=valid_ip,
    )
