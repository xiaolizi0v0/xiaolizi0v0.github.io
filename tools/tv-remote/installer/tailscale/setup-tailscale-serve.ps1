#requires -Version 5.1
<#
.SYNOPSIS
  把本机 8090 端口的 TV gateway 通过 Tailscale Serve 暴露成 HTTPS 地址。

.DESCRIPTION
  前置条件：
  - 已安装 Tailscale 并登录；
  - Tailscale 管理后台已开启 MagicDNS 和 HTTPS Certificates；
  - 本机 gateway 已在 8090 端口运行。

  执行后会得到：
    https://<本机名>.<tailnet>.ts.net/

  注意：这是 tailnet 内地址，不是公网 Funnel。家人设备需要加入同一个 tailnet。
#>
[CmdletBinding()]
param(
    [int]$Port = 8090,
    [string]$Tailscale = "",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

function Resolve-Tailscale {
    if ($Tailscale) { return $Tailscale }
    $command = Get-Command tailscale.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $candidates = @(
        "C:\Program Files\Tailscale\tailscale.exe",
        "C:\Program Files (x86)\Tailscale\tailscale.exe"
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    throw "找不到 tailscale.exe。请先安装 Tailscale，或用 -Tailscale 指定路径。"
}

try {
    $ts = Resolve-Tailscale
    Write-Host ("Tailscale: " + $ts)
    Write-Host ("Gateway 端口: " + $Port)

    if ($DryRun) {
        Write-Host "  [dry-run] tailscale status --json"
        Write-Host "  [dry-run] tailscale serve --bg --https=443 $Port"
        Write-Host "  [dry-run] tailscale serve status"
        Write-Host "  [dry-run] 预期地址：https://<machine>.<tailnet>.ts.net/"
        exit 0
    }

    $version = & $ts version 2>&1 | Out-String
    Write-Host $version.Trim()

    $statusRaw = & $ts status --json 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) {
        throw "Tailscale 未登录或未运行。请先打开 Tailscale 登录，再运行本脚本。`n$statusRaw"
    }
    $status = $statusRaw | ConvertFrom-Json
    if (-not $status.Self -or -not $status.Self.DNSName) {
        throw "读不到 Tailscale 设备名。请确认已登录并且 MagicDNS 已开启。"
    }
    $dnsName = $status.Self.DNSName.TrimEnd(".")
    Write-Host ("设备名: " + $dnsName)

    Write-Host ""
    Write-Host "配置 Tailscale Serve（需要管理员权限）..." -ForegroundColor Cyan
    & $ts serve --bg --https=443 $Port
    if ($LASTEXITCODE -ne 0) {
        throw @"
tailscale serve 失败。常见原因：
1. 没有用管理员身份运行 PowerShell；
2. 管理后台没有开启 HTTPS Certificates（Admin console -> DNS -> HTTPS Certificates）；
3. 443 端口已被别的 serve 配置占用；先执行 tailscale serve status 查看。
"@
    }

    Write-Host ""
    & $ts serve status

    Write-Host ""
    Write-Host "HTTPS 地址：" -ForegroundColor Green
    Write-Host ("https://" + $dnsName + "/")
    Write-Host ""
    Write-Host "把这个地址填到控制页的「控制服务」和「画面服务」也可以；"
    Write-Host "如果页面本身就是这个地址打开的，会自动识别 gateway，不用手填。"
    Write-Host "只允许 tailnet 内设备访问；不要把 serve 换成 funnel。"
}
catch {
    Write-Host ""
    Write-Host ("[ERROR] " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
