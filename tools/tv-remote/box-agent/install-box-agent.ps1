#requires -Version 5.1
<#
.SYNOPSIS
  把 tv-box-agent 推到腾讯极光盒子 6SE，并在盒子上启动 Tailscale(tsnet) + HTTPS 控制页。

.DESCRIPTION
  - 不需要 root；通过 adb shell 运行 Android PIE 二进制。
  - 盒子加入 tailnet 后，直接访问 https://<主机名>.<tailnet>.ts.net/
  - 控制页、/api/tv、/api/screen 都由这个进程提供，不再需要常开电脑。
  - 需要先在 Tailscale 管理后台启用 HTTPS Certificates，并创建一个 Auth Key。
  - 盒子上仍需安装 TVRemoteIME 2.5.0；画面可用 ScreenStream 3.10.6。

.EXAMPLE
  .\install-box-agent.ps1 -BoxIp 192.168.1.60 -AuthKey tskey-auth-xxxx

.EXAMPLE
  .\install-box-agent.ps1 -DryRun -NoPause
#>
[CmdletBinding()]
param(
    [string]$BoxIp = "",
    [string]$Adb = "",
    [string]$AuthKey = "",
    [string]$Hostname = "aurora-6se",
    [switch]$DryRun,
    [switch]$NoPause
)

$ErrorActionPreference = "Stop"
$script:AdbPath = $null

function Write-Step([string]$Text) {
    Write-Host ""
    Write-Host ("== " + $Text) -ForegroundColor Cyan
}

function Resolve-AdbPath {
    $candidates = @()
    if ($Adb) { $candidates += $Adb }
    if ($env:ADB) { $candidates += $env:ADB }
    $candidates += (Join-Path $PSScriptRoot "..\installer\platform-tools\adb.exe")
    $candidates += "adb.exe"
    foreach ($candidate in $candidates) {
        if (-not $candidate) { continue }
        $command = Get-Command $candidate -ErrorAction SilentlyContinue
        if ($command) { return $command.Source }
        if (Test-Path -LiteralPath $candidate) { return (Resolve-Path -LiteralPath $candidate).Path }
    }
    throw "找不到 adb。请安装 Android platform-tools，或用 -Adb 指定 adb.exe 的完整路径。"
}

function Invoke-Adb {
    param([string[]]$Arguments, [switch]$AllowFail)
    if ($DryRun) {
        Write-Host ("  [dry-run] adb " + ($Arguments -join " ")) -ForegroundColor DarkGray
        return ""
    }
    $output = & $script:AdbPath @Arguments 2>&1
    $code = $LASTEXITCODE
    $text = ($output | Out-String).Trim()
    if ($code -ne 0 -and -not $AllowFail) {
        throw ("adb " + ($Arguments -join " ") + " 失败（exit " + $code + "）：`n" + $text)
    }
    return $text
}

