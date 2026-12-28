from decimal import Decimal
from io import BytesIO

from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

TITLE_FONT = Font(name='Calibri', size=14, bold=True, color='0F172A')
SUBTITLE_FONT = Font(name='Calibri', size=10, italic=True, color='475569')
SECTION_FONT = Font(name='Calibri', size=11, bold=True, color='1E3A8A')
HEADER_FONT = Font(name='Calibri', size=11, bold=True, color='FFFFFF')
HEADER_FILL = PatternFill(start_color='1E3A8A', end_color='1E3A8A', fill_type='solid')
TOTAL_FONT = Font(name='Calibri', size=11, bold=True, color='0F172A')
TOTAL_FILL = PatternFill(start_color='E2E8F0', end_color='E2E8F0', fill_type='solid')
SUBTOTAL_FILL = PatternFill(start_color='F1F5F9', end_color='F1F5F9', fill_type='solid')
BODY_FONT = Font(name='Calibri', size=10, color='0F172A')
BOLD_BODY_FONT = Font(name='Calibri', size=10, bold=True, color='0F172A')

THIN_SIDE = Side(style='thin', color='CBD5E1')
DOUBLE_BOTTOM = Side(style='medium', color='64748B')
CELL_BORDER = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
TOTAL_BORDER = Border(
    left=THIN_SIDE,
    right=THIN_SIDE,
    top=Side(style='thin', color='64748B'),
    bottom=DOUBLE_BOTTOM,
)

MONEY_FORMAT = '#,##0'
QTY_FORMAT = '#,##0.###'
PERCENT_FORMAT = '0.00"%"'


def _format_iso_date(iso_str: str) -> str:
    if not iso_str or len(iso_str) < 10:
        return iso_str or ''
    parts = iso_str[:10].split('-')
    if len(parts) == 3:
        return f'{parts[2]}.{parts[1]}.{parts[0]}'
    return iso_str


def _write_title_block(ws, title: str, period_text: str, branch_name: str, col_count: int):
    generated_at = timezone.localtime(timezone.now()).strftime('%d.%m.%Y %H:%M')
    last_col = get_column_letter(max(col_count, 2))

    ws.merge_cells(f'A1:{last_col}1')
    title_cell = ws['A1']
    title_cell.value = title
    title_cell.font = TITLE_FONT
    title_cell.alignment = Alignment(horizontal='left', vertical='center')
    ws.row_dimensions[1].height = 24

    meta_parts = [period_text]
    if branch_name:
        meta_parts.append(f'Filial: {branch_name}')
    meta_parts.append(f'Yaratildi: {generated_at}')

    ws.merge_cells(f'A2:{last_col}2')
    sub_cell = ws['A2']
    sub_cell.value = '  |  '.join(meta_parts)
    sub_cell.font = SUBTITLE_FONT
    sub_cell.alignment = Alignment(horizontal='left', vertical='center')
    ws.row_dimensions[2].height = 18


def _style_header_row(ws, row_idx: int, headers: list[str], right_cols: set[int] | None = None):
    right_cols = right_cols or set()
    ws.row_dimensions[row_idx].height = 24
    for col_idx, text in enumerate(headers, start=1):
        cell = ws.cell(row=row_idx, column=col_idx, value=text)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.border = CELL_BORDER
        cell.alignment = Alignment(
            horizontal='right' if col_idx in right_cols else 'left',
            vertical='center',
            wrap_text=True,
        )


def _style_data_row(
    ws,
    row_idx: int,
    values: list,
    *,
    money_cols: set[int] | None = None,
    qty_cols: set[int] | None = None,
    pct_cols: set[int] | None = None,
    int_cols: set[int] | None = None,
    is_total: bool = False,
    is_subtotal: bool = False,
):
    money_cols = money_cols or set()
    qty_cols = qty_cols or set()
    pct_cols = pct_cols or set()
    int_cols = int_cols or set()

    ws.row_dimensions[row_idx].height = 22 if is_total else 20
    for col_idx, val in enumerate(values, start=1):
        cell = ws.cell(row=row_idx, column=col_idx, value=val)
        if is_total:
            cell.font = TOTAL_FONT
            cell.fill = TOTAL_FILL
            cell.border = TOTAL_BORDER
        elif is_subtotal:
            cell.font = BOLD_BODY_FONT
            cell.fill = SUBTOTAL_FILL
            cell.border = CELL_BORDER
        else:
            cell.font = BODY_FONT
            cell.border = CELL_BORDER

        if col_idx in money_cols:
            cell.number_format = MONEY_FORMAT
            cell.alignment = Alignment(horizontal='right', vertical='center')
        elif col_idx in qty_cols:
            cell.number_format = QTY_FORMAT
            cell.alignment = Alignment(horizontal='right', vertical='center')
        elif col_idx in pct_cols:
            cell.number_format = PERCENT_FORMAT
            cell.alignment = Alignment(horizontal='right', vertical='center')
        elif col_idx in int_cols:
            cell.number_format = '#,##0'
            cell.alignment = Alignment(horizontal='right', vertical='center')
        else:
            cell.alignment = Alignment(horizontal='left', vertical='center')


