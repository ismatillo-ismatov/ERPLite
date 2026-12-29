from rest_framework import permissions

PERMISSION_CATALOG = [
    # Ombor (inventory)
    {
        'code': 'inventory.view',
        'group': 'inventory',
        'group_label': 'Ombor',
        'label': "Ombor, mahsulot va qoldiqlarni ko‘rish",
    },
    {
        'code': 'inventory.manage',
        'group': 'inventory',
        'group_label': 'Ombor',
        'label': "Mahsulot, ombor va kirim-chiqimlarni boshqarish",
    },
    {
        'code': 'inventory.count',
        'group': 'inventory',
        'group_label': 'Ombor',
        'label': "Sanoq ochish, boshlash va sanash",
    },
    {
        'code': 'inventory.complete_count',
        'group': 'inventory',
        'group_label': 'Ombor',
        'label': "Sanoqni yakunlash (tasdiqlash)",
    },
    # Mijozlar (customers)
    {
        'code': 'customers.view',
        'group': 'customers',
        'group_label': 'Mijozlar',
        'label': "Mijozlarni ko‘rish",
    },
    {
        'code': 'customers.manage',
        'group': 'customers',
        'group_label': 'Mijozlar',
        'label': "Mijoz qo‘shish va tahrirlash",
    },
    {
        'code': 'customers.blacklist',
        'group': 'customers',
        'group_label': 'Mijozlar',
        'label': "Mijozni qora ro‘yxatga kiritish / chiqarish",
    },
    # Naqd savdo (sales)
    {
        'code': 'sales.view',
        'group': 'sales',
        'group_label': 'Naqd savdo',
        'label': "Naqd savdolarni ko‘rish",
    },
    {
        'code': 'sales.create',
        'group': 'sales',
        'group_label': 'Naqd savdo',
        'label': "Naqd savdo qilish (kassa)",
    },
    {
        'code': 'sales.approve_discount',
        'group': 'sales',
        'group_label': 'Naqd savdo',
        'label': "Chegirmani tasdiqlash / rad etish (Admin)",
    },
    {
        'code': 'sales.refund',
        'group': 'sales',
        'group_label': 'Naqd savdo',
        'label': "Sotilgan tovarni qaytarish (Vozvrat)",
    },
    # Shartnomalar (contracts)
    {
        'code': 'contracts.view',
        'group': 'contracts',
        'group_label': 'Shartnomalar',
        'label': "Mijozlar va shartnomalarni ko‘rish",
    },
    {
        'code': 'contracts.manage',
        'group': 'contracts',
        'group_label': 'Shartnomalar',
        'label': "Shartnoma tuzish va tahrirlash",
    },
    {
        'code': 'contracts.manage_tariffs',
        'group': 'contracts',
        'group_label': 'Shartnomalar',
        'label': "Nasiya tariflarini (muddat va ustama foizlarini) boshqarish",
    },
    {
        'code': 'contracts.accept_payment',
        'group': 'contracts',
        'group_label': 'Shartnomalar',
        'label': "Shartnoma bo‘yicha oylik to‘lov qabul qilish",
    },
    {
        'code': 'contracts.cancel',
        'group': 'contracts',
        'group_label': 'Shartnomalar',
        'label': "Shartnomani bekor qilish va tovarni qaytarish",
    },
    # Sotish narxlari (pricing)
    {
        'code': 'pricing.view',
        'group': 'pricing',
        'group_label': 'Sotish narxlari',
        'label': "Sotish narxlari va narxlar tarixini ko‘rish",
    },
    {
        'code': 'pricing.manage',
        'group': 'pricing',
        'group_label': 'Sotish narxlari',
        'label': "Narx turlari va sotish narxlarini belgilash",
    },
    {
        'code': 'pricing.allow_below_cost',
        'group': 'pricing',
        'group_label': 'Sotish narxlari',
        'label': "Tan narxidan past narx belgilash (Admin ruxsati)",
    },
    # Kassa (finance)
    {
        'code': 'finance.view_cash',
        'group': 'finance',
        'group_label': 'Kassa',
        'label': "Kassa qoldiqlari va harakatlarini ko‘rish",
    },
    {
        'code': 'finance.manage_cash',
        'group': 'finance',
        'group_label': 'Kassa',
        'label': "Qo‘lda kirim/chiqim qilish va inkassatsiya yuborish",
    },
    {
        'code': 'finance.confirm_encashment',
        'group': 'finance',
        'group_label': 'Kassa',
        'label': "Inkassatsiyani qabul qilish / rad etish (Buxgalter / Admin)",
    },
    # Xarajatlar (expenses)
    {
        'code': 'expenses.view',
        'group': 'expenses',
        'group_label': 'Xarajatlar',
        'label': "Xarajatlarni ko‘rish",
    },
    {
        'code': 'expenses.create',
        'group': 'expenses',
        'group_label': 'Xarajatlar',
        'label': "Xarajat kiritish",
    },
    {
        'code': 'expenses.cancel',
        'group': 'expenses',
        'group_label': 'Xarajatlar',
        'label': "Xarajatni bekor qilish",
    },
    {
        'code': 'expenses.manage_categories',
        'group': 'expenses',
        'group_label': 'Xarajatlar',
        'label': "Xarajat kategoriyalarini boshqarish",
    },
    # Hisobotlar (reports)
    {
        'code': 'reports.view_dashboard',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Dashboardni ko‘rish",
    },
    {
        'code': 'reports.view_pnl',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Foyda va Zarar (P&L) hisobotini ko‘rish",
    },
    {
        'code': 'reports.view_debtors',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Qarzdorlar tahlilini ko‘rish",
    },
    {
        'code': 'reports.view_inventory',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Ombor qiymati hisobotini ko‘rish",
    },
    {
        'code': 'reports.view_sales_performance',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Filiallar va xodimlar savdo hisobotini ko‘rish",
    },
    {
        'code': 'reports.export_excel',
        'group': 'reports',
        'group_label': 'Hisobotlar',
        'label': "Hisobotlarni Excel (.xlsx) ga eksport qilish",
    },
    # Sozlamalar (settings)
    {
        'code': 'settings.view',
        'group': 'settings',
        'group_label': 'Sozlamalar',
        'label': "Sozlamalarni ko‘rish",
    },
    {
        'code': 'settings.manage',
        'group': 'settings',
        'group_label': 'Sozlamalar',
        'label': "Kompaniya, filial, ombor va ma'lumotnomalarni boshqarish",
    },
    # Xodimlar va Huquqlar (accounts)
    {
        'code': 'accounts.manage_users',
        'group': 'accounts',
        'group_label': 'Xodimlar va Huquqlar',
        'label': "Xodimlarni boshqarish (qo‘shish, bloklash, parol tiklash)",
    },
    {
        'code': 'accounts.manage_roles',
        'group': 'accounts',
        'group_label': 'Xodimlar va Huquqlar',
        'label': "Lavozimlar va huquqlarni boshqarish",
    },
    # Audit va Backup (audit)
    {
        'code': 'audit.view',
        'group': 'audit',
        'group_label': 'Audit va Backup',
        'label': "Audit jurnalini ko‘rish",
    },
    {
        'code': 'audit.manage_backups',
        'group': 'audit',
        'group_label': 'Audit va Backup',
        'label': "Baza zaxira nusxasini (Backup) yaratish va yuklab olish",
    },
]

