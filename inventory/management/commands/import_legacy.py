import csv
from decimal import Decimal, InvalidOperation
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from inventory.models import Branch, Category, Product, UnitOfMeasure, Warehouse


def read_csv(path):
    with open(path, newline='', encoding='utf-8-sig') as f:
        header = f.readline()
        delimiter = ';' if header.count(';') > header.count(',') else ','
        f.seek(0)
        for row in csv.DictReader(f, delimiter=delimiter):
            yield {(k or '').strip().upper(): v for k, v in row.items()}


def to_bool(value):
    return str(value).strip().lower() in ('true', '1', 't', 'yes')


def to_decimal(value):
    try:
        return Decimal(str(value).replace(',', '.').strip())
    except InvalidOperation:
        return Decimal('0')


def to_int(value):
    value = str(value).strip()
    return int(value) if value else None


CYR_TO_LAT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo',
    'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
    'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'x', 'ц': 's', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh',
    'ъ': "'", 'ы': 'i', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
    'ў': "o'", 'қ': 'q', 'ғ': "g'", 'ҳ': 'h',
}


def translit(text):
    result = []
    for i, ch in enumerate(text):
        lat = CYR_TO_LAT.get(ch.lower())
        if lat is None:
            result.append(ch)
            continue
        if ch.isupper():
            prev = text[i - 1] if i > 0 else ''
            nxt = text[i + 1] if i + 1 < len(text) else ''
            if len(lat) > 1 and (prev.isupper() or nxt.isupper()):
                lat = lat.upper()
            else:
                lat = lat.capitalize()
        result.append(lat)
    return ''.join(result)


def infer_warehouse_type(name):
    lowered = name.lower()
    if 'servis' in lowered or 'brak' in lowered or 'qaytar' in lowered:
        return Warehouse.WarehouseType.DEFECT
    if "do'kon" in lowered or 'dokon' in lowered or 'vitrina' in lowered or 'showroom' in lowered:
        return Warehouse.WarehouseType.SHOWROOM
    return Warehouse.WarehouseType.MAIN


class Command(BaseCommand):
    help = "Eski Firebird bazasidan CSV orqali spravochniklarni import qiladi"

    def add_arguments(self, parser):
        parser.add_argument('--dir', default='data/legacy')
        parser.add_argument('--limit', type=int, default=0, help="Faqat dastlabki N ta mahsulot")

    @transaction.atomic
    def handle(self, *args, **options):
        base = Path(options['dir'])

        units = {}
        for row in read_csv(base / 'birlik.csv'):
            name = translit(row['NOMI'].strip())
            obj, _ = UnitOfMeasure.objects.update_or_create(
                legacy_id=int(row['ID']),
                defaults={'name': name, 'short_name': (row['QISQA'].strip() or name)[:10]},
            )
            units[obj.legacy_id] = obj

        categories = {}
        for row in read_csv(base / 'kategoriya.csv'):
            obj, _ = Category.objects.update_or_create(
                legacy_id=int(row['ID']),
                defaults={'name': translit(row['NOMI'].strip())},
            )
            categories[obj.legacy_id] = obj

        default_branch, _ = Branch.objects.get_or_create(name='Asosiy filial')
        warehouse_count = 0
        for row in read_csv(base / 'ombor.csv'):
            wh_name = translit(row['NOMI'].strip())
            legacy_id = int(row['ID'])
            existing_same_name = (
                Warehouse.objects.filter(branch=default_branch, name__iexact=wh_name)
                .exclude(legacy_id=legacy_id)
                .first()
            )
            if existing_same_name:
                continue
            Warehouse.objects.update_or_create(
                legacy_id=legacy_id,
                defaults={
                    'branch': default_branch,
                    'name': wh_name,
                    'warehouse_type': infer_warehouse_type(wh_name),
                    'is_active': True,
                },
            )
            warehouse_count += 1

        fallback_cat, _ = Category.objects.get_or_create(name='Kategoriyasiz')
        fallback_unit, _ = UnitOfMeasure.objects.get_or_create(
            name="Noma'lum", defaults={'short_name': '?'}
        )

        count = no_cat = no_unit = 0
        for row in read_csv(base / 'maxsulot.csv'):
            if options['limit'] and count >= options['limit']:
                break
            category = categories.get(to_int(row['KATEGORIYA_ID']))
            unit = units.get(to_int(row['BIRLIK_ID']))
            no_cat += category is None
            no_unit += unit is None
            Product.objects.update_or_create(
                legacy_id=int(row['ID']),
                defaults={
                    'name': translit(row['NOMI'].strip()),
                    'category': category or fallback_cat,
                    'base_unit': unit or fallback_unit,
                    'min_stock': to_decimal(row['LIMIT']),
                    'is_active': not to_bool(row['ARXIV']),
                },
            )
            count += 1

        self.stdout.write(self.style.SUCCESS(
            f"Ombor: {warehouse_count} ta, Mahsulot: {count} ta "
            f"(kategoriyasiz: {no_cat}, birligi yo'q: {no_unit})"
        ))