def _auto_fit_columns(ws, min_width: int = 12, max_width: int = 44):
    col_widths: dict[int, int] = {}
    for row in ws.iter_rows(min_row=3):
        for cell in row:
            if cell.value is None:
                continue
            val = cell.value
            if isinstance(val, Decimal):
                text = f'{val:,.2f}'
            else:
                text = str(val)
            length = max((len(line) for line in text.splitlines()), default=0)
            col_widths[cell.column] = max(col_widths.get(cell.column, min_width), length + 4)

    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = min(
            max(width, min_width), max_width
        )


def _save_workbook_bytes(wb: Workbook) -> bytes:
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_pnl_excel(data: dict) -> bytes:
    wb = Workbook()
    period_text = (
        f"Davr: {_format_iso_date(data['date_from'])} — {_format_iso_date(data['date_to'])}"
    )
    branch_name = data.get('branch', {}).get('name') or 'Barcha filiallar'

    # Sheet 1: Foyda va Zarar (Accrual + Cash Flow)
    ws = wb.active
    ws.title = 'Foyda va Zarar'
    _write_title_block(ws, 'Foyda va Zarar (P&L) hisoboti', period_text, branch_name, 3)

    # Section 1: Accrual
    row = 4
    ws.cell(row=row, column=1, value='1. Hisoblangan foyda (Accrual)').font = SECTION_FONT
    row += 1
    _style_header_row(ws, row, ["Ko‘rsatkich", "Summa (so‘m)", "Izoh"], right_cols={2})
    row += 1

    accrual = data['accrual']
    accrual_rows = [
        ("Naqd savdo tushumi (vozvratlarsiz)", accrual['cash_sales_revenue'], '', False, False),
        ("Nasiya shartnomalar tushumi", accrual['contracts_revenue'], '', False, False),
        ("Jami tushum (Daromad)", accrual['total_revenue'], '', False, True),
        ("Sotilgan tovarlar tan narxi (COGS)", accrual['total_cogs'], '', False, False),
        (
            "Yalpi foyda (Gross Profit)",
            accrual['gross_profit'],
            f"Marja: {accrual['gross_margin_percent']}%",
            False,
            True,
        ),
        ("Operatsion xarajatlar", accrual['total_expenses'], '', False, False),
        ("JAMI SOF FOYDA (Net Profit)", accrual['net_profit'], '', True, False),
    ]
    for label, amount, note, is_total, is_subtotal in accrual_rows:
        _style_data_row(
            ws,
            row,
            [label, amount, note],
            money_cols={2},
            is_total=is_total,
            is_subtotal=is_subtotal,
        )
        row += 1

    # Section 2: Cash Flow
    row += 1
    ws.cell(row=row, column=1, value='2. Real kassa oqimi (Cash Flow)').font = SECTION_FONT
    row += 1
    _style_header_row(ws, row, ["Ko‘rsatkich", "Summa (so‘m)", "Izoh"], right_cols={2})
    row += 1

    cf = data['cash_flow']
    cf_rows = [
        ("Naqd savdo tushumlari (kassaga)", cf['cash_sales_in'], '', False, False),
        ("Shartnoma boshlang‘ich to‘lovlari", cf['contract_down_payments_in'], '', False, False),
        ("Shartnoma oylik to‘lovlari", cf['contract_installments_in'], '', False, False),
        ("Yalpi kassa kirimi", cf['gross_inflow'], '', False, True),
        ("Qaytarishlar (Vozvrat / Bekor qilish)", cf['refunds_out'], '', False, False),
        ("Sof kassa kirimi (Net Inflow)", cf['net_inflow'], '', False, True),
        ("Kassadan to‘langan xarajatlar", cf['expenses_out'], '', False, False),
        (
            "JAMI SOF OPERATSION PUL OQIMI",
            cf['net_operating_cash_flow'],
            '',
            True,
            False,
        ),
        (
            "Tasdiqlangan inkassatsiyalar (ma'lumot uchun)",
            cf['encashments_out'],
            "Xarajatga qo‘shilmaydi",
            False,
            False,
        ),
    ]
    for label, amount, note, is_total, is_subtotal in cf_rows:
        _style_data_row(
            ws,
            row,
            [label, amount, note],
            money_cols={2},
            is_total=is_total,
            is_subtotal=is_subtotal,
        )
        row += 1

    _auto_fit_columns(ws)

    # Sheet 2: Xarajatlar
    ws_exp = wb.create_sheet(title='Xarajatlar')
    _write_title_block(
        ws_exp, 'Xarajatlar kategoriyalar bo‘yicha', period_text, branch_name, 4
    )
    _style_header_row(
        ws_exp,
        4,
        ['Kategoriya', 'Soni', "Summa (so‘m)", 'Ulushi (%)'],
        right_cols={2, 3, 4},
    )
    row = 5
    total_count = 0
    total_amount = Decimal('0.00')
    for item in data['expenses_by_category']:
        _style_data_row(
            ws_exp,
            row,
            [item['category_name'], item['count'], item['amount'], item['share_percent']],
            int_cols={2},
            money_cols={3},
            pct_cols={4},
        )
        total_count += item['count']
        total_amount += item['amount']
        row += 1

    _style_data_row(
        ws_exp,
        row,
        [
            'JAMI',
            total_count,
            total_amount,
            Decimal('100.00') if total_amount > Decimal('0.00') else Decimal('0.00'),
        ],
        int_cols={2},
        money_cols={3},
        pct_cols={4},
        is_total=True,
    )
    _auto_fit_columns(ws_exp)

    return _save_workbook_bytes(wb)


