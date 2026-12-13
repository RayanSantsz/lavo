param(
  [ValidateSet("init", "start", "stop", "status", "restart")]
  [string]$Action = "status"
)

# Cluster local descartável para ensaio de restauração e staging.
# Fica fora do projeto e fora do Git. Não é o banco de produção.
$ErrorActionPreference = "Stop"
$PgBin = if ($env:LAVO_PG_BIN) { $env:LAVO_PG_BIN } else { "D:\Lavo-tools\pgsql\bin" }
$DataDir = if ($env:LAVO_PG_DATA) { $env:LAVO_PG_DATA } else { "D:\Lavo-tools\pgdata" }
$Port = if ($env:LAVO_DRILL_PORT) { $env:LAVO_DRILL_PORT } else { "55432" }

function Test-Cluster {
  & "$PgBin\pg_isready.exe" -h 127.0.0.1 -p $Port -U postgres 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}

switch ($Action) {
  "init" {
    if (Test-Path $DataDir) { throw "Já existe um cluster em $DataDir. Use start ou apague manualmente." }
    & "$PgBin\initdb.exe" -D $DataDir -U postgres -A trust -E UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw "initdb falhou." }
    & "$PgBin\pg_ctl.exe" -D $DataDir -l "$DataDir\server.log" -o "-p $Port -c listen_addresses=127.0.0.1" start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start falhou." }
  }
  "start" {
    if (Test-Cluster) { Write-Output "Cluster já está no ar em 127.0.0.1:$Port."; break }
    & "$PgBin\pg_ctl.exe" -D $DataDir -l "$DataDir\server.log" -o "-p $Port -c listen_addresses=127.0.0.1" start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start falhou." }
  }
  "stop" {
    if (-not (Test-Path $DataDir)) { Write-Output "Cluster não existe."; break }
    & "$PgBin\pg_ctl.exe" -D $DataDir stop
  }
  "restart" {
    & "$PgBin\pg_ctl.exe" -D $DataDir stop 2>$null | Out-Null
    Start-Sleep -Seconds 1
    & "$PgBin\pg_ctl.exe" -D $DataDir -l "$DataDir\server.log" -o "-p $Port -c listen_addresses=127.0.0.1" start
  }
  "status" {
    if (-not (Test-Path $DataDir)) { Write-Output "Cluster não existe em $DataDir."; break }
    if (Test-Cluster) { Write-Output "Cluster no ar em 127.0.0.1:$Port." } else { Write-Output "Cluster parado." }
  }
}
