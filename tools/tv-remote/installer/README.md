# 6SE 安装说明

> 在仓库里本文件位于 `installer/`；解压安装包后，`box-install.ps1` 在压缩包根目录，直接在那里运行即可。

这台盒子是 **腾讯极光盒子 6SE（Android 10 / 1GB / 32GB / H618 / 百兆网口）**，不是老 3C。装包逻辑已经按 6SE 改过；`README-3C-legacy.md` 只给老 3C 用。

## 一次性装完盒子端

```powershell
cd tools\tv-remote\installer
.\box-install.ps1 -BoxIp 192.168.1.60
```

做三件事：

1. 按 SDK 选 `TVRemoteIME 2.5.0`（6SE 是 SDK 29），装好并设为默认输入法；
2. 不强制装 ScreenStream；画面默认用 box-agent 的 `screencap` 省电快照；
3. 打开悬浮窗、保持唤醒，方便远程控制。

装完在电视上：

- 打开小盒精灵，确认已经设为默认输入法；否则 `9978` 不监听；
- 要更高帧率再装 ScreenStream，端口 **8080**，注意它可能和投屏接收器抢端口；
- 省电快照 3 秒一张，不需要录屏授权。

## 盒内 Tailscale + HTTPS

`installer` 只装遥控/画面。**Tailscale 直接跑在盒子里 + HTTPS 地址** 用上一层 `box-agent`：

```powershell
cd tools\tv-remote\box-agent
.\build-box-agent.ps1 -Go "C:\path\to\go.exe"
.\install-box-agent.ps1 -BoxIp 192.168.1.60 -AuthKey tskey-auth-xxxx
```

需要先在 Tailscale 管理后台：

- DNS → 启用 **HTTPS Certificates**；
- Settings → Keys → 生成 **Auth Key**（reusable，ephemeral 关）。

装完访问：

```
https://aurora-6se.<你的 tailnet>.ts.net/
```

家人手机/电脑也装 Tailscale、加入同一 tailnet 才能打开。完整说明看 `../README.md` 和 `../box-agent/README.md`。

## 参数

`box-install.ps1`：

| 参数 | 说明 |
|---|---|
| `-BoxIp` | 盒子局域网 IP；不填就走 USB adb |
| `-WithScreenStream` | 可选装 ScreenStream（省电快照不需要） |
| `-WithTailscaleApp` | 装官方 Tailscale App（只入 tailnet，不提供 HTTPS；一般不用） |
| `-DryRun` | 只打印命令，不执行 |
| `-NoIme` | 不设置默认输入法 |

`box-agent/install-box-agent.ps1`：

| 参数 | 说明 |
|---|---|
| `-BoxIp` | 盒子 IP |
| `-AuthKey` | Tailscale Auth Key；不填则日志里出登录链接 |
| `-Hostname` | 默认 `aurora-6se`，会变成 HTTPS 域名前缀 |
| `-DryRun` | 只打印命令 |

## 老 3C 怎么办

- 3C 是 Android 4.4，没有 MediaProjection，ScreenStream 装不上；
- 官方 Tailscale 要求 Android 8+，盒内 Tailscale 也跑不了；
- 只能用 `TVRemoteIME 1.4.1` + 电脑 ADB 画面桥 + 电脑 Tailscale Serve。

完整旧步骤在 `README-3C-legacy.md`，不要拿 6SE 去套。
