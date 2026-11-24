# Vendor Group / Bulk Payment Feature — Status & Roadmap

> **Date:** October 31, 2026  
> **Status:** Work Stopped as requested by user  
> **Document:** Summary of Work Done Today & Tasks for Tomorrow  

---

## 1. Feature Background (Kiya Problem Solve Ho Rahi Hai?)
Jab hum kisi Vendor se ek hi din ya multiple days me 20 alag alag purchases karte hain to har purchase ka alag invoice / bill banta hai (misal ke tor par 20 bills = total PKR 10,000 payable).
- Pehle: Har ek bill ko alag se khol kar alag alag payment karni parti thi.
- Ab (Group Payment Feature): User ek single payment (e.g. PKR 5,000) karega aur system automatically **FIFO (First-In, First-Out)** method ke tehat sab se purane unpaid bills ko pehle settle karega aur baqaya balance invoice me update kar dega.

---

## 2. Aaj Kya Kaam Mukammal Hua? (Work Completed Today)

### A. Backend Implementation (`backend/src/modules/accounts/accounts.routes.js`)
1. **Open Bills Fetch API:**
   - **Route:** `GET /api/accounts/vendor/:vendorId/open-bills`
   - Vendor ke saare unpaid / open purchase bills fetch karta hai, sorted by `date ASC, created_at ASC` (oldest first).
   - Saath me vendor details aur total payable aggregate karta hai.

2. **Atomic Group Payment Processing API:**
   - **Route:** `POST /api/accounts/vendor-group-payment`
   - **Multi-Tenant Protection:** `branch_id` isolation ke sath row-level locking (`FOR UPDATE`) implement ki gayi taake concurrency race condition na aaye.
   - **FIFO Auto-Distribution:** Agar specific allocations pass na ki jayein to system khud ba khud payment amount ko oldest se newest bill par divide karta hai.
   - **Full Financial Consistency:**
     - `accounts` table me `remaining` aur `status` ('Open' ya 'Settled') update hoti hai.
     - `invoices` table me `paid_amount` aur `balance_amount` update hoti hai.
     - `payments` table me har settled bill ka individual audit receipt banta hai (`party_type = 'Vendor'`, `direction = 'Paid'`).
   - **Drawer Balance Validation:** `validateOutflow(client, branchId, paymentMethod, amount)` ensure karta hai ke drawer me cash/bank balance se zyada payment na ho (warn / block).
   - **Event & Cache Clean:** Socket event `vendor-payment-recorded` emit hota hai aur Redis/In-memory cache invalidate hoti hai.

### B. Frontend Modal Component (`frontend/components/modules/accounts/VendorGroupPaymentModal.jsx`)
- Complete responsive modal tayyar kiya gaya:
  - Vendor selector (agar global open ho) ya fixed vendor display (agar row se click ho).
  - Total outstanding payable card.
  - Payment amount input (with "Pay Full Outstanding" 1-click shortcut).
  - Payment Method selector (Cash Drawer ya Online/Bank).
  - Real-time live allocation table: Jaise hi user amount type karta hai (e.g. 5000), table me real-time preview nazar aata hai ke kaun sa bill kitna pay hoga aur kitna remaining bachega.
  - Manual override support: User chahe to kisi specific bill ki allocation manually bhi edit kar sakta hai.
  - Insufficient balance alert modal integration (`InsufficientBalanceConfirmModal`).

### C. Vendors Page Integration (`frontend/app/vendors/page.jsx`)
- Top toolbar me **`+ Group Payment`** button add kar diya gaya hai (jahan se kisi bhi vendor ko select karke bulk payment ki ja sakti hai).
- Vendor list table ke har row me (agar open payable > 0 ho) ek direct **`Pay`** button add kiya gaya hai jo direct us vendor ke group payment modal ko kholta hai.

### D. Aaj Ke Pehle Ke Critical Fixes (Already Completed)
1. **Product Deletion Bug:** Fixed `branchId is not defined` in `inventory.routes.js`.
2. **PostgreSQL Function Error:** Fixed `retail_next_entity_id does not exist` & aborted transaction error in `codeGenerator.js` by connecting directly to `branch_counters`.
3. **POS Search & Category Clean-up:** Fixed monospace multi-colored fonts in POS dropdown and created `formatProductTitle` to eliminate redundant category prefixes.

---

## 3. Kal Kya Karna Ha? (Tasks for Tomorrow)

| Step | Task | Detail |
|---|---|---|
| **1** | **Wire Modal into `/accounts` Page** | `frontend/app/accounts/page.jsx` me "Vendor Payables" tab ke andar top toolbar me `+ Group Vendor Payment` button attach karna. |
| **2** | **Local End-to-End Testing** | `localhost:3000` par vendor par test purchase bills bana kar PKR 5,000 lump sum payment test karna: <br>• Check `accounts.remaining` & status.<br>• Check `invoices.paid_amount` & balance.<br>• Check Vendor Ledger.<br>• Check Cash Drawer deduction. |
| **3** | **Slip / Receipt Print Option** | Group payment hone ke baad user ko printable settlement summary / payment receipt slip show karna. |
| **4** | **cPanel Production Build** | `powershell -ExecutionPolicy Bypass -File scripts\build_cpanel_packages.ps1` chala kar fresh `backend_cpanel_deploy.zip` aur `frontend_cpanel_build.zip` generate karna. |
| **5** | **Deploy & Live Verification** | Live website `saadcomm.isywarecloud.com` par deploy karke verify karna. |

---

> **Note:** File `GROUP_BILL_PAYMENT_STATUS.md` project root me save kar di gayi hai taake kal direct yahin se next steps continue kiye ja sakein.

