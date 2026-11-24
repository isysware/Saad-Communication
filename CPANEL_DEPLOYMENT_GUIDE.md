# 🚀 cPanel Production Deployment Guide (Safe & Non-Destructive)
**Project:** Laptop Retail and Repair Management System (Single Shared PostgreSQL Architecture)

---

## 📦 Production Packages (Ready in Project Root)

| Package File | Size | Destination on cPanel |
| :--- | :--- | :--- |
| **`frontend_cpanel_build.zip`** | ~571 KB | Domain root / `public_html/` (Static Next.js Export) |
| **`backend_cpanel_deploy.zip`** | ~225 KB | Backend Folder (e.g. `api.saadcomm.isywarecloud.com/`) |

---

## 1. 🌐 Frontend Deployment (Next.js)

1. Open **cPanel File Manager** -> Navigate to your frontend domain root (e.g. `public_html`).
2. Upload **`frontend_cpanel_build.zip`**.
3. Extract the zip file directly into the folder.
4. Done!
   - `.htaccess` is already included to prevent 404 errors on page refreshes.
   - Production API URL is pre-compiled to: `https://api.saadcomm.isywarecloud.com/api`

---

## 2. ⚙️ Backend Deployment (Node.js App)

1. In cPanel File Manager, open your API folder (e.g. `/home/isywouhn/api.saadcomm.isywarecloud.com/`).
2. Upload and Extract **`backend_cpanel_deploy.zip`**.
3. Rename or copy `.env.cpanel` to `.env`:
   ```bash
   cp .env.cpanel .env
   ```
4. Verify your `.env` database connection:
   ```env
   PORT=5000
   NODE_ENV=production

   # cPanel PostgreSQL Connection (Localhost)
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_NAME=isywouhn_saadcomm
   DB_USER=isywouhn_saadcomm_user
   DB_PASSWORD=YOUR_CPANEL_PG_PASSWORD
   DB_SSL=false

   JWT_SECRET=retail_repair_jwt_super_secure_secret_key_2026
   JWT_EXPIRES_IN=7d
   CORS_ORIGIN=*
   ```
5. In cPanel **Setup Node.js App**:
   - **Application startup file**: `server.js`
   - **Node.js version**: 18.x / 20.x / 22.x
   - Click **Run NPM Install** (or run `npm install --omit=dev` in terminal).

---

## 3. ⚡ Safe Database Migration (Terminal Command)

Agar aapka database pehle se bana hua hai aur usme data/tables hain, toh **kuch bhi drop nahi hoga**. 
Migration script bilkul safe aur non-destructive hai (`ADD COLUMN IF NOT EXISTS` aur `CREATE TABLE IF NOT EXISTS` use karti hai).

cPanel **Terminal** mein backend directory ke andar simple yeh command chalayein:

```bash
node seeds/cpanel_migrate.js
```
*(Ya `npm run migrate:cpanel`)*

### Yeh Script Kya Karti Hai:
- Existing kisi table ya data ko drop ya delete **NAHI** karti.
- Sirf missing master tables banati hai: `master_branches`, `master_super_admins`, `master_staff_identities`, `master_audit_logs`.
- Multi-tenancy ke liye tables par `branch_id` add karti hai (agar pehle se na ho).
- `master_branches` mein `admin_password_encrypted` column add karti hai.
- Super Admin (`superadmin` / `SuperAdmin@Secure2026!`) aur Branch 1 ko initialize karti hai (agar pehle se na bane hon).

---

## 4. 🔄 Restart Node.js App

1. cPanel **Setup Node.js App** mein ja kar **Restart** click karein.
2. Done!