try {
    Write-Host "tv-box-agent 安装器（极光盒子 6SE / Android 10）" -ForegroundColor Green
    Write-Host "Tailscale 直接跑在盒子里，HTTPS 由 tsnet 的 ListenTLS 提供。"

    if ($Hostname -notmatch '^[a-zA-Z0-9-]{1,63}$') {
        throw "Hostname 只能是字母、数字和减号，最长 63 个字符。"
    }

    $script:AdbPath = Resolve-AdbPath
    $binRoot = Join-Path $PSScriptRoot "bin"
    if (-not (Test-Path -LiteralPath $binRoot)) {
        throw "缺少 bin 目录。请先运行 build-box-agent.ps1 编译。"
    }

    if ($BoxIp) {
        $endpoint = $BoxIp.Trim()
        if ($endpoint -notmatch ":") { $endpoint = $endpoint + ":5555" }
        Write-Step ("连接盒子 " + $endpoint)
        $connect = Invoke-Adb -Arguments @("connect", $endpoint) -AllowFail
        if ($connect) { Write-Host $connect }
        Start-Sleep -Milliseconds 800
    }

    Write-Step "查找 ADB 设备"
    $serial = ""
    $abi = "arm64-v8a"
    $sdk = 29

    if ($DryRun) {
        $serial = if ($BoxIp) { $BoxIp } else { "<box>" }
        Write-Host ("  [dry-run] 按 6SE 的 Android 10 / arm64-v8a 演示，设备 " + $serial)
    }
    else {
        $devices = Invoke-Adb -Arguments @("devices")
        $deviceLine = @($devices -split "`r?`n" | Select-Object -Skip 1) |
            Where-Object { $_ -match "\s+device$" } | Select-Object -First 1
        if (-not $deviceLine) {
            throw "没有找到已授权的 ADB 设备。请在盒子「设置→关于」连点版本号打开开发者选项，开启 USB 调试/网络调试；USB 连接时先在盒子上点「允许」。"
        }
        $serial = ($deviceLine -split "\s+")[0]
        Write-Host ("设备: " + $serial)

        $abi = (Invoke-Adb -Arguments @("-s", $serial, "shell", "getprop", "ro.product.cpu.abi")).Trim()
        $sdkText = Invoke-Adb -Arguments @("-s", $serial, "shell", "getprop", "ro.build.version.sdk")
        [void][int]::TryParse($sdkText.Trim(), [ref]$sdk)
        Write-Host ("ABI: " + $abi + "   SDK: " + $sdk)
    }

    $binary = if ($abi -match "arm64") {
        Join-Path $binRoot "tv-box-agent-arm64"
    } elseif ($abi -match "armeabi|arm") {
        Join-Path $binRoot "tv-box-agent-arm"
    } else {
        throw ("不支持的 ABI：" + $abi + "。6SE 应该是 arm64-v8a 或 armeabi-v7a。")
    }
    if (-not (Test-Path -LiteralPath $binary)) {
        throw ("缺少二进制：" + $binary + "，请先运行 build-box-agent.ps1。")
    }
    if ($sdk -lt 21) {
        Write-Host "警告：Android 4.4 的内核可能跑不了这个 Go 二进制；6SE 请用 Android 10。" -ForegroundColor Yellow
    }

    Write-Step "推送文件到 /data/local/tmp/tv-remote"
    Invoke-Adb -Arguments @("-s", $serial, "shell", "mkdir", "-p", "/data/local/tmp/tv-remote") | Out-Null
    Invoke-Adb -Arguments @("-s", $serial, "push", $binary, "/data/local/tmp/tv-remote/tv-box-agent") | Out-Null
    Invoke-Adb -Arguments @("-s", $serial, "push", (Join-Path $PSScriptRoot "start-box-agent.sh"), "/data/local/tmp/tv-remote/start-box-agent.sh") | Out-Null
    Invoke-Adb -Arguments @("-s", $serial, "shell", "chmod", "755", "/data/local/tmp/tv-remote/tv-box-agent", "/data/local/tmp/tv-remote/start-box-agent.sh") | Out-Null

    if ($AuthKey) {
        Write-Step "写入 Tailscale Auth Key（不会打印）"
        $envFile = Join-Path $env:TEMP ("box-agent-env-" + [guid]::NewGuid().ToString("N") + ".txt")
        try {
            $content = "TS_AUTHKEY=" + $AuthKey.Trim() + "`nBOX_HOST=" + $Hostname + "`n"
            [IO.File]::WriteAllText($envFile, $content, (New-Object Text.UTF8Encoding($false)))
            Invoke-Adb -Arguments @("-s", $serial, "push", $envFile, "/data/local/tmp/tv-remote/box-agent.env") | Out-Null
            Invoke-Adb -Arguments @("-s", $serial, "shell", "chmod", "600", "/data/local/tmp/tv-remote/box-agent.env") | Out-Null
        }
        finally {
            if (Test-Path -LiteralPath $envFile) { Remove-Item -LiteralPath $envFile -Force }
        }
    }
    elseif (-not $DryRun) {
        Write-Host "未提供 -AuthKey：启动后会在日志里打印登录链接，打开链接授权即可。" -ForegroundColor Yellow
    }

    Write-Step "启动 tv-box-agent"
    $start = Invoke-Adb -Arguments @("-s", $serial, "shell", "cd", "/data/local/tmp/tv-remote", "&&", "sh", "start-box-agent.sh") -AllowFail
    if ($start) { Write-Host $start }

    Write-Step "查看启动日志"
    Start-Sleep -Seconds 2
    $log = Invoke-Adb -Arguments @("-s", $serial, "shell", "tail", "-n", "30", "/data/local/tmp/tv-remote/box-agent.log") -AllowFail
    if ($log) { Write-Host $log }

    Write-Host ""
    Write-Host "完成。下一步：" -ForegroundColor Green
    Write-Host "1) 如果日志出现 'To authenticate, visit'，在浏览器打开那个链接完成 Tailscale 登录；"
    Write-Host "2) 等日志出现 'tailscale DNS name' 后，访问 https://<主机名>.<tailnet>.ts.net/；"
    Write-Host ("   主机名是 " + $Hostname + "，tailnet 域名在 Tailscale 管理后台看。")
    Write-Host "3) 手机/电脑装 Tailscale 并加入同一个 tailnet，才能打开这个 HTTPS 地址；"
    Write-Host "4) 盒子重启后需要重新运行本脚本，或在 adb 里执行 start-box-agent.sh。"
}
catch {
    Write-Host ""
    Write-Host ("[ERROR] " + $_.Exception.Message) -ForegroundColor Red
    if (-not $NoPause -and -not $DryRun) { Read-Host "按回车退出" | Out-Null }
    exit 1
}

if (-not $NoPause -and -not $DryRun) { Read-Host "按回车退出" | Out-Null }
