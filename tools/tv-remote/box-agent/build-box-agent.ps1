#requires -Version 5.1
<#
.SYNOPSIS
  编译 tv-box-agent（Windows 测试版 + 6SE 的 Android arm64/arm PIE 版）。

.DESCRIPTION
  6SE 是 Android 10，必须用 Android PIE 二进制（/system/bin/linker64），
  并且用 NDK 的 bionic 解析 DNS；纯 Linux 静态二进制在 Android 上可能没有可用的 DNS 配置。
  需要 Go 1.27+ 和 Android NDK 27。

.EXAMPLE
  .\build-box-agent.ps1 -Go "C:\Go\bin\go.exe" -Ndk "C:\Android\Sdk\ndk\27.0.12077973"
#>
[CmdletBinding()]
param(
    [string]$Go = "go",
    [string]$Ndk = ""
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$web = Join-Path $root "web\index.html"
$sourcePage = Join-Path (Split-Path -Parent $root) "index.html"
if (-not (Test-Path -LiteralPath $sourcePage)) { throw "找不到控制页：$sourcePage" }
New-Item -ItemType Directory -Path (Join-Path $root "web") -Force | Out-Null
Copy-Item -LiteralPath $sourcePage -Destination $web -Force

$goCmd = Get-Command $Go -ErrorAction SilentlyContinue
if (-not $goCmd) { throw "找不到 go：$Go。请安装 Go 1.27+，或用 -Go 指定 go.exe。" }
$goPath = $goCmd.Source

if (-not $Ndk) {
    if ($env:ANDROID_NDK_HOME) { $Ndk = $env:ANDROID_NDK_HOME }
    elseif ($env:ANDROID_HOME -and (Test-Path (Join-Path $env:ANDROID_HOME "ndk"))) {
        $Ndk = Get-ChildItem (Join-Path $env:ANDROID_HOME "ndk") -Directory |
            Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
    elseif (Test-Path "$env:LOCALAPPDATA\Android\Sdk\ndk") {
        $Ndk = Get-ChildItem "$env:LOCALAPPDATA\Android\Sdk\ndk" -Directory |
            Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
}
if (-not $Ndk -or -not (Test-Path -LiteralPath $Ndk)) {
    throw "找不到 Android NDK。请安装 NDK 27，或用 -Ndk 指定目录。"
}
$toolchain = Join-Path $Ndk "toolchains\llvm\prebuilt\windows-x86_64\bin"
$ccArm64 = Join-Path $toolchain "aarch64-linux-android21-clang.cmd"
$ccArm = Join-Path $toolchain "armv7a-linux-androideabi21-clang.cmd"
if (-not (Test-Path -LiteralPath $ccArm64) -or -not (Test-Path -LiteralPath $ccArm)) {
    throw "NDK 里找不到 clang：$toolchain"
}

$bin = Join-Path $root "bin"
New-Item -ItemType Directory -Path $bin -Force | Out-Null
$ldflags = "-s -w -X tailscale.com/version.longStamp=1.106.4-t000000000000-g000000000000 -X tailscale.com/version.shortStamp=1.106.4"

Push-Location $root
try {
    Write-Host "go vet..." -ForegroundColor Cyan
    & $goPath vet ./...
    if ($LASTEXITCODE -ne 0) { throw "go vet 失败" }

    Write-Host "编译 Windows 测试版..." -ForegroundColor Cyan
    $env:CGO_ENABLED = "0"
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    & $goPath build -trimpath -ldflags $ldflags -o (Join-Path $bin "tv-box-agent-dev.exe") .
    if ($LASTEXITCODE -ne 0) { throw "Windows 编译失败" }

    Write-Host "编译 6SE arm64（Android PIE）..." -ForegroundColor Cyan
    $env:CGO_ENABLED = "1"
    $env:GOOS = "android"
    $env:GOARCH = "arm64"
    $env:GOARM = ""
    $env:CC = $ccArm64
    & $goPath build -trimpath -buildmode=pie -ldflags $ldflags -o (Join-Path $bin "tv-box-agent-arm64") .
    if ($LASTEXITCODE -ne 0) { throw "arm64 编译失败" }

    Write-Host "编译 6SE armv7（Android PIE）..." -ForegroundColor Cyan
    $env:GOARCH = "arm"
    $env:GOARM = "7"
    $env:CC = $ccArm
    & $goPath build -trimpath -buildmode=pie -ldflags $ldflags -o (Join-Path $bin "tv-box-agent-arm") .
    if ($LASTEXITCODE -ne 0) { throw "arm 编译失败" }
}
finally {
    Pop-Location
}

Get-ChildItem -LiteralPath $bin | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    "{0}  {1}  {2}" -f $_.Name, $_.Length, $hash
}
