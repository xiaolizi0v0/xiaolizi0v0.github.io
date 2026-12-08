#requires -Version 5.1
<#
.SYNOPSIS
  打包 6SE 的盒内 Tailscale 安装包（只含 6SE 需要的文件）。

.DESCRIPTION
  包含：
  - TVRemoteIME 2.5.0 / ScreenStream 3.10.6
  - box-agent 的 arm64/arm 二进制、启停脚本、安装脚本、源码
  - 控制页
  - 6SE 说明

  不包含老 3C 的 ADB 桥、电脑网关、官方 Tailscale App。

.EXAMPLE
  .\build-package.ps1
#>
[CmdletBinding()]
param(
    [string]$Output = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not $Output) {
    $Output = Join-Path $root "dist\tv-remote-6se-box-agent.zip"
}
$outputDir = Split-Path -Parent $Output
if (-not (Test-Path -LiteralPath $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
}

$stage = Join-Path $env:TEMP ("tv-remote-6se-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage -Force | Out-Null

try {
    Write-Host "复制 6SE 安装脚本..."
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "box-install.ps1") -Destination (Join-Path $stage "box-install.ps1") -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "box-install.bat") -Destination (Join-Path $stage "box-install.bat") -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "box-install.sh") -Destination (Join-Path $stage "box-install.sh") -Force

    Write-Host "复制 APK..."
    $stageApk = Join-Path $stage "apk"
    New-Item -ItemType Directory -Path $stageApk -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $root "apk\TVRemoteIME-2.5.0-Android5+.apk") -Destination $stageApk -Force
    Copy-Item -LiteralPath (Join-Path $root "apk\ScreenStream-3.10.6-Android5+.apk") -Destination $stageApk -Force
    Copy-Item -LiteralPath (Join-Path $root "apk\SHA256.txt") -Destination $stageApk -Force

    Write-Host "复制 box-agent..."
    $stageAgent = Join-Path $stage "box-agent"
    New-Item -ItemType Directory -Path $stageAgent -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $root "box-agent\install-box-agent.ps1") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\start-box-agent.sh") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\stop-box-agent.sh") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\README.md") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\main.go") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\go.mod") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\go.sum") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\build-box-agent.ps1") -Destination $stageAgent -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\third_party") -Destination $stageAgent -Recurse -Force
    $stageBin = Join-Path $stageAgent "bin"
    New-Item -ItemType Directory -Path $stageBin -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $root "box-agent\bin\tv-box-agent-arm64") -Destination $stageBin -Force
    Copy-Item -LiteralPath (Join-Path $root "box-agent\bin\tv-box-agent-arm") -Destination $stageBin -Force

    Write-Host "复制控制页..."
    $stageWeb = Join-Path $stage "web"
    New-Item -ItemType Directory -Path $stageWeb -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $root "index.html") -Destination (Join-Path $stageWeb "index.html") -Force

    Write-Host "复制说明..."
    Copy-Item -LiteralPath (Join-Path $root "README.md") -Destination (Join-Path $stage "README.md") -Force
    Copy-Item -LiteralPath (Join-Path $root "installer\README.md") -Destination (Join-Path $stage "安装说明.md") -Force

    if (Test-Path -LiteralPath $Output) { Remove-Item -LiteralPath $Output -Force }
    Write-Host "压缩到 $Output ..."
    Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $Output -CompressionLevel Optimal -Force

    $hash = Get-FileHash -LiteralPath $Output -Algorithm SHA256
    $hashFile = $Output + ".sha256.txt"
    ($hash.Hash + "  " + (Split-Path -Leaf $Output)) | Set-Content -LiteralPath $hashFile -Encoding ASCII

    $size = (Get-Item -LiteralPath $Output).Length
    Write-Host ""
    Write-Host ("完成：" + $Output) -ForegroundColor Green
    Write-Host ("大小：" + [math]::Round($size / 1MB, 2) + " MB")
    Write-Host ("SHA256：" + $hash.Hash)
    Write-Host ("校验文件：" + $hashFile)
}
finally {
    if (Test-Path -LiteralPath $stage) {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
