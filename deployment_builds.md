# Production Deployment & Build Guide
**Project:** Laptop Retail and Repair Management System  
**Production Domain:** [saadcomm.isywarecloud.com](https://saadcomm.isywarecloud.com)  
**Backend API Domain:** [api.saadcomm.isywarecloud.com](https://api.saadcomm.isywarecloud.com)  
**Server Environment:** cPanel / CloudLinux with Node.js Selector & PostgreSQL

---

## ⚠️ 1. CRITICAL RULE #1: NEVER OVERWRITE `.env` ON CPANEL

### What happened & Why it breaks everything:
- In local development, the database user is usually `postgres` with password `admin123` and db `retail_repair_db`.
- On cPanel production, the database user is **`isywouhn_saadcomm_user`** and the database is **`isywouhn_saadcomm`**.
- If a deploy zip includes the local `.env` and is extracted on cPanel, it **overwrites the server's `.env`**.
- As a result, the backend attempts to connect to PostgreSQL with user `postgres`, throwing:
  ```text
  password authentication failed for user "postgres"
  GET /api/reports/dashboard 500 (Internal Server Error)
  GET /api/settings/company 500 (Internal Server Error)
  ```
  This makes the whole frontend appear empty or broken because no API calls can authenticate with the database.

### Exact Production `.env` Template for cPanel:
Path on server: `/home/isywouhn/api.saadcomm.isywarecloud.com/.env`

```env
PORT=5000
NODE_ENV=production

# cPanel PostgreSQL Credentials
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=isywouhn_saadcomm
DB_USER=isywouhn_saadcomm_user
DB_PASSWORD=!v*bR)$2FI?p5C6d
DB_SSL=false

# Security & CORS
JWT_SECRET=retail_repair_jwt_super_secure_secret_key_2026
JWT_EXPIRES_IN=7d
CORS_ORIGIN=*
```
> **IMPORTANT:** Ensure `DATABASE_URL=postgresql://postgres...` is **NOT** present in the cPanel `.env`.

---

## ⚠️ 2. CRITICAL RULE #2: DATABASE MIGRATIONS & TABLE OWNERSHIP

### What happened & Why `node scripts/...` failed:
When running `node scripts/migrate_transaction_registry.js` from the command line, PostgreSQL returned:
```text
Notice on: ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at ... must be owner of relation payments
```
- In PostgreSQL, only the **Table Owner** can run `ALTER TABLE` or `CREATE INDEX`.
- The tables (`invoices`, `payments`, etc.) are owned by cPanel master user **`isywouhn`**.
- The Node.js application connects via app user **`isywouhn_saadcomm_user`**, which does not have permission to alter table definitions owned by `isywouhn`.

### The Correct Way to Run Migrations:
Execute migrations directly via `psql` as the table owner `isywouhn`:

```bash
psql -d isywouhn_saadcomm << 'EOF'
-- 1. Add any new columns
ALTER TABLE payments ADD COLUMN IF NOT EXISTS request_key VARCHAR(100);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS is_initial BOOLEAN DEFAULT FALSE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS collected_by_id VARCHAR(50);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS collected_by_name VARCHAR(100);

-- 2. Backfill existing records
UPDATE payments SET is_initial = COALESCE(is_initial_settlement, FALSE) WHERE is_initial IS NULL OR (is_initial = FALSE AND is_initial_settlement = TRUE);
UPDATE payments SET paid_at = created_at WHERE paid_at IS NULL;
UPDATE payments SET collected_by_id = created_by WHERE collected_by_id IS NULL AND created_by IS NOT NULL;
UPDATE payments SET collected_by_name = created_by_name WHERE collected_by_name IS NULL AND created_by_name IS NOT NULL;

-- 3. Create performance indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_request_key ON payments(request_key) WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(date);
CREATE INDEX IF NOT EXISTS idx_invoices_branch_id ON invoices(branch_id);
CREATE INDEX IF NOT EXISTS idx_payments_branch_id ON payments(branch_id);

-- 4. Grant runtime permissions to the application user
GRANT ALL ON ALL TABLES IN SCHEMA public TO "isywouhn_saadcomm_user";
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO "isywouhn_saadcomm_user";
EOF
```

---

## 💻 3. CPANEL TERMINAL & NODE.JS VIRTUAL ENVIRONMENT

When running commands in the cPanel Terminal:
- Typing `node -v` directly will give `bash: node: command not found` because Node.js runs in a virtual environment (`nodevenv`).
- **To activate Node.js in terminal**, run:
  ```bash
  source ~/nodevenv/api.saadcomm.isywarecloud.com/*/bin/activate
  cd /home/isywouhn/api.saadcomm.isywarecloud.com
  ```
- Once activated, `node` and `npm` will work as expected.

---

## 📦 4. PACKAGING RULES (HOW BUILDS ARE PREPARED)

### Frontend Build (`frontend_cpanel_build.zip`)
- Next.js is configured for static export (`output: 'export'` in `next.config.js`).
- Build command:
  ```bash
  cd frontend
  npm run build
  ```
- Output directory: `frontend/out/`
- Zip package created from `frontend/out/*` including `.htaccess`.

### Backend Package (`backend_cpanel_deploy.zip`)
When packing the backend zip, the packaging script **MUST STRICTLY EXCLUDE**:
1. `node_modules` (huge and platform-dependent)
2. `.env` and any `.env.*` files (prevents overwriting cPanel production config)
3. `whatsapp_auth_session` (session tokens must remain on the server)
4. `.git` and `*.log` files

---

## 🚀 5. STANDARD DEPLOYMENT CHECKLIST (STEP-BY-STEP)

Whenever deploying new changes to production, follow these steps in order:

### Step 1: Build & Package Locally
1. Run `npm run build` in `frontend/`.
2. Generate `frontend_cpanel_build.zip` from `frontend/out/`.
3. Generate `backend_cpanel_deploy.zip` from `backend/` (ensuring `.env` is excluded).

### Step 2: Upload to cPanel
1. In cPanel **File Manager**:
   - Upload `frontend_cpanel_build.zip` to the frontend document root (e.g. `public_html` or domain root) and extract it.
   - Upload `backend_cpanel_deploy.zip` to `/home/isywouhn/api.saadcomm.isywarecloud.com/` and extract it.

### Step 3: Verify `.env` File
- In File Manager, inspect `/home/isywouhn/api.saadcomm.isywarecloud.com/.env`.
- Ensure `DB_USER=isywouhn_saadcomm_user` and `DB_PASSWORD` is intact.

### Step 4: Run Migrations (if schema changes exist)
- In cPanel Terminal, run the `psql -d isywouhn_saadcomm` migration block.

### Step 5: Restart Backend Application
- Go to cPanel **Setup Node.js App**.
- Locate `api.saadcomm.isywarecloud.com` and click **Restart**.

### Step 6: Verify in Browser
- Open [saadcomm.isywarecloud.com](https://saadcomm.isywarecloud.com) in browser.
- Press **`Ctrl + F5`** (Hard Refresh) to clear browser cache and load fresh JS chunks.
- Test login, Dashboard, POS, Inventory, and Sales & Purchases registers.

---

## 🛠️ 6. QUICK TROUBLESHOOTING MATRIX

| Symptom / Error | Root Cause | Fix |
| :--- | :--- | :--- |
| `password authentication failed for user "postgres"` | Local `.env` accidentally overwrote cPanel `.env`. | Edit `.env` in cPanel, put `DB_USER=isywouhn_saadcomm_user` and correct password, then restart backend. |
| `column p.paid_at does not exist` | New columns from migration have not been applied to database. | Run the `psql -d isywouhn_saadcomm` migration block in cPanel terminal. |
| `must be owner of relation <table_name>` | Attempted to alter tables using app DB user instead of table owner `isywouhn`. | Run migration via `psql -d isywouhn_saadcomm` in terminal. |
| `bash: node: command not found` | Node virtual environment not activated in terminal. | Run `source ~/nodevenv/api.saadcomm.isywarecloud.com/*/bin/activate`. |
| `TypeError: b[e] is not a function` or stale chunks | Browser cached old JS chunks from previous build. | Hard refresh in browser (`Ctrl + Shift + R` or `Ctrl + F5`). |

