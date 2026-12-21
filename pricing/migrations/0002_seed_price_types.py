from django.db import migrations

from pricing.constants import DEFAULT_PRICE_TYPES


def seed_price_types(apps, schema_editor):
    PriceType = apps.get_model('pricing', 'PriceType')
    for item in DEFAULT_PRICE_TYPES:
        code = item['code']
        defaults = {k: v for k, v in item.items() if k != 'code'}
        PriceType.objects.get_or_create(code=code, defaults=defaults)


def reverse_noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('pricing', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_price_types, reverse_noop),
    ]
