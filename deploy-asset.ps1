<#
  deploy-asset.ps1 — 构建并部署 asset-tracker 到博客的 /asset/ 目录

  用法（在 Windows PowerShell 里执行，先 cd 到本脚本所在目录）:
    # 方式1：只构建，不自动复制（之后自己把 build/web 拷到服务器）
    .\deploy-asset.ps1 -Source "D:\projects\asset-tracker"

    # 方式2：构建 + 直接替换目标目录（Target 指向服务器博客的 asset 目录）
    .\deploy-asset.ps1 -Source "D:\projects\asset-tracker" -Target "D:\server-blog\asset"

    # 依赖没变、想跳过 flutter pub get：
    .\deploy-asset.ps1 -Source "..." -Target "..." -SkipPubGet
#>
param(
    [string]$Source = (Get-Location).Path,
    [string]$Target = "",
    [switch]$SkipPubGet
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path (Join-Path $Source 'pubspec.yaml'))) {
    Write-Host "错误: $Source 里没有 pubspec.yaml，请用 -Source 指定 asset-tracker 项目目录。" -ForegroundColor Red
    exit 1
}

Push-Location $Source
try {
    if (-not $SkipPubGet) {
        Write-Host "==> flutter pub get" -ForegroundColor Cyan
        flutter pub get
        if ($LASTEXITCODE -ne 0) { throw "flutter pub get 失败" }
    }
    Write-Host "==> flutter build web --base-href=/asset/" -ForegroundColor Cyan
    flutter build web --base-href=/asset/
    if ($LASTEXITCODE -ne 0) { throw "flutter build 失败" }
} finally {
    Pop-Location
}

$built = Join-Path $Source 'build\web'
if (-not (Test-Path $built)) {
    Write-Host "错误: 找不到构建产物 $built" -ForegroundColor Red
    exit 1
}

if ($Target -ne "") {
    if (-not (Test-Path $Target)) {
        New-Item -ItemType Directory -Path $Target -Force | Out-Null
    }
    Write-Host "==> 清空旧内容并复制到 $Target" -ForegroundColor Cyan
    Get-ChildItem -Path $Target -Force | Remove-Item -Recurse -Force
    Copy-Item -Path (Join-Path $built '*') -Destination $Target -Recurse -Force
    Write-Host "部署完成。" -ForegroundColor Green
} else {
    Write-Host "（未指定 -Target，仅完成构建）" -ForegroundColor Yellow
    Write-Host "构建产物在: $built" -ForegroundColor Yellow
    Write-Host "请把该文件夹内容复制到服务器博客目录下的 asset/ 子目录（先清空旧的）。" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "接下来请手动完成两件事:" -ForegroundColor Yellow
Write-Host "  1) EdgeOne 控制台 -> 刷新/清除缓存，路径填 /asset/ 和 /asset/index.html"
Write-Host "  2) 新标签打开 https://blog.chococake.top/asset/ 并强刷验证"
