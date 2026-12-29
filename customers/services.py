from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from customers.models import Customer


def validate_customer_for_credit(customer):
    """
    Kelgusi `contracts` (Nasiya) moduli uchun mijozning nasiyaga layoqatliligini tekshiradi.
    """
    if not customer:
        raise ValidationError(
            {'customer': "Nasiya savdo uchun mijoz tanlash majburiy"}
        )
    if not customer.is_active:
        raise ValidationError(
            {'customer': "Mijoz faol holatda emas (arxivlangan)"}
        )
    if customer.is_blacklisted:
        raise ValidationError({'customer': "Mijoz qora ro‘yxatda"})
    if not (customer.passport_series_number or '').strip():
        raise ValidationError(
            {'customer': "Nasiya uchun pasport ma'lumoti majburiy"}
        )
    return customer


@transaction.atomic
def toggle_customer_blacklist(*, customer: Customer, is_blacklisted: bool, reason: str = '', user):
    locked_customer = Customer.objects.select_for_update().get(pk=customer.pk)
    cleaned_reason = (reason or '').strip()
    before_data = {
        'is_blacklisted': locked_customer.is_blacklisted,
        'blacklist_reason': locked_customer.blacklist_reason,
    }

    if is_blacklisted:
        if not cleaned_reason:
            raise ValidationError(
                {'reason': "Mijozni qora ro‘yxatga kiritish uchun sabab majburiy"}
            )
        locked_customer.is_blacklisted = True
        locked_customer.blacklist_reason = cleaned_reason
        locked_customer.blacklisted_at = timezone.now()
        locked_customer.blacklisted_by = user
    else:
        locked_customer.is_blacklisted = False
        locked_customer.blacklist_reason = ''
        locked_customer.blacklisted_at = None
        locked_customer.blacklisted_by = None

    locked_customer.save(
        update_fields=[
            'is_blacklisted',
            'blacklist_reason',
            'blacklisted_at',
            'blacklisted_by',
            'updated_at',
        ]
    )

    from audit.services import log_audit

    action_text = (
        f"qora ro‘yxatga kiritildi ({cleaned_reason})"
        if locked_customer.is_blacklisted
        else "qora ro‘yxatdan chiqarildi"
    )
    log_audit(
        module='CUSTOMERS',
        action='CUSTOMER_BLACKLIST_TOGGLED',
        entity_type='Customer',
        entity_id=locked_customer.id,
        entity_label=locked_customer.full_name,
        summary=f"Mijoz {locked_customer.full_name} {action_text}",
        actor=user,
        before_data=before_data,
        after_data={
            'is_blacklisted': locked_customer.is_blacklisted,
            'blacklist_reason': locked_customer.blacklist_reason,
        },
    )

    return locked_customer
