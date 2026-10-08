# PowerShell скрипт для генерации иконок SALDO из логотипа
# Запустите этот скрипт один раз после установки Rust

# Tauri CLI умеет генерировать иконки из одного исходного PNG 1024x1024
# Используйте команду: npx tauri icon src-tauri/icons/app-icon.png

# Этот скрипт создаёт заглушки, если нет исходного изображения
$iconsDir = "$PSScriptRoot\icons"
if (-not (Test-Path $iconsDir)) {
    New-Item -ItemType Directory -Path $iconsDir | Out-Null
}

Write-Host "Для генерации иконок выполните:" -ForegroundColor Green
Write-Host "  npx tauri icon <путь-к-png-1024x1024>" -ForegroundColor Yellow
Write-Host ""
Write-Host "Например:" -ForegroundColor Green
Write-Host "  npx tauri icon src-tauri/icons/app-icon.png" -ForegroundColor Yellow
Write-Host ""
Write-Host "Tauri автоматически создаст все нужные размеры." -ForegroundColor Cyan
