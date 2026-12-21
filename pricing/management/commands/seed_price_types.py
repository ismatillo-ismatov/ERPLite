from django.core.management.base import BaseCommand

from pricing.constants import DEFAULT_PRICE_TYPES
from pricing.models import PriceType


class Command(BaseCommand):
    help = "Dastlabki narx turlarini (Naqd, Muddatli, Ulgurji, Fondga) yaratadi"

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        for item in DEFAULT_PRICE_TYPES:
            code = item['code']
            defaults = {k: v for k, v in item.items() if k != 'code'}
            price_type, created = PriceType.objects.get_or_create(
                code=code,
                defaults=defaults,
            )
            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(f"Yaratildi: {price_type.name} ({price_type.code})")
                )
            else:
                existing_count += 1
                self.stdout.write(
                    f"Allaqachon mavjud: {price_type.name} ({price_type.code})"
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Jami: {created_count} ta yaratildi, {existing_count} ta mavjud."
            )
        )
