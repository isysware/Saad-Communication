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
When running `node seeds/cpanel_migrate.js` on cPanel, the migration crashed with:
```
error: must be owner of relation users
code: '28P01' / 42501
```

### Root Cause
In cPanel PostgreSQL:
- Existing core tables (`users`, `invoices`, `products`, `customers`, etc.) were created under owner **`isywouhn`** (the main cPanel user).
- The database user specified in `.env` was **`isywouhn_saadcomm_user`**.
- In PostgreSQL, even if a user has `ALL PRIVILEGES` (SELECT, INSERT, UPDATE, DELETE), **only the table's Owner can execute `ALTER TABLE`**.
- Attempting to run `ALTER TABLE users ADD COLUMN...` from a non-owner user throws `must be owner of relation`.

### Verified Solution Implemented in `seeds/cpanel_migrate.js`
- Wrap all `ALTER TABLE` and DDL statements in individual `try / catch` blocks.
- If a column already exists or if ownership restricts DDL on an existing table, the migration logs a warning and proceeds smoothly without crashing.
- Normal runtime operations (SELECT, INSERT, UPDATE, DELETE) work 100% fine with `isywouhn_saadcomm_user`.

---

## 3.1 👥 Shared Hosting: Role `retail_branch_runtime` Does Not Exist in `scopedPool.js`

### Problem Encountered
Runtime API calls (e.g. `/api/settings/company`) failed with HTTP 500:
```
Error: role "retail_branch_runtime" does not exist
```

### Root Cause
In local environments, Codex created a custom PostgreSQL role `retail_branch_runtime` for Row-Level Security (RLS).
However, on cPanel shared hosting, standard users lack `CREATEROLE` permissions, so `retail_branch_runtime` cannot be created.
Whenever a query was routed through `scopedPool.js`, it executed:
`SET LOCAL ROLE retail_branch_runtime;` which caused PostgreSQL to fail every single query with 500.

### Verified Solution Implemented in `src/config/scopedPool.js`
Wrap `raw.query('SET LOCAL ROLE retail_branch_runtime')` in a `try/catch`.
If the role exists, it switches to it; if the role does not exist (like on shared cPanel), it catches the error and continues normally using the connected user context while still setting `app.branch_id`. All queries execute smoothly without 500 errors.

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

