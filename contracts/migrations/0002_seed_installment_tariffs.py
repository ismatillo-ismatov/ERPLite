from django.db import migrations

from contracts.constants import DEFAULT_INSTALLMENT_TARIFFS


def seed_installment_tariffs(apps, schema_editor):
    InstallmentTariff = apps.get_model('contracts', 'InstallmentTariff')
    for item in DEFAULT_INSTALLMENT_TARIFFS:
        name = item['name']
        defaults = {k: v for k, v in item.items() if k != 'name'}
        InstallmentTariff.objects.get_or_create(name=name, defaults=defaults)


def reverse_noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('contracts', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_installment_tariffs, reverse_noop),
    ]
