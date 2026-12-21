from django.core.management.base import BaseCommand

from pricing.constants import DEFAULT_MARKUP_CATEGORIES
from pricing.models import MarkupCategory


class Command(BaseCommand):
    help = "Dastlabki ustama toifalarini (A: 5%, B: 10%, D: 15%) yaratadi"

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        for item in DEFAULT_MARKUP_CATEGORIES:
            name = item['name']
            defaults = {k: v for k, v in item.items() if k != 'name'}
            category, created = MarkupCategory.objects.get_or_create(
                name=name,
                defaults=defaults,
            )
            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Yaratildi: {category.name} (+{category.percentage}%)"
                    )
                )
            else:
                existing_count += 1
                self.stdout.write(
                    f"Allaqachon mavjud: {category.name} (+{category.percentage}%)"
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Jami: {created_count} ta yaratildi, {existing_count} ta mavjud."
            )
        )
