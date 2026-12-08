# tv-box-agent：Tailscale 跑在 6SE 里，直接给 HTTPS 控制页

这是 6SE 的**盒内 Tailscale** 方案：一个 Android PIE 二进制（NDK bionic DNS），用 Tailscale 的 `tsnet` 库在盒子里跑 userspace 网络栈，不需要 root，不需要常开电脑，也不需要官方的 Tailscale Android App。

它做四件事：

- 把 6SE 加入你的 tailnet（设备名默认 `aurora-6se`）
- 用 Tailscale 的 `ListenTLS` 申请并加载 HTTPS 证书
- 在 `https://<设备名>.<tailnet>.ts.net/` 提供控制页
- 把 `/api/tv/*` 反代到 `127.0.0.1:9978`（TVRemoteIME），并直接调 Android `screencap` 提供 `/api/screen/stream.jpeg` 省电快照（ScreenStream 只是可选）

控制页里的 `adoptGatewayConfig()` 会自动识别 `/api/healthz`，把控制服务和画面地址切到同源，所以不需要再手填 IP。

## 前提

1. 6SE 已开 ADB 网络调试，电脑能 `adb connect 盒子IP:5555`。
2. 盒子已装 TVRemoteIME 2.5.0（用 `installer/box-install.ps1`）。
3. 画面：默认用 box-agent 自带 `screencap` 快照，不需要装 ScreenStream；要更高帧率再装 ScreenStream 3.10.6（端口 8080），并注意它可能和投屏接收器抢端口。
4. Tailscale 管理后台：
   - 启用 **HTTPS Certificates**（DNS 页）；
   - 创建一个 **Auth Key**（Settings → Keys → Generate auth key），建议 reusable、ephemeral 关、过期时间按需。
5. 手机/电脑也装 Tailscale，并加入同一个 tailnet，才能打开 HTTPS 地址。

## 编译

需要 Go 1.27+ 和 Android NDK 27。普通安装不需要 Go/NDK，安装包里已经有 arm64/arm 的 Android PIE 二进制；只有改代码或改控制页后才需要重新编译。

`go.mod` 使用 `replace tailscale.com => ./third_party/tailscale`。本地副本只改了 `ipn/localapi/cert.go` 和 `ipn/localapi/disabled_stubs.go`，让 Android 也能走 `/localapi/v0/cert`；不改这两处，`ListenTLS` 会一直 404、证书签不下来。编译还必须写版本 stamp，否则 Android 的 `version` 包会 panic。

```powershell
cd C:\Users\xiaolizi0v0\Desktop\ponselBlog\xiaolizi0v0.github.io\tools\tv-remote\box-agent
.\build-box-agent.ps1 -Go "C:\path\to\go.exe"
```

会生成：

- `bin\tv-box-agent-arm64`
- `bin\tv-box-agent-arm` —— 这台 6SE 实际用 32 位
- `bin\tv-box-agent-dev.exe`

`build-box-agent.ps1` 会自动把上一层的 `index.html` 复制到 `web\index.html` 再嵌入，所以改完控制页要重新编译。

## 安装到盒子

```powershell
.\install-box-agent.ps1 -BoxIp 192.168.1.60 -AuthKey tskey-auth-xxxx
```

脚本会：

- 根据 `ro.product.cpu.abi` 选 arm64 或 arm；
- 推送到 `/data/local/tmp/tv-remote/`；
- 把 Auth Key 写进 `box-agent.env`（不打印）；
- 启动 `tv-box-agent`，日志在 `/data/local/tmp/tv-remote/box-agent.log`。

如果没给 `-AuthKey`，启动后日志会打印 Tailscale 登录链接，打开授权即可：

```powershell
adb shell tail -n 50 /data/local/tmp/tv-remote/box-agent.log
```

看到类似：

```
tailscale DNS name: aurora-6se.tailxxxx.ts.net.
open: https://aurora-6se.tailxxxx.ts.net/
```

就可以在已加入同一 tailnet 的手机/电脑上打开这个地址。

## 常用命令

```powershell
# 看日志
adb shell tail -n 80 /data/local/tmp/tv-remote/box-agent.log

# 重启
adb shell "cd /data/local/tmp/tv-remote && sh start-box-agent.sh"

# 停止
adb shell "cd /data/local/tmp/tv-remote && sh stop-box-agent.sh"
```

## 为什么不用官方 Tailscale Android App

官方 App 能让 6SE 加入 tailnet（Android 8+），但它的 UI/CLI 不提供 `tailscale serve`，所以不能自己给出 `https://…ts.net/` 地址。`tsnet` 是 Tailscale 官方的 Go 库，能在进程内跑 Tailscale 并调用 `ListenTLS`，因此可以让 HTTPS 地址真正落在盒子上。

## 限制与注意

- **需要 Tailscale 账号**：免费个人版即可；多人控制就是多个 tailnet 用户/设备。
- **首次/重启后要启动**：没有 root，无法注册开机服务；盒子常开即可。断电重启后重新跑一次 `install-box-agent.ps1` 或 `start-box-agent.sh`。
- **1GB 内存**：`tv-box-agent` 常驻约 40–70MB；默认快照只在请求时抓一帧，不持续编码。ScreenStream 只在需要高帧率时开。
- **HTTPS 证书**：必须在管理后台启用 HTTPS Certificates；证书由 Tailscale 自动申请/续期。Android 版必须用本目录修补过的 `third_party/tailscale`，否则 `/localapi/v0/cert` 是 404。
- **端口**：`-listen :443` 是 tsnet 内部端口，不占 Android 的特权端口，不需要 root。
- **Android 10 兼容性**：Android PIE 二进制（NDK bionic DNS）。这台 6SE 的 `ro.product.cpu.abi=armeabi-v7a`，用 `tv-box-agent-arm`；如果 `adb shell` 报 `Permission denied`，先 `chmod 755`；如果报 `no such file`，确认 ABI 选对。
- **不是 VPN**：tsnet 只处理自己的流量，不会把盒子所有 App 都塞进 Tailscale，功耗比官方 VPN App 低。
- **电视开关**：box-agent 只能发 Android 按键；老长虹没有 HDMI-CEC 时，电视开关仍要红外网关/智能插座。盒子电源建议常开，或用智能插座上电自启。

## 本地测试

不连 Tailscale，先验证页面和反代：

```powershell
.\bin\tv-box-agent-dev.exe -dev -listen 127.0.0.1:8090 -tv http://127.0.0.1:9978 -screen http://127.0.0.1:8080
```

打开 `http://127.0.0.1:8090/`，页面应显示“控制服务在线 / 画面在线”，按键会转到 9978。`-dev` 在 Windows 上没有 `/system/bin/screencap`，快照接口会 502；要测快照，需在 Android 盒子上跑，或给 `-dev` 配一个 mock `/api/screen/stream.jpeg`。