ALL_PERMISSION_CODES = [item['code'] for item in PERMISSION_CATALOG]
VALID_PERMISSION_CODES = frozenset(ALL_PERMISSION_CODES)
ALL_PERMISSIONS = VALID_PERMISSION_CODES

DEFAULT_ROLES = [
    {
        'name': 'Admin',
        'description': 'Tizim administratori (barcha ruxsatlar va barcha filiallar)',
        'permissions': list(ALL_PERMISSION_CODES),
        'can_view_all_branches': True,
        'is_admin': True,
        'is_system': True,
    },
    {
        'name': 'Omborchi',
        'description': 'Ombor, mahsulot va sanoq operatsiyalari xodimi',
        'permissions': [
            'inventory.view',
            'inventory.manage',
            'inventory.count',
            'pricing.view',
            'reports.view_dashboard',
        ],
        'can_view_all_branches': False,
        'is_admin': False,
        'is_system': False,
    },
    {
        'name': 'Shartnomachi',
        'description': 'Mijozlar va shartnomalar bilan ishlovchi xodim',
        'permissions': [
            'inventory.view',
            'customers.view',
            'customers.manage',
            'sales.view',
            'sales.create',
            'contracts.view',
            'contracts.manage',
            'contracts.accept_payment',
            'pricing.view',
            'finance.view_cash',
            'finance.manage_cash',
            'expenses.view',
            'expenses.create',
            'reports.view_dashboard',
            'reports.view_debtors',
        ],
        'can_view_all_branches': False,
        'is_admin': False,
        'is_system': False,
    },
    {
        'name': 'Buxgalter',
        'description': 'Barcha filiallar kassasi, inkassatsiya va xarajatlarni nazorat qiluvchi xodim',
        'permissions': [
            'finance.view_cash',
            'finance.confirm_encashment',
            'expenses.view',
            'expenses.cancel',
            'expenses.manage_categories',
            'sales.view',
            'contracts.view',
            'pricing.view',
            'reports.view_dashboard',
            'reports.view_pnl',
            'reports.view_debtors',
            'reports.view_inventory',
            'reports.view_sales_performance',
            'reports.export_excel',
            'audit.view',
        ],
        'can_view_all_branches': True,
        'is_admin': False,
        'is_system': False,
    },
]


class HasERPPermission(permissions.BasePermission):
    """
    View'da belgilangan ruxsat kodini `request.user.has_erp_perm(...)` orqali tekshiradi.
    Qo'llab-quvvatlanadigan atributlar:
    - `action_permissions`: dict (masalan: {'complete': 'inventory.complete_count'})
    - `required_permission`: str (barcha metodlar uchun yagona ruxsat)
    - `read_permission`: str (GET/HEAD/OPTIONS uchun)
    - `write_permission`: str (POST/PUT/PATCH/DELETE uchun)
    """

    def get_required_permission(self, request, view):
        action_permissions = getattr(view, 'action_permissions', None)
        action = getattr(view, 'action', None)
        if action_permissions and action in action_permissions:
            return action_permissions[action]

        required_permission = getattr(view, 'required_permission', None)
        if required_permission:
            return required_permission

        if request.method in permissions.SAFE_METHODS:
            return getattr(view, 'read_permission', None)
        return getattr(view, 'write_permission', None)

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False

        perm_code = self.get_required_permission(request, view)
        if not perm_code:
            return False

        if isinstance(perm_code, (list, tuple, set, frozenset)):
            return any(user.has_erp_perm(code) for code in perm_code)

        return user.has_erp_perm(perm_code)
