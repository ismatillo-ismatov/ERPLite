from decimal import Decimal

DEFAULT_PRICE_TYPES = [
    {
        'name': 'Naqd',
        'code': 'CASH',
        'is_default': True,
        'is_active': True,
        'description': 'Naqd to‘lov uchun sotish narxi',
    },
    {
        'name': 'Muddatli',
        'code': 'INSTALLMENT',
        'is_default': False,
        'is_active': True,
        'description': 'Muddatli to‘lov uchun sotish narxi',
    },
    {
        'name': 'Ulgurji',
        'code': 'WHOLESALE',
        'is_default': False,
        'is_active': True,
        'description': 'Ulgurji (optom) sotish narxi',
    },
    {
        'name': 'Fondga',
        'code': 'FUND',
        'is_default': False,
        'is_active': True,
        'description': 'Fondga berish uchun sotish narxi',
    },
]

DEFAULT_MARKUP_CATEGORIES = [
    {
        'name': 'A',
        'percentage': Decimal('5.00'),
        'is_active': True,
        'description': 'A ustama toifasi (+5%)',
    },
    {
        'name': 'B',
        'percentage': Decimal('10.00'),
        'is_active': True,
        'description': 'B ustama toifasi (+10%)',
    },
    {
        'name': 'D',
        'percentage': Decimal('15.00'),
        'is_active': True,
        'description': 'D ustama toifasi (+15%)',
    },
]
