# ERPLite — Retail, Inventory & Installment Sales ERP

**ERPLite** is a full-stack, multi-branch ERP system built for small and medium retail businesses (such as mobile phone and electronics stores). It covers the complete operational lifecycle: serialized inventory (IMEI) tracking, automated markup pricing, POS cash sales, penalty-free installment contracts (*Nasiya*), branch cashboxes with two-step encashment, dual-basis P&L reporting (Accrual vs. Cash Flow), thermal/A4 document printing, immutable audit logging, and automated PostgreSQL backups.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.2-092E20?logo=django&logoColor=white)
![DRF](https://img.shields.io/badge/Django_REST_Framework-API-A30000)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Core Modules & Features

### 1. Multi-Branch Access Control (RBAC)
* Role-based granular permissions across all modules (`Admin`, `Buxgalter` / Accountant, `Shartnomachi` / Sales & Contracts, `Omborchi` / Warehouse Manager).
* Strict branch-level data isolation enforced on the backend (`can_view_all_branches()`), preventing unauthorized cross-branch queries or mutations.

### 2. Inventory & Serial / IMEI Tracking (`inventory`)
* Multi-branch, multi-warehouse stock management with moving average cost calculation.
* Individual serial number / IMEI lifecycle tracking (`IN_STOCK` → `SOLD` → `IN_STOCK` on return).
* Full stock movement ledger, physical inventory count (*Sanoq*) reconciliation, and low-stock threshold alerts.

### 3. Dynamic Pricing Engine (`pricing`)
* Supports multiple price tiers (`Cash`, `Installment`, `Wholesale`, `Fund`).
* Category-based markup rules with automatic recalculation and upward rounding to the nearest `1,000` currency unit.

### 4. Customers & Credit Eligibility (`customers`)
* Customer registry with passport, PINFL, workplace, contact details, and blacklist management.
* Server-side credit validation blocking installment contracts for blacklisted customers or profiles missing identity documents.

### 5. POS Cash Sales (`sales`)
* Split payments across `Cash`, `Card / Terminal`, and `Bank/P2P Transfer`.
* Manager discount approval workflow (`PENDING_DISCOUNT` → `COMPLETED` / `REJECTED`) with automatic stock and cashbox synchronization only upon finalization.
* Full and partial sales returns (*Vozvrat*) restoring stock, IMEIs, and refunding cashboxes atomically.

### 6. Penalty-Free Installment Contracts (`contracts`)
* Sharia-compliant fixed-price installment model: upfront markup tariff (e.g., 3 / 6 / 12 months) applied to the total price with **zero late penalties** (overdue days and amounts are tracked strictly for collection visibility).
* Optional down payment (including split payment) with monthly schedules starting the following month and accurate month-end date handling (e.g., Jan 31 → Feb 28 → Mar 31).
* **FIFO payment allocation:** incoming installment payments automatically close the oldest unpaid schedules first and record granular allocation logs.
* Contract cancellation returns serialized items to inventory and logs refund transactions.

### 7. Cashboxes, Expenses & Two-Step Encashment (`finance`)
* Automatic per-branch cashbox tracking separate balances for `Cash`, `Card`, and `Transfer`.
* Immutable `CashTransaction` ledger automatically synced with sales, returns, contract payments, refunds, and expenses.
* Categorized expense tracking with cancellation/reversal support.
* **Two-step encashment (cash handover):** branch staff submit a handover (`PENDING`), while only an `Accountant` or `Admin` can confirm or reject it—preventing premature balance deductions and double-spending of pending funds.

### 8. Dashboard, Financial Reports & Excel Export (`reports`)
* **Executive Dashboard:** KPI cards, Action Center (pending discounts, pending encashments, low stock, overdue contracts), inflow vs. expense charts, and payment method breakdown.
* **Dual P&L Report:** side-by-side **Accrual Profit** (recognized on contract signing) and **Real Cash Flow** (actual cash collected), excluding encashments from operating expenses.
* **Debtors Aging Report:** overdue receivables grouped by `1–7`, `8–30`, `31–60`, and `60+` days.
* **Inventory Valuation & Performance:** real-time warehouse stock valuation plus branch and employee sales rankings.
* One-click formatted `.xlsx` export for all reports via `openpyxl`.

### 9. Printing, Settings, Audit Log & Backups (`accounts`, `audit`)
* **Zero-dependency Printing:** isolated iframe print engine supporting `80mm`/`58mm` thermal receipts (POS sales & installment payment receipts) and `A4` legal installment contracts with schedules and signature blocks.
* **Company Settings:** manage store identity, legal details, receipt headers/footers, contract terms, branches, warehouses, units, and categories without Django Admin.
* **Append-Only Audit Log:** records critical actions (`before_data` / `after_data` JSON diffs) inside business transactions; `UPDATE` and `DELETE` are blocked at both model/queryset and API levels.
* **PostgreSQL Backups:** manual UI-triggered backups, downloadable `.sql.gz` archives, automated daily cron script (`pg_dump`), and 30-day retention cleanup.

---

## Engineering & Security Highlights

* **Financial Precision:** All monetary and quantity calculations strictly use Python `Decimal` (`float` is prohibited).
* **Concurrency & Atomicity:** All stock, balance, and schedule mutations run inside `@transaction.atomic` blocks with row-level locking (`select_for_update()`).
* **Data Integrity:** `DELETE` endpoints are disabled (`405 Method Not Allowed`) across master and financial resources; records are deactivated or reversed via explicit business actions (`cancel`, `return`, `reject`), and foreign keys use `on_delete=models.PROTECT`.
* **Service Layer Pattern:** Business logic lives cleanly inside `services.py` modules rather than views or serializers, keeping API handlers thin and testable.
* **Automated Test Suite:** Unit and API integration tests covering RBAC, branch isolation, FIFO schedules, P&L accuracy, double-spend prevention, audit immutability, and transaction rollbacks.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.12, Django 5.2, Django REST Framework, SimpleJWT, `openpyxl` |
| **Frontend** | React, Vite, Tailwind CSS, custom `FormattedNumberInput` & Print Preview engine |
| **Database** | PostgreSQL 17 |
| **Infrastructure** | Docker, Docker Compose, automated `pg_dump` + `gzip` backup scripts |

---

## Project Structure

```text
erplite/
├── backend/
│   ├── accounts/       # Custom User, RBAC roles/permissions, CompanySettings
│   ├── inventory/      # Branches, Warehouses, Products, IMEI/Serials, Stock Movements, Counts
│   ├── pricing/        # Price types, Markup categories, Automated price calculation
│   ├── customers/      # Customer profiles, Credit eligibility & Blacklist
│   ├── sales/          # POS Cash sales, Split payments, Discount approvals, Returns
│   ├── contracts/      # Installment tariffs, Contracts, FIFO Schedules, Payments
│   ├── finance/        # Branch Cashboxes, Immutable Ledger, Expenses, 2-Step Encashment
│   ├── reports/        # Dashboard, Accrual/Cash-Flow P&L, Aging, Valuation, Excel export
│   ├── audit/          # Append-only AuditLog, PostgreSQL Backup service & endpoints
│   └── config/         # Django settings, URLs, WSGI/ASGI
├── frontend/
│   └── src/            # React pages, FormattedNumberInput, Print templates (80mm / A4)
├── scripts/
│   ├── daily_backup.sh
│   ├── restore_backup.sh
│   └── BACKUP_SETUP.md
└── docker-compose.yml
```

---

## Screenshots

> Add your screenshots to `docs/screenshots/` and update the links below.

| Dashboard | Installment Contract & FIFO Schedule |
| :---: | :---: |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Contract Details](docs/screenshots/contract-detail.png) |