def build_debtors_excel(data: dict) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = 'Qarzdorlar'

    period_text = f"Sana: {_format_iso_date(data['as_of'])}"
    branch_name = data.get('branch', {}).get('name') or 'Barcha filiallar'
    headers = [
        'Shartnoma №',
        'Filial',
        'Mijoz',
        'Telefon',
        'Qora ro‘yxat',
        'Eng eski muddat',
        'Kechikish (kun)',
        'Guruh',
        "Kechikkan summa (so‘m)",
        "Jami qoldiq qarz (so‘m)",
    ]
    _write_title_block(
        ws, 'Qarzdorlar tahlili (Aging Report)', period_text, branch_name, len(headers)
    )
    _style_header_row(ws, 4, headers, right_cols={7, 9, 10})

    row = 5
    for item in data['items']:
        _style_data_row(
            ws,
            row,
            [
                item['contract_number'],
                item['branch_name'],
                item['customer_name'],
                item['customer_phone'],
                'Ha' if item['is_blacklisted'] else 'Yo‘q',
                _format_iso_date(item['oldest_due_date']),
                item['overdue_days'],
                item['bucket_label'],
                item['overdue_amount'],
                item['remaining_amount'],
            ],
            int_cols={7},
            money_cols={9, 10},
        )
        row += 1

    summary = data['summary']
    _style_data_row(
        ws,
        row,
        [
            'JAMI',
            f"{summary['total_count']} ta shartnoma",
            '',
            '',
            '',
            '',
            '',
            '',
            summary['total_overdue_amount'],
            summary['total_remaining_amount'],
        ],
        money_cols={9, 10},
        is_total=True,
    )
    _auto_fit_columns(ws)
    return _save_workbook_bytes(wb)


def build_inventory_valuation_excel(data: dict) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = 'Ombor qiymati'

    period_text = f"Sana: {_format_iso_date(data['as_of'])}"
    branch_name = data.get('branch', {}).get('name') or 'Barcha filiallar'
    headers = [
        'Filial',
        'Ombor',
        'Mahsulot',
        'SKU',
        'Kategoriya',
        'Birlik',
        'Qoldiq',
        'Min. qoldiq',
        "O‘rtacha tan narx (so‘m)",
        "Jami qiymat (so‘m)",
        'Holat',
    ]
    _write_title_block(
        ws, 'Ombor qiymati hisoboti', period_text, branch_name, len(headers)
    )
    _style_header_row(ws, 4, headers, right_cols={7, 8, 9, 10})

    row = 5
    for item in data['items']:
        _style_data_row(
            ws,
            row,
            [
                item['branch_name'],
                item['warehouse_name'],
                item['product_name'],
                item['sku'],
                item['category_name'],
                item['unit_short_name'],
                item['quantity'],
                item['min_stock_level'],
                item['avg_cost'],
                item['total_value'],
                'Kam qoldiq' if item['is_low_stock'] else 'Yetarli',
            ],
            qty_cols={7, 8},
            money_cols={9, 10},
        )
        row += 1

    summary = data['summary']
    _style_data_row(
        ws,
        row,
        [
            'JAMI',
            f"{summary['total_items_count']} ta pozitsiya",
            '',
            '',
            '',
            '',
            summary['total_quantity'],
            '',
            '',
            summary['total_value'],
            f"Kam qoldiq: {summary['low_stock_count']}",
        ],
        qty_cols={7},
        money_cols={10},
        is_total=True,
    )
    _auto_fit_columns(ws)
    return _save_workbook_bytes(wb)


