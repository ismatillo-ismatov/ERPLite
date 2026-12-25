from django.core.management.base import BaseCommand

from finance.models import Cashbox, ExpenseCategory
from inventory.models import Branch

DEFAULT_EXPENSE_CATEGORIES = [
    {
        'name': 'Ijara',
        'description': 'Do‘kon, ombor va ofis ijara to‘lovlari',
    },
    {
        'name': 'Kommunal to‘lovlar',
        'description': 'Elektr energiyasi, gaz, suv, internet va aloqa',
    },
    {
        'name': 'Ish haqi / Avans',
        'description': 'Xodimlar oylik maoshi, bonus va avans to‘lovlari',
    },
    {
        'name': 'Tushlik va ofis',
        'description': 'Oziq-ovqat, kantselyariya va xo‘jalik xarajatlari',
    },
    {
        'name': 'Reklama / Marketing',
        'description': 'SMM, banner, targibot va reklama xarajatlari',
    },
    {
        'name': 'Transport / Yetkazib berish',
        'description': 'Tovar yetkazib berish, yoqilg‘i va yo‘l kira',
    },
    {
        'name': 'Boshqa xarajatlar',
        'description': 'Boshqa turdagi kundalik xarajatlar',
    },
]


class Command(BaseCommand):
    help = "Barcha filiallar uchun Cashbox va dastlabki xarajat kategoriyalarini yaratadi"

    def handle(self, *args, **options):
        cashboxes_created = 0
        for branch in Branch.objects.all().order_by('id'):
            _, created = Cashbox.objects.get_or_create(branch=branch)
            if created:
                cashboxes_created += 1
                self.stdout.write(
                    self.style.SUCCESS(f"Kassa yaratildi: {branch.name}")
                )

        categories_created = 0
        for cat_data in DEFAULT_EXPENSE_CATEGORIES:
            cat, created = ExpenseCategory.objects.get_or_create(
                name=cat_data['name'],
                defaults={
                    'description': cat_data['description'],
                    'is_active': True,
                },
            )
            if created:
                categories_created += 1
                self.stdout.write(
                    self.style.SUCCESS(f"Kategoriya yaratildi: {cat.name}")
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Yakunlandi: {cashboxes_created} ta kassa, "
                f"{categories_created} ta xarajat kategoriyasi yaratildi."
            )
        )
