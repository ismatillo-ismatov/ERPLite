from collections import Counter
from decimal import Decimal

from django.core.management.base import BaseCommand
from rest_framework.exceptions import ValidationError

from contracts.models import ContractPayment
from finance.models import CashTransaction
from finance.services import record_cash_transaction
from sales.models import CashSale, CashSalePayment, CashSaleReturn


class Command(BaseCommand):
    help = (
        "Bazada oldindan mavjud bo‘lgan CashSale, CashSaleReturn va ContractPayment "
        "yozuvlarini idempotent tarzda CashTransaction va Cashbox bilan sinxronlaydi"
    )

    def handle(self, *args, **options):
        created_count = 0
        skipped_count = 0
        warning_count = 0

        # 1. Existing CashTransactions map for idempotency
        # Key: (entity_type, entity_id, source_type) -> Counter[(method, amount)]
        existing_map: dict[tuple[str, int, str], Counter] = {}
        for row in CashTransaction.objects.values(
            'cash_sale_id', 'contract_id', 'source_type', 'method', 'amount'
        ):
            if row['cash_sale_id'] is not None:
                key = ('sale', row['cash_sale_id'], row['source_type'])
            elif row['contract_id'] is not None:
                key = ('contract', row['contract_id'], row['source_type'])
            else:
                continue
            existing_map.setdefault(key, Counter())[(row['method'], row['amount'])] += 1

        def is_already_synced(entity_type: str, entity_id: int, source_type: str, method: str, amount: Decimal) -> bool:
            key = (entity_type, entity_id, source_type)
            counter = existing_map.get(key)
            sig = (method, amount)
            if counter and counter[sig] > 0:
                counter[sig] -= 1
                return True
            return False

        # Collect all historical events; process IN events first (chronologically), then OUT events
        in_events = []
        out_events = []

        # A) CashSalePayment for COMPLETED / PARTIALLY_RETURNED / RETURNED sales
        valid_sale_statuses = [
            CashSale.Status.COMPLETED,
            CashSale.Status.PARTIALLY_RETURNED,
            CashSale.Status.RETURNED,
        ]
        sale_payments = (
            CashSalePayment.objects.select_related(
                'sale', 'sale__branch', 'sale__created_by', 'sale__discount_approved_by'
            )
            .filter(sale__status__in=valid_sale_statuses)
            .order_by('created_at', 'id')
        )
        for sp in sale_payments:
            if sp.amount <= Decimal('0.00'):
                continue
            if is_already_synced(
                'sale',
                sp.sale_id,
                CashTransaction.SourceType.CASH_SALE,
                sp.method,
                sp.amount,
            ):
                skipped_count += 1
                continue
            actor = sp.sale.discount_approved_by or sp.sale.created_by
            in_events.append(
                (
                    sp.created_at,
                    sp.id,
                    dict(
                        branch=sp.sale.branch,
                        direction=CashTransaction.Direction.IN,
                        method=sp.method,
                        amount=sp.amount,
                        source_type=CashTransaction.SourceType.CASH_SALE,
                        cash_sale=sp.sale,
                        reference=sp.reference,
                        user=actor,
                        description=f"Naqd savdo {sp.sale.sale_number}",
                    ),
                )
            )

        # B) CashSaleReturn (OUT)
        sale_returns = (
            CashSaleReturn.objects.select_related('sale', 'sale__branch', 'created_by')
            .filter(refund_amount__gt=Decimal('0.00'))
            .order_by('created_at', 'id')
        )
        for ret in sale_returns:
            if is_already_synced(
                'sale',
                ret.sale_id,
                CashTransaction.SourceType.CASH_SALE_RETURN,
                ret.refund_method,
                ret.refund_amount,
            ):
                skipped_count += 1
                continue
            out_events.append(
                (
                    ret.created_at,
                    ret.id,
                    dict(
                        branch=ret.sale.branch,
                        direction=CashTransaction.Direction.OUT,
                        method=ret.refund_method,
                        amount=ret.refund_amount,
                        source_type=CashTransaction.SourceType.CASH_SALE_RETURN,
                        cash_sale=ret.sale,
                        reference=ret.sale.sale_number,
                        user=ret.created_by,
                        description=f"Vozvrat {ret.sale.sale_number}: {ret.reason}"[:255],
                    ),
                )
            )

        # C) ContractPayment (DOWN_PAYMENT, INSTALLMENT -> IN; REFUND -> OUT)
        kind_to_meta = {
            ContractPayment.PaymentKind.DOWN_PAYMENT: (
                CashTransaction.Direction.IN,
                CashTransaction.SourceType.CONTRACT_DOWN_PAYMENT,
                "Shartnoma boshlang‘ich to‘lovi",
            ),
            ContractPayment.PaymentKind.INSTALLMENT: (
                CashTransaction.Direction.IN,
                CashTransaction.SourceType.CONTRACT_INSTALLMENT,
                "Shartnoma oylik to‘lovi",
            ),
            ContractPayment.PaymentKind.REFUND: (
                CashTransaction.Direction.OUT,
                CashTransaction.SourceType.CONTRACT_REFUND,
                "Shartnoma bekor qilindi",
            ),
        }
        contract_payments = (
            ContractPayment.objects.select_related(
                'contract', 'contract__branch', 'created_by'
            )
            .filter(amount__gt=Decimal('0.00'))
            .order_by('created_at', 'id')
        )
        for cp in contract_payments:
            meta = kind_to_meta.get(cp.kind)
            if meta is None:
                continue
            direction, source_type, label = meta
            if is_already_synced(
                'contract', cp.contract_id, source_type, cp.method, cp.amount
            ):
                skipped_count += 1
                continue
            desc = f"{label} {cp.contract.contract_number}"
            if cp.note:
                desc = f"{desc}: {cp.note}"[:255]
            payload = dict(
                branch=cp.contract.branch,
                direction=direction,
                method=cp.method,
                amount=cp.amount,
                source_type=source_type,
                contract=cp.contract,
                reference=cp.reference or cp.contract.contract_number,
                user=cp.created_by,
                description=desc,
            )
            target_list = (
                in_events
                if direction == CashTransaction.Direction.IN
                else out_events
            )
            target_list.append((cp.created_at, cp.id, payload))

        in_events.sort(key=lambda item: (item[0], item[1]))
        out_events.sort(key=lambda item: (item[0], item[1]))

        for _, _, payload in in_events + out_events:
            try:
                record_cash_transaction(**payload)
                created_count += 1
            except ValidationError as exc:
                warning_count += 1
                self.stderr.write(
                    self.style.WARNING(
                        f"Sinxronlab bo‘lmadi ({payload.get('source_type')}, "
                        f"{payload.get('description')}): {exc.detail}"
                    )
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Sinxronlash yakunlandi: {created_count} ta yozuv qo‘shildi, "
                f"{skipped_count} ta allaqachon mavjud edi, "
                f"{warning_count} ta ogohlantirish."
            )
        )
