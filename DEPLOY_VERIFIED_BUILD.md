# Verified Linux deployment packages

The live API returned LiteSpeed HTTP 503. The supplied server log shows
`MODULE_NOT_FOUND: ./modules/auth/auth.routes` from `src/app.js`.
The old backend ZIP contains backslash paths. These replacement ZIPs use
forward-slash paths and include every current backend source file.

1. Upload `backend_verified_linux.zip` into the Node app root:
   `/home/isywouhn/api.saadcomm.isywarecloud.com/`.
2. Extract there, allowing source files to be replaced. Keep the existing `.env`,
   database, and WhatsApp session files. Do not extract inside a second `backend/` folder.
3. Verify this exact file exists:
   `src/modules/auth/auth.routes.js`.
4. In cPanel Setup Node.js App, use Node 22 and startup file `server.js`.
   Activate the environment using the command cPanel displays, then run
   `npm ci --omit=dev` in the app root. Restart the Node app.
5. Check `https://api.saadcomm.isywarecloud.com/api/health` returns JSON status `ok`.
   If it still returns 503, inspect the NEW stderr log. The old missing-module
   log does not establish that database credentials or migration permissions are correct.
6. Extract `frontend_verified_linux.zip` into the frontend domain document root.
   It contains `index.html`, `_next/`, and `.htaccess` directly at archive root.
   Hard-refresh the browser and sign in again.

No database reset or seed command is needed to fix a missing JavaScript module.
No environment secrets are included in these ZIPs. Existing server configuration is retained.

Rebuild both packages on Windows with:
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package_verified.ps1`

Validation: production static build passed (24 generated pages), production API URL
checked, ZIP paths and required files checked, all 49 backend JavaScript files checked
for missing relative imports before and after extracting the backend archive.
Live login and database readiness must be verified after uploading and restarting.
