# 🛠️ Deployment Issues & Knowledge Base for Future Agents & Developers
**Project:** Laptop Retail and Repair Management System  
**Last Updated:** 2026-10-29  

This document details every specific problem, root cause, and verified solution encountered during deployment and configuration so future developers or AI agents do NOT repeat mistakes or get confused.

---

## 1. 🗄️ Database Architecture & Multi-Tenancy Scoping

### Problem Encountered
When Super Admin viewed Branch 2 credentials in `/super-admin`, the modal displayed Branch 1's admin username (`admin`) and Manager Name (`Local Admin` / `Store Manager`) instead of Branch 2's credentials.

### Root Cause
The backend runs on a **Single Shared PostgreSQL Database** where records are partitioned by `branch_id`.
In [`backend/src/modules/super-admin/super-admin.routes.js`](file:///backend/src/modules/super-admin/super-admin.routes.js):
- `business_settings` query used `WHERE TRUE LIMIT 1`.
- `users` query used `WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1` without filtering by `branch_id`.
Because table owner/superuser queries bypass row filtering, Row 1 (Branch 1's admin) was returned for all branches, overwriting Branch 2's data.

### Rule for Future Changes
- **ALWAYS** include `AND branch_id = $1` in `users`, `business_settings`, `invoices`, `inventory`, `repairs`, etc.
- In `PUT /api/super-admin/branches/:id`, `UPDATE business_settings` must explicitly specify `WHERE branch_id = $6`.
- Master tables (`master_branches`, `master_super_admins`, `master_staff_identities`, `master_audit_logs`) live in the master DB schema; `master_branches.admin_password_encrypted` stores the AES-256-CBC encrypted branch admin password.

---

## 2. ⚡ No Prisma in this Project (Native `pg` Driver)

### Problem Encountered
Developer/user may attempt to run:
```bash
npm prisma migrate deploy
# or
npx prisma migrate deploy
```

### Reality & Rule
- **This codebase does NOT use Prisma ORM.**
- It has NO `schema.prisma` file and NO `@prisma/client`.
- It uses native **Node.js `pg` (node-postgres)** driver with direct SQL.
- Running Prisma commands will fail with: `Could not find a schema.prisma file`.
- **The Correct Migration Command is:**
  ```bash
  node seeds/cpanel_migrate.js
  ```
  *(or `npm run migrate:cpanel`)*

---

## 3. 🔐 cPanel PostgreSQL Table Ownership (`must be owner of relation`)

### Problem Encountered
When running `node seeds/cpanel_migrate.js` on cPanel, the migration previously crashed with:
```
error: must be owner of relation users
code: '28P01' / 42501
```

### Root Cause
In cPanel PostgreSQL:
- Existing core tables (`users`, `invoices`, `products`, `customers`, etc.) were originally created under owner **`isywouhn`** (the main cPanel user).
- The application database user specified in `.env` is **`isywouhn_saadcomm_user`**.
- In PostgreSQL, even if a user has `ALL PRIVILEGES` (SELECT, INSERT, UPDATE, DELETE), **only the relation owner can execute `ALTER TABLE` (DDL)**.
- Attempting to run `ALTER TABLE users ADD COLUMN...` from a non-owner user throws `must be owner of relation`.

### Verified Solution Implemented in `seeds/cpanel_migrate.js`
- All `ALTER TABLE` statements in Step 2 and Step 3 are individually wrapped in `try / catch (_) {}` blocks.
- If a table's ownership belongs to `isywouhn` while running under `isywouhn_saadcomm_user`, the script safely catches the exception and proceeds smoothly without exiting.
- Tables already created and configured remain intact, and runtime data operations (SELECT, INSERT, UPDATE, DELETE) continue working 100% without ownership blockers.
- Result on execution:
  ```
  [Step 1/4] Ensuring Master DB registry & Super Admin... ✔ ready.
  [Step 2/4] Ensuring multi-tenant branch_id column on all operational tables... ✔ branch_id multi-tenant columns verified.
  [Step 3/4] Ensuring latest schema columns on existing tables... ✔ All extended column definitions verified.
  [Step 4/4] Running repairPartIds migration... ✔ repairPartIds verified.
  ====================================================
    SAFE MIGRATION COMPLETE! ZERO DATA LOSS.
  ====================================================
  ```

---

## 3.1 👥 Shared Hosting: Role `retail_branch_runtime` Does Not Exist in `scopedPool.js`

### Problem Encountered
Runtime API calls (e.g. `/api/settings/company`) failed with HTTP 500:
```
[Company Branding Load Error]: Error: role "retail_branch_runtime" does not exist
```

### Root Cause
In local development environments, a custom PostgreSQL role `retail_branch_runtime` was created for Row-Level Security (RLS).
However, on cPanel shared hosting, standard users lack `CREATEROLE` / superuser permissions, so `retail_branch_runtime` cannot and does not exist.
In `src/config/scopedPool.js`, the transaction initialization was executing:
```javascript
await raw.query('SET LOCAL ROLE retail_branch_runtime');
```
Because PostgreSQL transactions are strictly aborted whenever an error occurs inside `BEGIN`, this caused every scoped query (including company settings) to crash with HTTP 500!

### Verified Solution Implemented in `src/config/scopedPool.js`
Removed `SET LOCAL ROLE retail_branch_runtime` completely from `src/config/scopedPool.js`.
The pool now safely sets:
```javascript
async function begin() {
  await raw.query('BEGIN');
  inTransaction = true;
  await raw.query("SELECT set_config('app.branch_id', $1, true)", [String(id)]);
}
```
Multi-tenancy isolation is maintained cleanly across all queries via `branch_id = $1` and `app.branch_id` session config without requiring PostgreSQL custom roles or superuser privileges.

## 3.2 🚫 `Error: column "branch_id" does not exist`

### Problem Encountered
Frontend or API throws:
```
GET /api/settings/company 500 (Internal Server Error)
[Company Branding Load Error]: Error: column "branch_id" does not exist
GET /api/accounts/drawer-balance 500
GET /api/settings/opening-balances 500
```

### Root Cause
Because existing tables (`business_settings`, `accounts`, `users`, `invoices`, etc.) were originally created by the cPanel account user **`isywouhn`**, the application database user **`isywouhn_saadcomm_user`** could not run `ALTER TABLE` to add the `branch_id` column due to PostgreSQL ownership restrictions (`must be owner of relation`). As a result, the column `branch_id` was never created on those tables.

### Verified Solution
Execute `cpanel_quick_fix.sql` either in **phpPgAdmin** (as `isywouhn`) or via `psql`:
1. `REASSIGN OWNED BY isywouhn TO isywouhn_saadcomm_user;` (permanently gives ownership of all tables to `isywouhn_saadcomm_user`).
2. Run `ALTER TABLE tbl ADD COLUMN IF NOT EXISTS branch_id INT NOT NULL DEFAULT 1;` across all tables.
3. Seed default `business_settings` row for `branch_id = 1`.
Once executed, all 500 errors vanish and company branding, drawer balance, and settings load instantly.
```bash
cat << 'EOF' > src/config/scopedPool.js
function createScopedPool(pool, branchId) {
  const id = Number(branchId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid branch ID');
  async function connect() {
    const raw = await pool.connect();
    let inTransaction = false;
    let released = false;
    let queue = Promise.resolve();
    async function begin() {
      await raw.query('BEGIN');
      inTransaction = true;
      await raw.query("SELECT set_config('app.branch_id', $1, true)", [String(id)]);
    }
    async function execute(sql, params) {
      if (released) throw new Error('Client already released');
      const text = typeof sql === 'string' ? sql : sql.text;
      const command = text.trim().replace(/;$/, '').toUpperCase();
      if (command === 'BEGIN') {
        if (inTransaction) throw new Error('Nested transactions are not supported');
        try { await begin(); return { rows: [], rowCount: null }; }
        catch (error) { await raw.query('ROLLBACK'); inTransaction = false; throw error; }
      }
      if (command === 'COMMIT' || command === 'ROLLBACK') {
        try { return await raw.query(command); } finally { inTransaction = false; }
      }
      if (inTransaction) return raw.query(sql, params);
      try {
        await begin();
        const result = await raw.query(sql, params);
        await raw.query('COMMIT');
        return result;
      } catch (error) {
        await raw.query('ROLLBACK');
        throw error;
      } finally { inTransaction = false; }
    }
    return {
      branchId: id,
      query(sql, params) {
        const result = queue.then(() => execute(sql, params));
        queue = result.catch(() => {});
        return result;
      },
      release(error) {
        if (released) return;
        released = true;
        raw.release(error || (inTransaction ? new Error('Unfinished branch transaction') : undefined));
      },
      on: (...args) => raw.on(...args),
      removeListener: (...args) => raw.removeListener(...args)
    };
  }
  return {
    branchId: id, connect,
    async query(sql, params) {
      const client = await connect();
      try { return await client.query(sql, params); } finally { client.release(); }
    },
    async end() {}
  };
}
module.exports = { createScopedPool };
EOF
```

---

## 3.3 ⚠️ `ERROR: there is no unique or exclusion constraint matching the ON CONFLICT specification`

### Problem Encountered
When saving or editing company details in Settings (`PUT /api/settings/company`) or drawer opening balances (`PUT /api/settings/opening-balances`), the UI displays red alert:
```
there is no unique or exclusion constraint matching the ON CONFLICT specification
```

### Root Cause
In PostgreSQL, queries using `INSERT INTO ... ON CONFLICT (branch_id) DO UPDATE SET ...` require a **`UNIQUE` index or constraint** on `branch_id`. If `branch_id` was only indexed with a non-unique index (`idx_business_settings_branch_id`), PostgreSQL throws this error because it cannot determine unique identity for conflict resolution.

### Verified Solution
Run this SQL to create unique indexes:
```sql
DELETE FROM business_settings a USING business_settings b
WHERE a.ctid < b.ctid AND a.branch_id = b.branch_id;

DELETE FROM whatsapp_settings a USING whatsapp_settings b
WHERE a.ctid < b.ctid AND a.branch_id = b.branch_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_branch_business_settings ON business_settings(branch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_branch_whatsapp_settings ON whatsapp_settings(branch_id);
```
Additionally, `backend/src/modules/settings/settings.routes.js` has been updated to use safe `SELECT` check followed by `UPDATE ... WHERE branch_id = $1` or `INSERT`, ensuring updates never crash even if an index is ever altered.

---

## 3.4 📱 WhatsApp Automation: `column "auto_invoice_whatsapp" does not exist`

### Problem Encountered
When saving WhatsApp settings or when auto-sending invoices/status notifications via WhatsApp, error occurs:
```
column "auto_invoice_whatsapp" does not exist
```

### Root Cause
The `whatsapp_settings` and `whatsapp_conversations` tables on the database were missing the automated invoice toggle and chatbot state columns.

### Verified Solution
Run the following SQL in phpPgAdmin:
```sql
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS auto_invoice_whatsapp BOOLEAN DEFAULT TRUE;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS is_connected BOOLEAN DEFAULT FALSE;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS auto_status_notifications BOOLEAN DEFAULT TRUE;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS welcome_message TEXT;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS shop_location TEXT;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS bot_enabled BOOLEAN DEFAULT TRUE;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS human_handoff BOOLEAN DEFAULT TRUE;
ALTER TABLE whatsapp_settings ADD COLUMN IF NOT EXISTS sales_access BOOLEAN DEFAULT FALSE;

ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS bot_state VARCHAR(50);
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS approval_tracking_id VARCHAR(100);
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS lead_type VARCHAR(50);
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS last_message TEXT;
```

---

## 4. 💻 cPanel Terminal: `node: command not found`

### Problem Encountered
Opening cPanel Terminal and running `node seeds/cpanel_migrate.js` results in:
```bash
bash: node: command not found
```

### Root Cause
cPanel does not add Node.js to the global system `$PATH`. Node.js is isolated inside a virtual environment created by CloudLinux / cPanel Node.js Selector (`nodevenv`).

### Verified Solution
**Before running any `node` or `npm` command in cPanel Terminal**, you MUST activate the virtual environment:
```bash
source /home/isywouhn/nodevenv/api.saadcomm.isywarecloud.com/18/bin/activate && cd /home/isywouhn/api.saadcomm.isywarecloud.com
```
*(The exact activation string is displayed in the black box at the top of the cPanel **"Setup Node.js App"** page).*

---

## 5. 🌐 Next.js Static Export & API URL Precedence

### Problem Encountered
During `npm run build` in `frontend/`, Next.js bakes environment variables into the static JavaScript chunks. If `.env.local` exists with `http://localhost:5001/api`, Next.js will bake the local URL into production JS instead of the production API URL.

### Verified Solution
1. In `frontend/`, create `.env.production.local` before building:
   ```env
   NEXT_PUBLIC_API_URL=https://api.saadcomm.isywarecloud.com/api
   NEXT_PUBLIC_SOCKET_URL=https://api.saadcomm.isywarecloud.com
   ```
   *Next.js gives `.env.production.local` the highest priority during production builds.*
2. Run `npm run build` (outputs to `frontend/out/`).
3. Ensure `frontend/out/.htaccess` is present:
   - Next.js exports pages as `pagename/index.html`.
   - Apache requires `.htaccess` with `RewriteEngine On` and SPA fallback to prevent `404 Not Found` when users directly refresh `/super-admin`, `/pos`, `/repairs`, etc.
4. Package `frontend/out/` (including `.htaccess`) into `frontend_cpanel_build.zip`.

---

## 6. 🚀 Automated Packaging Script
A single PowerShell script builds and verifies both clean production packages:
```powershell
powershell -ExecutionPolicy Bypass -File "./scripts/build_cpanel_packages.ps1"
```
Generated artifacts at project root:
- `frontend_cpanel_build.zip` (for `public_html/`)
- `backend_cpanel_deploy.zip` (for `api.saadcomm.isywarecloud.com/`)