def build_sales_performance_excel(data: dict) -> bytes:
    wb = Workbook()
    period_text = (
        f"Davr: {_format_iso_date(data['date_from'])} — {_format_iso_date(data['date_to'])}"
    )
    branch_name = data.get('branch', {}).get('name') or 'Barcha filiallar'

    # Sheet 1: Filiallar
    ws_b = wb.active
    ws_b.title = 'Filiallar'
    b_headers = [
        'Filial',
        'Naqd savdo (soni)',
        "Naqd savdo (so‘m)",
        'Shartnomalar (soni)',
        "Shartnomalar (so‘m)",
        "Jami savdo (so‘m)",
        "Kassaga tushum (so‘m)",
        "Xarajatlar (so‘m)",
    ]
    _write_title_block(
        ws_b, 'Filiallar bo‘yicha savdo hisoboti', period_text, branch_name, len(b_headers)
    )
    _style_header_row(ws_b, 4, b_headers, right_cols={2, 3, 4, 5, 6, 7, 8})

    row = 5
    for item in data['by_branch']:
        _style_data_row(
            ws_b,
            row,
            [
                item['branch_name'],
                item['cash_sales_count'],
                item['cash_sales_amount'],
                item['contracts_count'],
                item['contracts_amount'],
                item['total_sales_amount'],
                item['collected_cash_amount'],
                item['expenses_amount'],
            ],
            int_cols={2, 4},
            money_cols={3, 5, 6, 7, 8},
        )
        row += 1

    totals = data['totals']
    _style_data_row(
        ws_b,
        row,
        [
            'JAMI',
            totals['cash_sales_count'],
            totals['cash_sales_amount'],
            totals['contracts_count'],
            totals['contracts_amount'],
            totals['total_sales_amount'],
            totals['collected_cash_amount'],
            totals['expenses_amount'],
        ],
        int_cols={2, 4},
        money_cols={3, 5, 6, 7, 8},
        is_total=True,
    )
    _auto_fit_columns(ws_b)

    # Sheet 2: Xodimlar
    ws_e = wb.create_sheet(title='Xodimlar')
    e_headers = [
        'Xodim',
        'Lavozim',
        'Filial',
        'Naqd savdo (soni)',
        "Naqd savdo (so‘m)",
        'Shartnomalar (soni)',
        "Shartnomalar (so‘m)",
        "Jami savdo (so‘m)",
    ]
    _write_title_block(
        ws_e, 'Xodimlar bo‘yicha savdo reytingi', period_text, branch_name, len(e_headers)
    )
    _style_header_row(ws_e, 4, e_headers, right_cols={4, 5, 6, 7, 8})

    row = 5
    e_cs_count = 0
    e_cs_amt = Decimal('0.00')
    e_ct_count = 0
    e_ct_amt = Decimal('0.00')
    e_total = Decimal('0.00')
    for item in data['by_employee']:
        _style_data_row(
            ws_e,
            row,
            [
                item['employee_name'],
                item['role_name'],
                item['branch_name'],
                item['cash_sales_count'],
                item['cash_sales_amount'],
                item['contracts_count'],
                item['contracts_amount'],
                item['total_sales_amount'],
            ],
            int_cols={4, 6},
            money_cols={5, 7, 8},
        )
        e_cs_count += item['cash_sales_count']
        e_cs_amt += item['cash_sales_amount']
        e_ct_count += item['contracts_count']
        e_ct_amt += item['contracts_amount']
        e_total += item['total_sales_amount']
        row += 1

    _style_data_row(
        ws_e,
        row,
        ['JAMI', '', '', e_cs_count, e_cs_amt, e_ct_count, e_ct_amt, e_total],
        int_cols={4, 6},
        money_cols={5, 7, 8},
        is_total=True,
    )
    _auto_fit_columns(ws_e)

    return _save_workbook_bytes(wb)
