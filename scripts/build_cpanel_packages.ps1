# Comprehensive Production Packaging Script for cPanel Deployment
$baseDir = "e:\Laptop retail and repair management system"
$backendDir = "$baseDir\backend"
$frontendDir = "$baseDir\frontend"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  1. PACKAGING BACKEND CPANEL DEPLOYMENT ZIP" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

$backendZip = "$baseDir\backend_cpanel_deploy.zip"
if (Test-Path $backendZip) {
    Remove-Item $backendZip -Force
}

$backendItems = @(
    "$backendDir\src",
    "$backendDir\seeds",
    "$backendDir\package.json",
    "$backendDir\package-lock.json",
    "$backendDir\server.js",
    "$backendDir\.env.cpanel",
    "$backendDir\.env.example"
)

Compress-Archive -Path $backendItems -DestinationPath $backendZip -CompressionLevel Optimal
$bInfo = Get-Item $backendZip
$bSize = [math]::Round($bInfo.Length / 1024, 2)
Write-Host "Backend zip created: $($bInfo.Name) ($bSize KB)" -ForegroundColor Green

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  2. BUILDING & PACKAGING FRONTEND CPANEL ZIP" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# Temporarily move .env.local so Next.js build exclusively uses .env.production
$envLocal = "$frontendDir\.env.local"
$envLocalBak = "$frontendDir\.env.local.bak"
$hasLocalEnv = Test-Path $envLocal

if ($hasLocalEnv) {
    Move-Item $envLocal $envLocalBak -Force
}

try {
    Write-Host "Running: npm run build in frontend..." -ForegroundColor Yellow
    Push-Location $frontendDir
    npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "Next.js frontend build failed!"
    }
} finally {
    Pop-Location
    if ($hasLocalEnv -and (Test-Path $envLocalBak)) {
        Move-Item $envLocalBak $envLocal -Force
    }
}

$frontendZip = "$baseDir\frontend_cpanel_build.zip"
if (Test-Path $frontendZip) {
    Remove-Item $frontendZip -Force
}

# Ensure .htaccess is in out
if (-not (Test-Path "$frontendDir\out\.htaccess")) {
    Copy-Item "$frontendDir\public\.htaccess" "$frontendDir\out\.htaccess" -Force
}

# Zip all items in frontend/out including hidden files (.htaccess)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$compressionLevel = [System.IO.Compression.CompressionLevel]::Optimal
$zipArchive = [System.IO.Compression.ZipFile]::Open($frontendZip, [System.IO.Compression.ZipArchiveMode]::Create)

$outDir = "$frontendDir\out"
$allFiles = Get-ChildItem -Path $outDir -Recurse -Force
foreach ($file in $allFiles) {
    if (-not $file.PSIsContainer) {
        $relativePath = $file.FullName.Substring($outDir.Length + 1)
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zipArchive, $file.FullName, $relativePath, $compressionLevel) | Out-Null
    }
}
$zipArchive.Dispose()

$fInfo = Get-Item $frontendZip
$fSize = [math]::Round($fInfo.Length / 1024, 2)
Write-Host "Frontend zip created: $($fInfo.Name) ($fSize KB)" -ForegroundColor Green

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  3. VERIFYING ZIP ARCHIVES" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

$bEntries = [System.IO.Compression.ZipFile]::OpenRead($backendZip).Entries
Write-Host "Backend zip entries count: $($bEntries.Count)"
$hasMigrate = $bEntries | Where-Object { $_.FullName -like '*cpanel_migrate.js*' }
Write-Host "  -> Contains seeds/cpanel_migrate.js: $([bool]$hasMigrate)"
$hasSchema = $bEntries | Where-Object { $_.FullName -like '*cpanel_full_schema.sql*' }
Write-Host "  -> Contains seeds/cpanel_full_schema.sql: $([bool]$hasSchema)"

$fEntries = [System.IO.Compression.ZipFile]::OpenRead($frontendZip).Entries
Write-Host "Frontend zip entries count: $($fEntries.Count)"
$hasHtaccess = $fEntries | Where-Object { $_.FullName -eq '.htaccess' }
Write-Host "  -> Contains .htaccess: $([bool]$hasHtaccess)"
$hasIndex = $fEntries | Where-Object { $_.FullName -eq 'index.html' }
Write-Host "  -> Contains index.html: $([bool]$hasIndex)"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "  PACKAGING COMPLETED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "====================================================" -ForegroundColor Cyan
