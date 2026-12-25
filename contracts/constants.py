from decimal import Decimal

DEFAULT_INSTALLMENT_TARIFFS = [
    {
        'name': '3 oylik',
        'months': 3,
        'markup_percentage': Decimal('12.00'),
        'is_active': True,
        'description': "3 oylik muddatli to‘lov tarifi (+12%)",
    },
    {
        'name': '6 oylik',
        'months': 6,
        'markup_percentage': Decimal('24.00'),
        'is_active': True,
        'description': "6 oylik muddatli to‘lov tarifi (+24%)",
    },
    {
        'name': '12 oylik',
        'months': 12,
        'markup_percentage': Decimal('40.00'),
        'is_active': True,
        'description': "12 oylik muddatli to‘lov tarifi (+40%)",
    },
]
