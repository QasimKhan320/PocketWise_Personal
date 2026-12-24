# Windows, local test build only. Keep this terminal open for the rehearsal.
param([switch]$CheckOnly)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root ".tools"
$pg = Join-Path $tools "pg\bin"
$java = (Get-ChildItem -LiteralPath $tools -Filter "jdk-21*" -Directory | Select-Object -First 1).FullName
$node = (Get-Command node.exe).Source
foreach ($file in @("$java\bin\java.exe","$pg\pg_ctl.exe","$pg\initdb.exe",
    "$root\backend\target\personal-0.1.0.jar","$root\frontend\.next\BUILD_ID","$root\frontend\.next\server\app\index.html")) {
    if (!(Test-Path -LiteralPath $file)) { throw "Missing local build or tool: $file" }
}
$ports = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
if ($ports | Where-Object { $_.Port -in 3310,8310,55488 }) {
    throw "This run needs ports 3310, 8310 and 55488."
}
$work = Join-Path $tools ("web-study-" + [guid]::NewGuid().ToString("N"))
$data = Join-Path $work "db"
$secret = Join-Path $work "init.pass"
$api = $web = $null
$previous = @($env:DB_USER,$env:DB_PASSWORD,$env:DB_URL)
New-Item -Path $work -ItemType Directory | Out-Null
try {
    $password = [guid]::NewGuid().ToString("N")
    try {
        Set-Content -LiteralPath $secret -Value $password -Encoding ascii
        & "$pg\initdb.exe" -U webstudy -D $data --auth=scram-sha-256 "--pwfile=$secret" -E UTF8 --locale=C *> "$work\init.log"
        if ($LASTEXITCODE) { throw "Rehearsal database initialization failed." }
    } finally { if (Test-Path -LiteralPath $secret) { Remove-Item -LiteralPath $secret } }
    & "$pg\pg_ctl.exe" -D $data -o "-p 55488 -h 127.0.0.1" -l "$work\db.log" -w start
    if ($LASTEXITCODE) { throw "Rehearsal database startup failed." }
    try {
        $env:DB_USER = "webstudy"
        $env:DB_PASSWORD = $password
        $env:DB_URL = "jdbc:postgresql://127.0.0.1:55488/postgres"
        $api = Start-Process -FilePath "$java\bin\java.exe" -WorkingDirectory $root -WindowStyle Hidden -PassThru -ArgumentList @(
            '-jar','backend/target/personal-0.1.0.jar','--server.address=127.0.0.2','--server.servlet.session.cookie.name=PWSTUDY','--server.port=8310',
            '--spring.datasource.url=jdbc:postgresql://127.0.0.1:55488/postgres','--spring.datasource.username=webstudy'
        ) -RedirectStandardOutput "$work\api.log" -RedirectStandardError "$work\api.err"
        $env:DB_USER = $env:DB_PASSWORD = $env:DB_URL = $null
        $web = Start-Process -FilePath $node -WorkingDirectory "$root\frontend" -WindowStyle Hidden -PassThru -ArgumentList @(
            '../verification/study-server.mjs'
        ) -RedirectStandardOutput "$work\site.log" -RedirectStandardError "$work\site.err"
    } finally {
        $env:DB_USER,$env:DB_PASSWORD,$env:DB_URL = $previous
    }
    $ready = $false
    for ($i=0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 1
        if ($api.HasExited -or $web.HasExited) { throw "One of the rehearsal services exited early." }
        if (!(Select-String -LiteralPath "$work\api.log" -Pattern 'Started Personal' -Quiet)) { continue }
        try {
            $homeResponse = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.2:3310/" -TimeoutSec 4
            $csrf = Invoke-RestMethod -Uri "http://127.0.0.2:3310/api/auth/csrf" -TimeoutSec 4
            if ($homeResponse.StatusCode -eq 200 -and $csrf.csrf) { $ready = $true; break }
        } catch { if ($i -eq 44) { throw }; continue }
    }
    if (!$ready) { throw "The app did not respond in time." }
    if ($CheckOnly) {
        Push-Location "$root\frontend"
        try {
            & $node "../verification/check-study.mjs"
            if ($LASTEXITCODE) { throw "Browser check failed." }
        } finally { Pop-Location }
    } else {
        Write-Output "Open http://127.0.0.2:3310 in a private desktop browser window. Use fictional records only."
        Read-Host "When finished, press Enter to stop the services and discard this run" | Out-Null
    }
} finally {
    foreach ($child in @($web,$api)) {
        if ($child -and !$child.HasExited) { Stop-Process -InputObject $child; $child.WaitForExit(5000) | Out-Null }
    }
    if (Test-Path -LiteralPath "$data\postmaster.pid") {
        & "$pg\pg_ctl.exe" -D $data -m fast -w stop
        if ($LASTEXITCODE) { throw "Database did not stop. Rehearsal directory preserved at $work" }
    }
    $target = Get-Item -LiteralPath $work
    if ($target.Parent.FullName -eq $tools -and $target.Name -match '^web-study-[0-9a-f]{32}$' -and
        (Resolve-Path -LiteralPath $work).Path -eq $work -and !($target.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
        !(Test-Path -LiteralPath "$data\postmaster.pid")) {
        Remove-Item -LiteralPath $work -Recurse -Force
        Write-Output "Rehearsal data discarded."
    }
}
