# Local Windows preview. Uses the existing portable toolchain and production builds.
param([switch]$Stop)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$tools = Join-Path $PSScriptRoot ".tools"
$pg = Join-Path $tools "pg\bin"
$data = Join-Path $tools "personal-db"
$key = Join-Path $tools "personal-db.xml"
$state = Join-Path $tools "preview.json"
$java = (Get-ChildItem $tools -Filter "jdk*" -Directory | Select-Object -First 1).FullName
if ($Stop) {
    if (Test-Path $state) {
        foreach ($item in (Get-Content $state -Raw | ConvertFrom-Json)) {
            $process = Get-Process -Id $item.id -ErrorAction SilentlyContinue
            if ($process -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $item.start) {
                Stop-Process -InputObject $process
            }
        }
        Remove-Item -LiteralPath $state
    }
    if (Test-Path "$data\postmaster.pid") {
        & "$pg\pg_ctl.exe" -D $data -m fast -w stop
    }
    return
}
if (!(Test-Path "$java\bin\java.exe") -or !(Test-Path "$pg\pg_ctl.exe") -or
    !(Test-Path "backend\target\personal-0.1.0.jar") -or !(Test-Path "frontend\.next\BUILD_ID")) {
    throw "Build both applications first and check the portable JDK and PostgreSQL under .tools."
}
if (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in 3000,8080,55490) {
    throw "Preview requires available local ports 3000, 8080 and 55490."
}
if (!(Test-Path $key)) {
    if (Test-Path $data) { throw "Missing local database credential. The database was left untouched." }
    $secure = ConvertTo-SecureString ([guid]::NewGuid().ToString("N")) -AsPlainText -Force
    [PSCredential]::new("personal",$secure) | Export-Clixml $key
}
$credential = Import-Clixml $key
if (!(Test-Path "$data\PG_VERSION")) {
    $file = [IO.Path]::GetTempFileName()
    try {
        $credential.GetNetworkCredential().Password | Set-Content -LiteralPath $file -Encoding ascii
        & "$pg\initdb.exe" -D $data -U personal "--pwfile=$file" --auth=scram-sha-256 -E UTF8 --locale=C
    } finally { Remove-Item -LiteralPath $file }
    if ($LASTEXITCODE) { throw "Could not initialize the local database." }
}
& "$pg\pg_ctl.exe" -D $data -o "-p 55490 -h 127.0.0.1" -l "$tools\personal-postgres.log" -w start
if ($LASTEXITCODE) { throw "Database start failed." }
$api=$null
$web=$null
try {
    $env:DB_PASSWORD=$credential.GetNetworkCredential().Password
    $env:DB_USER="personal"
    $env:DB_URL="jdbc:postgresql://127.0.0.1:55490/postgres"
    $api=Start-Process -FilePath "$java\bin\java.exe" -ArgumentList '-jar','backend/target/personal-0.1.0.jar' -WindowStyle Hidden -PassThru -RedirectStandardOutput .tools/personal.log -RedirectStandardError .tools/personal.err
    Remove-Item Env:DB_PASSWORD
    $web=Start-Process -FilePath node.exe -ArgumentList 'node_modules/next/dist/bin/next','start','-H','127.0.0.1' -WorkingDirectory "$PWD\frontend" -WindowStyle Hidden -PassThru -RedirectStandardOutput .tools/site.log -RedirectStandardError .tools/site.err
    for ($i=0;$i -lt 30;$i++) {
        Start-Sleep -Seconds 1
        if ($api.HasExited -or $web.HasExited) { throw "Check .tools/personal.log and .tools/site.err." }
        if (Select-String -Path .tools/personal.log 'Started Personal' -Quiet) { break }
    }
    $test = Invoke-WebRequest http://127.0.0.1:3000/api/auth/csrf -UseBasicParsing
    if (!$test.Content.Contains('"csrf"')) { throw "Personal API unavailable." }
    @($api,$web) | ForEach-Object { @{id=$_.Id;start=$_.StartTime.ToUniversalTime().Ticks.ToString()} } | ConvertTo-Json | Set-Content $state
    Write-Output "PocketWise Personal is ready at http://127.0.0.1:3000"
} catch {
    foreach ($child in @($api,$web)) { if ($child -and !$child.HasExited) { Stop-Process -InputObject $child } }
    & "$pg\pg_ctl.exe" -D $data -w stop
    throw
}

