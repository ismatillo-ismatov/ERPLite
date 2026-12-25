from django.core.management.base import BaseCommand

from contracts.constants import DEFAULT_INSTALLMENT_TARIFFS
from contracts.models import InstallmentTariff


class Command(BaseCommand):
    help = "Dastlabki muddatli to‘lov tariflarini (3, 6, 12 oylik) yaratadi"

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        for item in DEFAULT_INSTALLMENT_TARIFFS:
            name = item['name']
            defaults = {k: v for k, v in item.items() if k != 'name'}
            tariff, created = InstallmentTariff.objects.get_or_create(
                name=name,
                defaults=defaults,
            )
            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Yaratildi: {tariff.name} ({tariff.months} oy, +{tariff.markup_percentage}%)"
                    )
                )
            else:
                existing_count += 1
                self.stdout.write(
                    f"Allaqachon mavjud: {tariff.name} ({tariff.months} oy, +{tariff.markup_percentage}%)"
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Jami: {created_count} ta yaratildi, {existing_count} ta mavjud."
            )
        )
