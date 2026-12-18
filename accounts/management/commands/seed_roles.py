from django.core.management.base import BaseCommand

from accounts.models import Role
from accounts.permissions import DEFAULT_ROLES


class Command(BaseCommand):
    help = "Dastlabki tizim lavozimlarini (Admin, Omborchi, Shartnomachi) yaratadi"

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        for role_data in DEFAULT_ROLES:
            name = role_data['name']
            defaults = {k: v for k, v in role_data.items() if k != 'name'}
            role, created = Role.objects.get_or_create(
                name=name,
                defaults=defaults,
            )
            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"Yaratildi: {role.name}"))
            else:
                existing_count += 1
                self.stdout.write(f"Allaqachon mavjud: {role.name}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Jami: {created_count} ta yaratildi, {existing_count} ta mavjud."
            )
        )
