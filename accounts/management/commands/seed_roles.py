from django.core.management.base import BaseCommand

from accounts.models import Role
from accounts.permissions import DEFAULT_ROLES


class Command(BaseCommand):
    help = "Dastlabki tizim lavozimlarini (Admin, Omborchi, Shartnomachi, Buxgalter) yaratadi"

    def handle(self, *args, **options):
        created_count = 0
        updated_count = 0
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
                existing_perms = list(role.permissions or [])
                missing_perms = [
                    perm for perm in defaults['permissions'] if perm not in existing_perms
                ]
                if missing_perms:
                    role.permissions = existing_perms + missing_perms
                    role.save(update_fields=['permissions'])
                    updated_count += 1
                    self.stdout.write(
                        self.style.SUCCESS(
                            f"Yangilandi: {role.name} (+{', '.join(missing_perms)})"
                        )
                    )
                else:
                    existing_count += 1
                    self.stdout.write(f"Allaqachon mavjud: {role.name}")

        self.stdout.write(
            self.style.SUCCESS(
                f"Jami: {created_count} ta yaratildi, {updated_count} ta yangilandi, {existing_count} ta mavjud."
            )
        )
