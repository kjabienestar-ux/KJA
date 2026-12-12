# Lanzador sin clave guardada. Uso: .\scripts\preparar-retiro-local.ps1 -DirectorioPlan 'CARPETA PRIVADA'
param([Parameter(Mandatory=$true)][string]$DirectorioPlan)
$ErrorActionPreference = 'Stop'
$runner = Join-Path $PSScriptRoot 'retire-evidence-no-backup.mjs'
& node $runner $DirectorioPlan
if ($LASTEXITCODE -ne 0) { throw 'El plan no es válido; no se inició el retiro.' }
Write-Host 'Retiro definitivo SIN RESPALDO. Conserva registros de presentación, revisión, asistencia y horas.'
Write-Host 'No descarga imágenes. Valida el visor publicado y cada lote antes de retirarlo.'
Write-Host 'La clave administrativa existente se introduce oculta; no se guarda ni debe pegarse en el chat.'
$secureKey = Read-Host 'Clave administrativa de Storage (secret o service_role)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
$previous = $env:KJA_ARCHIVE_SERVICE_KEY
$retirementExit = 1
try {
  $env:KJA_ARCHIVE_SERVICE_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  & node $runner $DirectorioPlan --execute
  $retirementExit = $LASTEXITCODE
} finally {
  $env:KJA_ARCHIVE_SERVICE_KEY = $previous
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secureKey.Dispose()
}
exit $retirementExit
