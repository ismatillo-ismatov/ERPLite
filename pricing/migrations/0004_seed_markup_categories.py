from django.db import migrations

from pricing.constants import DEFAULT_MARKUP_CATEGORIES


def seed_markup_categories(apps, schema_editor):
    MarkupCategory = apps.get_model('pricing', 'MarkupCategory')
    for item in DEFAULT_MARKUP_CATEGORIES:
        name = item['name']
        defaults = {k: v for k, v in item.items() if k != 'name'}
        MarkupCategory.objects.get_or_create(name=name, defaults=defaults)


def reverse_noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('pricing', '0003_productprice_markup_percentage_snapshot_and_more'),
    ]

    operations = [
        migrations.RunPython(seed_markup_categories, reverse_noop),
    ]
