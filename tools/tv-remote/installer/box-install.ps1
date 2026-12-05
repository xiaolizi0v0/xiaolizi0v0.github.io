#requires -Version 5.1
<#
.SYNOPSIS
  给腾讯极光盒子 6SE（Android 10 / 1GB）安装小盒精灵、ScreenStream 和 Tailscale。

.DESCRIPTION
  - 自动识别盒子的 Android SDK 版本：
      SDK 14-20 -> TVRemoteIME 1.4.1（老 3C / Android 4.4）
      SDK 21+   -> TVRemoteIME 2.5.0（6SE / Android 10 走这个）
  - 可选安装 ScreenStream 3.10.6（6SE 的 Android 10 支持 MediaProjection）。
  - 可选安装 Tailscale Android App（-WithTailscaleApp，只把盒子加入 tailnet，不提供 HTTPS）。
  - 盒内 Tailscale + HTTPS 请用 box-agent/install-box-agent.ps1（tsnet，不依赖官方 App）。
  - 老 3C 是 Android 4.4，Tailscale 官方要求 Android 8+，装不了。

.EXAMPLE
  .\box-install.ps1 -BoxIp 192.168.1.60 -WithScreenStream

.EXAMPLE
  .\box-install.ps1 -DryRun -NoPause
#>
[CmdletBinding()]
param(
    [string]$BoxIp = "",
    [string]$Adb = "",
    [string]$ApkDir = "",
    [switch]$NoIme,
    [switch]$WithScreenStream,
    [switch]$WithTailscaleApp,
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
    $candidates += (Join-Path $PSScriptRoot "platform-tools\adb.exe")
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
    param(
        [string[]]$Arguments,
        [switch]$AllowFail
    )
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

function Find-ApkDir {
    $candidates = @()
    if ($ApkDir) { $candidates += $ApkDir }
    $candidates += (Join-Path $PSScriptRoot "apk")
    $candidates += (Join-Path $PSScriptRoot "..\apk")
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            return (Resolve-Path -LiteralPath $candidate).Path
        }
    }
    throw "找不到 apk 目录。请把 apk 放在脚本同级的 apk\ 下，或用 -ApkDir 指定。"
}

