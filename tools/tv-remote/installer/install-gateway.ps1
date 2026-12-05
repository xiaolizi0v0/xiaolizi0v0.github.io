#requires -Version 5.1
<#
.SYNOPSIS
  把 TV gateway 注册成当前用户登录时自动启动的计划任务。

.EXAMPLE
  .\install-gateway.ps1

.EXAMPLE
  .\install-gateway.ps1 -Uninstall
#>
[CmdletBinding()]
param(
    [int]$Port = 8090,
    [string]$Python = "",
    [switch]$Uninstall,
    [switch]$NoStart
)

$ErrorActionPreference = "Stop"
$taskName = "TVRemoteGateway"
$scriptPath = Join-Path $PSScriptRoot "gateway\tv_gateway.py"
$workDir = Join-Path $PSScriptRoot "gateway"

try {
    if ($Uninstall) {
        $existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
        if ($existing) {
            Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
            Write-Host "已删除计划任务 $taskName" -ForegroundColor Green
        }
        else {
            Write-Host "没有找到计划任务 $taskName"
        }
        exit 0
    }

    if (-not (Test-Path -LiteralPath $scriptPath)) {
        throw "找不到 gateway 脚本：$scriptPath"
    }

    $pythonCommand = $null
    if ($Python) {
        $pythonCommand = Get-Command $Python -ErrorAction SilentlyContinue
        if (-not $pythonCommand) { throw "找不到 Python：$Python" }
    }
    else {
        $pythonCommand = Get-Command pythonw.exe -ErrorAction SilentlyContinue
        if (-not $pythonCommand) {
            $pythonCommand = Get-Command python.exe -ErrorAction SilentlyContinue
        }
    }
    if (-not $pythonCommand) {
        throw "找不到 pythonw.exe / python.exe。请安装 Python 3.8+，或用 -Python 指定路径。"
    }

    $arguments = '"' + $scriptPath + '" --port ' + $Port
    $action = New-ScheduledTaskAction -Execute $pythonCommand.Source -Argument $arguments -WorkingDirectory $workDir
    $trigger = New-ScheduledTaskTrigger -AtLogOn
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description "TV Remote Gateway (port $Port)" -Force | Out-Null
    Write-Host ("已注册计划任务 " + $taskName + "，登录后自动启动 gateway:" + $Port) -ForegroundColor Green

    if (-not $NoStart) {
        Start-ScheduledTask -TaskName $taskName
        Write-Host "已尝试立即启动。检查 http://127.0.0.1:$Port/api/healthz"
    }
}
catch {
    Write-Host ""
    Write-Host ("[ERROR] " + $_.Exception.Message) -ForegroundColor Red
    Write-Host "如果提示拒绝访问，请用管理员 PowerShell 运行。"
    exit 1
}