| Reports (Accrual vs. Cash Flow) | Cashbox & Encashment |
| :---: | :---: |
| ![Reports](docs/screenshots/reports.png) | ![Finance](docs/screenshots/finance.png) |

---

## Quick Start (Docker)

### 1. Clone the repository
```bash
git clone [https://github.com/ismatillo-ismatov/ERPLite
cd erplite
```

### 2. Configure environment variables
Create a `.env` file from the example template:
```bash
cp .env.example .env
```

### 3. Build and start containers
```bash
docker compose up -d --build
```

### 4. Run migrations and seed initial data
```bash
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py seed_roles
docker compose exec backend python manage.py seed_installment_tariffs
docker compose exec backend python manage.py seed_finance
docker compose exec backend python manage.py createsuperuser
```

### 5. Access the application
* **Frontend:** `http://localhost:5173`
* **Backend API:** `http://localhost:8000/api/`

---

## Running Tests & Backups

### Run the full backend test suite
```bash
docker compose exec backend python manage.py test
```

### Create a manual database backup
```bash
docker compose exec backend python manage.py create_db_backup
```

For daily automated backups via `cron` and database restoration instructions, see [`scripts/BACKUP_SETUP.md`](scripts/BACKUP_SETUP.md).

---

## License

This project is open for portfolio review and commercial licensing inquiries.