try {
    Write-Host "TVRemoteIME 盒子安装程序（极光盒子 6SE / Android 10 优先）" -ForegroundColor Green
    Write-Host "6SE 用 box-agent 把 Tailscale + HTTPS 跑在盒内；官方 App 只作备用。"

    $script:AdbPath = Resolve-AdbPath
    $apkRoot = Find-ApkDir
    $apk44 = Join-Path $apkRoot "TVRemoteIME-1.4.1-Android4.4.apk"
    $apk50 = Join-Path $apkRoot "TVRemoteIME-2.5.0-Android5+.apk"
    $screenApk = Join-Path $apkRoot "ScreenStream-3.10.6-Android5+.apk"
    $tailscaleApk = Join-Path $apkRoot "Tailscale-Android-1.104.7.apk"
    if (-not (Test-Path -LiteralPath $tailscaleApk)) {
        $tailscaleApk = Join-Path $PSScriptRoot "..\optional\tailscale-app\Tailscale-Android-1.104.7.apk"
    }
    foreach ($file in @($apk50)) {
        if (-not (Test-Path -LiteralPath $file)) { throw "缺少安装包：$file" }
    }
    if (-not (Test-Path -LiteralPath $apk44)) {
        Write-Host "未找到老 3C 的 TVRemoteIME 1.4.1；6SE 用不到它，继续。" -ForegroundColor DarkGray
    }

    Write-Host ("adb: " + $script:AdbPath)
    Write-Host ("apk: " + $apkRoot)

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
    $sdk = 0

    if ($DryRun) {
        if ($BoxIp) { $serial = $BoxIp } else { $serial = "<box>" }
        $sdk = 29
        Write-Host ("  [dry-run] 按 6SE 的 SDK 29 演示，设备 " + $serial)
    }
    else {
        $devices = Invoke-Adb -Arguments @("devices")
        $deviceLines = @($devices -split "`r?`n" | Select-Object -Skip 1)
        $deviceLine = $deviceLines | Where-Object { $_ -match "\s+device$" } | Select-Object -First 1
        if (-not $deviceLine) {
            throw "没有找到已授权的 ADB 设备。请在盒子「设置→关于」连点版本号打开开发者选项，开启 USB 调试/网络调试；USB 连接时先在盒子上点「允许」。"
        }
        $serial = ($deviceLine -split "\s+")[0]
        Write-Host ("设备: " + $serial)

        $sdkText = Invoke-Adb -Arguments @("-s", $serial, "shell", "getprop", "ro.build.version.sdk")
        $sdk = 0
        [void][int]::TryParse($sdkText.Trim(), [ref]$sdk)
        if ($sdk -le 0) { throw "读不到 Android SDK 版本：$sdkText" }
    }

    $release = "unknown"
    if (-not $DryRun) {
        $release = (Invoke-Adb -Arguments @("-s", $serial, "shell", "getprop", "ro.build.version.release") -AllowFail).Trim()
    }
    Write-Host ("Android SDK: " + $sdk + "  (release " + $release + ")")

    if ($sdk -lt 21) {
        if (-not (Test-Path -LiteralPath $apk44)) { throw "这台是 Android 4.4，需要 TVRemoteIME-1.4.1-Android4.4.apk，但包里没有。" }
        $apk = $apk44
        Write-Host "选择：TVRemoteIME 1.4.1（老 3C / Android 4.4）" -ForegroundColor Yellow
    }
    else {
        $apk = $apk50
        Write-Host "选择：TVRemoteIME 2.5.0（6SE / Android 10 走这个）" -ForegroundColor Yellow
    }

    Write-Step "安装 APK"
    $installOutput = Invoke-Adb -Arguments @("-s", $serial, "install", "-r", $apk)
    if ($installOutput) { Write-Host $installOutput }
    if ($installOutput -match "Failure") { throw "APK 安装失败：$installOutput" }

    if ($WithScreenStream) {
        if ($sdk -lt 21) {
            Write-Host "ScreenStream 需要 Android 5+；老 3C 不能装，继续用电脑上的 ADB 画面桥。" -ForegroundColor Yellow
        }
        elseif (-not (Test-Path -LiteralPath $screenApk)) {
            Write-Host ("缺少 ScreenStream：" + $screenApk + "，跳过。") -ForegroundColor Yellow
        }
        else {
            Write-Step "安装 ScreenStream（盒子内画面）"
            $screenInstall = Invoke-Adb -Arguments @("-s", $serial, "install", "-r", $screenApk)
            if ($screenInstall) { Write-Host $screenInstall }
            if ($screenInstall -match "Failure") { throw "ScreenStream 安装失败：$screenInstall" }
            $screenStart = Invoke-Adb -Arguments @("-s", $serial, "shell", "am", "start", "-n", "info.dvkr.screenstream/info.dvkr.screenstream.ui.activity.AppActivity") -AllowFail
            if ($screenStart) { Write-Host $screenStart }
            Write-Host "请在电视上打开 ScreenStream，允许录制屏幕，端口设为 8080；不看了就在 App 里停止串流。" -ForegroundColor Yellow
        }
    }

    if ($WithTailscaleApp) {
        if ($sdk -lt 26) {
            Write-Host "Tailscale 官方 App 需要 Android 8+；这台是 Android 4.x/5.x，跳过盒内 Tailscale。" -ForegroundColor Yellow
        }
        elseif (-not (Test-Path -LiteralPath $tailscaleApk)) {
            Write-Host ("缺少 Tailscale APK：" + $tailscaleApk + "，跳过。") -ForegroundColor Yellow
        }
        else {
            Write-Step "安装 Tailscale（把盒子加入 tailnet）"
            $tsInstall = Invoke-Adb -Arguments @("-s", $serial, "install", "-r", $tailscaleApk)
            if ($tsInstall) { Write-Host $tsInstall }
            if ($tsInstall -match "Failure") { throw "Tailscale 安装失败：$tsInstall" }
            $tsStart = Invoke-Adb -Arguments @("-s", $serial, "shell", "am", "start", "-n", "com.tailscale.ipn/com.tailscale.ipn.MainActivity") -AllowFail
            if ($tsStart) { Write-Host $tsStart }
            Write-Host "首次登录：电视上打开 Tailscale，按提示扫码/记下代码，在 admin console 的 Machines → Add device → Android TV 输入。" -ForegroundColor Yellow
            Write-Host "登录后盒子会有 100.x.y.z 的 Tailscale 地址；官方 Android App 不提供 tailscale serve，HTTPS 仍走 gateway。" -ForegroundColor Yellow
        }
    }

    if (-not $NoIme) {
        Write-Step "设置默认输入法（小盒精灵）"
        $ime = "com.android.tvremoteime/com.android.tvremoteime.IMEService"
        $enable = Invoke-Adb -Arguments @("-s", $serial, "shell", "ime", "enable", $ime) -AllowFail
        if ($enable) { Write-Host $enable }
        $setIme = Invoke-Adb -Arguments @("-s", $serial, "shell", "ime", "set", $ime) -AllowFail
        if ($setIme) { Write-Host $setIme }
        if ($setIme -match "Error|Unknown|not found") {
            Write-Host "ime 命令不可用，改用 settings 写入默认输入法。" -ForegroundColor Yellow
            $fallback = Invoke-Adb -Arguments @("-s", $serial, "shell", "settings", "put", "secure", "default_input_method", $ime) -AllowFail
            if ($fallback) { Write-Host $fallback }
        }
    }

    Write-Step "打开小盒精灵并做基础设置"
    $start = Invoke-Adb -Arguments @("-s", $serial, "shell", "am", "start", "-n", "com.android.tvremoteime/com.android.tvremoteime.MainActivity") -AllowFail
    if ($start) { Write-Host $start }
    $overlay = Invoke-Adb -Arguments @("-s", $serial, "shell", "appops", "set", "com.android.tvremoteime", "SYSTEM_ALERT_WINDOW", "allow") -AllowFail
    if ($overlay) { Write-Host $overlay }
    $stayOn = Invoke-Adb -Arguments @("-s", $serial, "shell", "svc", "power", "stayon", "true") -AllowFail
    if ($stayOn) { Write-Host $stayOn }
    $timeout = Invoke-Adb -Arguments @("-s", $serial, "shell", "settings", "put", "system", "screen_off_timeout", "2147483647") -AllowFail
    if ($timeout) { Write-Host $timeout }

    Write-Step "盒子地址"
    $boxAddress = $BoxIp
    if (-not $boxAddress) {
        $route = Invoke-Adb -Arguments @("-s", $serial, "shell", "ip", "route") -AllowFail
        $match = [regex]::Match($route, "src\s+([0-9\.]+)")
        if ($match.Success) { $boxAddress = $match.Groups[1].Value }
    }
    if (-not $boxAddress) { $boxAddress = "<盒子IP>" }
    Write-Host ("控制服务: http://" + $boxAddress + ":9978/")
    if ($WithScreenStream) { Write-Host ("盒子画面: http://" + $boxAddress + ":8080/") }
    Write-Host "以上是局域网 HTTP；外网/HTTPS 走 box-agent（盒内 Tailscale）或电脑上的 gateway。"

    Write-Host ""
    Write-Host "完成。下一步：" -ForegroundColor Green
    Write-Host "1) 在盒子上确认小盒精灵已获得悬浮窗权限，并保持运行；"
    if ($WithScreenStream) {
        Write-Host "2) ScreenStream 已装：在电视上授权录屏，端口 8080，不看了就停止；"
    } else {
        Write-Host "2) 画面：可重跑本脚本加 -WithScreenStream，或在电脑上启动 ADB 画面桥（8088）；"
    }
    if ($WithTailscaleApp -and $sdk -ge 26) {
        Write-Host "3) Tailscale App 已装：在电视上登录，盒子会加入 tailnet（100.x 地址）；"
        Write-Host "4) 但官方 App 不提供 HTTPS；盒内 HTTPS 请运行 box-agent/install-box-agent.ps1。"
    } else {
        Write-Host "3) 盒内 Tailscale + HTTPS：运行 box-agent/install-box-agent.ps1（tsnet，不依赖官方 App）。"
    }
}
catch {
    Write-Host ""
    Write-Host ("[ERROR] " + $_.Exception.Message) -ForegroundColor Red
    if (-not $NoPause -and -not $DryRun) { Read-Host "按回车退出" | Out-Null }
    exit 1
}

if (-not $NoPause -and -not $DryRun) { Read-Host "按回车退出" | Out-Null }
