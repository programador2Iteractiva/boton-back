# Script para liberar puertos ocupados en Windows
# Uso: .\scripts\kill-port.ps1 8080

param(
    [Parameter(Mandatory=$true)]
    [int]$Port
)

Write-Host "[BUSCANDO] Procesos usando el puerto $Port..." -ForegroundColor Yellow

$connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue

if (-not $connections) {
    Write-Host "[OK] El puerto $Port esta libre" -ForegroundColor Green
    exit 0
}

Write-Host "[ENCONTRADO] Procesos:" -ForegroundColor Cyan
$connections | ForEach-Object {
    $processId = $_.OwningProcess
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    
    if ($process) {
        Write-Host "  - PID: $processId | Nombre: $($process.ProcessName)" -ForegroundColor White
    }
}

Write-Host ""
$confirm = Read-Host "Deseas terminar estos procesos? (s/n)"

if ($confirm -eq 's' -or $confirm -eq 'S') {
    $connections | ForEach-Object {
        $processId = $_.OwningProcess
        try {
            Stop-Process -Id $processId -Force
            Write-Host "[OK] Proceso $processId terminado" -ForegroundColor Green
        } catch {
            Write-Host "[ERROR] Error al terminar proceso $processId" -ForegroundColor Red
        }
    }
} else {
    Write-Host "[CANCELADO] Operacion cancelada" -ForegroundColor Yellow
}