param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$frontend = Join-Path $root 'frontend'
if (-not $SkipBuild) {
    $oldApi = $env:NEXT_PUBLIC_API_URL
    $oldSocket = $env:NEXT_PUBLIC_SOCKET_URL
    Push-Location $frontend
    try {
        $env:NEXT_PUBLIC_API_URL = 'https://api.saadcomm.isywarecloud.com/api'
        $env:NEXT_PUBLIC_SOCKET_URL = 'https://api.saadcomm.isywarecloud.com'
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    } finally {
        Pop-Location
        $env:NEXT_PUBLIC_API_URL = $oldApi
        $env:NEXT_PUBLIC_SOCKET_URL = $oldSocket
    }
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
function Write-Package($base, $files, $destination, $required) {
    $stream = [IO.File]::Open($destination, [IO.FileMode]::Create)
    $zip = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            $name = $file.FullName.Substring($base.Length + 1).Replace('\', '/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $name, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    } finally { $zip.Dispose(); $stream.Dispose() }
    $check = [IO.Compression.ZipFile]::OpenRead($destination)
    try {
        $names = @($check.Entries | ForEach-Object { $_.FullName })
        foreach ($name in $names) { if ($name.Contains('\')) { throw "Invalid Linux archive path: $name" } }
        foreach ($name in $required) { if ($name -cnotin $names) { throw "Missing package file: $name" } }
        if ($names.Count -ne @($files).Count) { throw 'Package entry count mismatch' }
        Write-Output "Verified $destination ($($names.Count) files)"
    } finally { $check.Dispose() }
}
$backend = Join-Path $root 'backend'
$backendFiles = @(Get-ChildItem (Join-Path $backend 'src') -File -Recurse)
$backendFiles += @(Get-Item (Join-Path $backend 'server.js'), (Join-Path $backend 'package.json'), (Join-Path $backend 'package-lock.json'))
# Do not overwrite the server's database credentials, local files or WhatsApp sessions.
Write-Package $backend $backendFiles (Join-Path $root 'backend_verified_linux.zip') @('server.js','package.json','package-lock.json','src/app.js','src/server.js','src/modules/auth/auth.routes.js','src/modules/super-admin/super-admin.routes.js','src/migrations/sharedDatabase.js')
$out = Join-Path $frontend 'out'
Copy-Item (Join-Path $frontend 'public/.htaccess') (Join-Path $out '.htaccess') -Force
$chunks = Get-ChildItem (Join-Path $out '_next') -Recurse -Filter '*.js' -File
$productionUrlFound = $false
foreach ($file in $chunks) {
    $content = [IO.File]::ReadAllText($file.FullName)
    if ($content.Contains('http://localhost:5001/api')) { throw 'Local API URL found in production output' }
    if ($content.Contains('https://api.saadcomm.isywarecloud.com/api')) { $productionUrlFound = $true }
}
if (-not $productionUrlFound) { throw 'Production API URL missing in build' }
Write-Package $out @(Get-ChildItem $out -File -Recurse -Force) (Join-Path $root 'frontend_verified_linux.zip') @('index.html','.htaccess','super-admin/index.html','super-admin/login/index.html')
