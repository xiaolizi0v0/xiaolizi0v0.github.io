# 极光盒子 3C + Tailscale HTTPS 安装包

这套安装包解决的是：**盒子只跑遥控服务，Tailscale 跑在常开电脑/树莓派上，把盒子的控制接口和画面接口收拢成一个 HTTPS 地址。**

最终地址类似：

```text
https://tv-bridge.tailxxxx.ts.net/
```

打开这个地址就是控制页，页面里的 `/api/tv/*`、`/api/screen/*` 和页面同源，不会再有 GitHub Pages 的 HTTPS 混合内容问题。

---

## 先看结论（很重要）

- **腾讯极光盒子 3C 是 Android 4.4、1GB 内存，不能装 Tailscale。** Tailscale 官方 Android 客户端要求 **Android 8.0+**，3C 的 minSdk 不够，装 APK 也起不来。
- 盒子端只装 **小盒精灵 TVRemoteIME 1.4.1**，负责 9978 端口的按键、打字、启动应用。
- **Tailscale 装在常开电脑或树莓派上**；本包的 `gateway` 把：
  - `http://盒子:9978` 控制接口
  - `http://电脑:8088` ADB 画面桥
  代理到同一个 HTTPS 地址下。
- 这不是把 Tailscale 装进盒子，而是让盒子“间接”拥有一个 Tailscale HTTPS 入口。3C 的硬件限制绕不过去，这是正确做法。

### 如果一定要“Tailscale 跑在盒子上”

需要把三件事分开看：

1. **官方 Tailscale Android App**：要求 Android 8.0+，3C 的 Android 4.4 直接装不上；即使强行改 minSdk，也会因为缺少新 API 起不来。
2. **Android 版 Tailscale 只做客户端**：它能把盒子加入 tailnet，但不提供 `tailscale serve` 这种“把本地端口发布成 HTTPS 域名”的能力。所以“盒子自己跑 Tailscale + 自己给出 HTTPS 地址”在官方 App 上不成立。
3. **root / 第三方 ROM + 静态 `tailscaled`**：理论上可以用 `--tun=userspace-networking` 跑 Linux ARM 版 `tailscaled`，再执行 `tailscale serve`。但这需要 root 或刷机、要自己处理 DNS/iptables/开机自启，3C 的 1GB 内存也不宽裕，不适合给老人长期使用；本安装包不采用这条路线。

更实际的两个替代：

- **换 Android 8+ 的盒子**：能装 Tailscale App，把盒子加入 tailnet；HTTPS 地址仍要由一台能跑 `tailscale serve` 的电脑/路由器提供。
- **用 Tailscale 子网路由**：在常开电脑或路由器上执行 `tailscale up --advertise-routes=192.168.1.0/24`，在管理后台批准后，远程设备可以直接访问盒子的局域网 IP（如 `http://192.168.1.60:9978`）。盒子本身不装 Tailscale，但“从 Tailscale 网络能访问盒子”这个目标达到了。控制页仍建议走本包的 gateway，才有 HTTPS 和统一入口。

---

## 架构

```text
                  Tailscale tailnet（只有家人设备）
                           │
                  https://tv-bridge.xxx.ts.net/
                           │
                  ┌────────▼────────┐
                  │  tv_gateway.py  │  8090，只监听 127.0.0.1
                  │  /              │  -> index.html
                  │  /api/tv/*      │  -> 127.0.0.1:9978
                  │  /api/screen/*  │  -> 127.0.0.1:8088
                  └───────┬─────────┘
                          │
          ┌───────────────┴────────────────┐
          │                                │
  TVRemoteIME 9978                 ADB 画面桥 8088
  （盒子上的小盒精灵）              （电脑通过 ADB 抓盒子画面）
          │                                │
          └───────────────┬────────────────┘
                          │
                 腾讯极光盒子 3C（Android 4.4）
                 长虹电视（HDMI）
```

---

## 包内容

```text
tv-remote-installer/
├─ box-install.ps1 / .bat / .sh     # 盒子端 TVRemoteIME 安装
├─ apk/
│  ├─ TVRemoteIME-1.4.1-Android4.4.apk   # 3C 用这个
│  ├─ TVRemoteIME-2.5.0-Android5+.apk    # Android 5+ 盒子用
│  └─ ScreenStream-3.10.6-Android5+.apk  # 仅 Android 5+，3C 不用
├─ gateway/
│  ├─ tv_gateway.py                 # 页面 + 控制 + 画面统一反向代理
│  ├─ start-gateway.bat / .sh
│  └─ tv-gateway.service.example    # 树莓派/Linux systemd
├─ tailscale/
│  ├─ setup-tailscale-serve.ps1
│  └─ setup-tailscale-serve.sh
└─ web/
   └─ index.html                    # 控制页（与仓库 tools/tv-remote/index.html 同源）
```

---

## 一、盒子端安装

### 1. 盒子准备

1. 盒子接上网线或 Wi-Fi，记下局域网 IP（例如 `192.168.1.60`）。
2. 打开开发者选项：设置 → 关于 → 连续点“版本号”。
3. 打开 **USB 调试** 和 **网络调试**（不同固件叫法略有差异）。
4. 首次 USB 连接时，电视上会弹“允许 USB 调试”，选允许。

### 2. Windows 安装

在解压后的目录打开 PowerShell：

```powershell
.\box-install.ps1 -BoxIp 192.168.1.60
```

或双击：

```bat
box-install.bat -BoxIp 192.168.1.60
```

脚本会：

- 自动读取盒子的 Android SDK；
- SDK 14–20 选 **TVRemoteIME 1.4.1**（3C 就是这一类）；
- SDK 21+ 选 **TVRemoteIME 2.5.0**；
- 安装后尝试设为默认输入法、打开小盒精灵、允许悬浮窗、保持唤醒。

先空跑看命令可以加：

```powershell
.\box-install.ps1 -DryRun -NoPause
```

### 3. Linux / macOS 安装

```bash
chmod +x box-install.sh
./box-install.sh 192.168.1.60
```

### 4. 手动确认

- 电视上能看到“小盒精灵”界面；
- 设置里默认输入法是“小盒精灵”；
- 在电脑浏览器打开 `http://盒子IP:9978/` 能看到控制服务页面或返回内容；
- 如果输入法设置失败，手动进盒子“设置 → 语言和输入法 → 当前输入法”选小盒精灵。

> 3C 不要装 `ScreenStream`，它是 Android 5+ 的 MediaProjection 方案，Android 4.4 用不了。画面由电脑上的 ADB 桥负责。

---

## 二、常开电脑 / 树莓派

### 1. 依赖

- Python 3.8+；
- ADB（Android platform-tools）；
- 画面桥如果要流畅 MJPEG，安装 Pillow：

```bash
pip install pillow
```

### 2. 启动 ADB 画面桥

Windows：

```bat
bridge\start-bridge.bat 192.168.1.60:5555
```

Linux / 树莓派：

```bash
./bridge/start-bridge.sh 192.168.1.60:5555
```

默认监听 `8088`。先打开 `http://127.0.0.1:8088/health` 确认 `ok: true`。

### 3. 启动 gateway

Windows：

```bat
gateway\start-gateway.bat 8090
```

Linux：

```bash
./gateway/start-gateway.sh 8090
```

默认配置就是：

- 控制：`http://127.0.0.1:9978`
- 画面：`http://127.0.0.1:8088`
- 页面：自动查找 `web/index.html` 或仓库 `tools/tv-remote/index.html`
- 监听：`127.0.0.1:8090`（只给本机 Tailscale Serve 用）

检查：

```text
http://127.0.0.1:8090/api/healthz
```

应返回：

```json
{"gateway":"tv-remote-gateway","version":"1.0.0","control":true,"screen":true,"ir":false}
```

### 4. Windows 开机自启（可选）

```powershell
.\install-gateway.ps1
```

会在当前用户登录时启动 gateway。卸载：

```powershell
.\install-gateway.ps1 -Uninstall
```

### 5. Linux 开机自启（可选）

参考 `gateway/tv-gateway.service.example`：

```bash
sudo cp gateway/tv-gateway.service.example /etc/systemd/system/tv-gateway.service
sudo systemctl daemon-reload
sudo systemctl enable --now tv-gateway
```

---

## 三、Tailscale HTTPS

### 1. 安装并登录

在常开电脑/树莓派安装 Tailscale，登录同一个 tailnet。Windows 版装好后确认托盘图标在线。

### 2. 管理后台打开两个开关

Tailscale Admin console → **DNS**：

- **MagicDNS**：开启；
- **HTTPS Certificates**：开启。

没有开 HTTPS Certificates，`tailscale serve` 会拿不到证书。

### 3. 配置 Serve

Windows（管理员 PowerShell）：

```powershell
.\tailscale\setup-tailscale-serve.ps1
```

Linux：

```bash
chmod +x tailscale/setup-tailscale-serve.sh
./tailscale/setup-tailscale-serve.sh 8090
```

脚本等价于：

```bash
tailscale serve --bg --https=443 8090
tailscale serve status
```

成功后会输出：

```text
https://<机器名>.<tailnet>.ts.net/
```

### 4. 打开地址

在已加入同一 tailnet 的手机/电脑浏览器打开这个 HTTPS 地址：

- 页面由 gateway 提供；
- 页面会自动请求 `/api/healthz`，识别到 gateway 后自动填入：
  - 控制服务：`https://<地址>/api/tv`
  - 画面服务：`https://<地址>/api/screen/stream.jpeg`
- 不需要手动填 IP。

### 5. 如果继续用 GitHub Pages

GitHub Pages 上的页面也能用，只是首次要在“连接设置”里填：

```text
控制服务：https://<机器名>.<tailnet>.ts.net/api/tv
画面服务：https://<机器名>.<tailnet>.ts.net/api/screen/stream.jpeg
```

因为两边都是 HTTPS，不会再触发混合内容拦截。

> 不要把 `serve` 换成 `funnel`。Funnel 是公网地址，而 9978/8088 没有登录密码，暴露到公网等于把电视控制权交给所有人。只用 tailnet 内的 Serve。

---

## 四、端口和低功耗

| 端口 | 用途 | 是否需要对公网开放 |
|---|---|---|
| 9978 | TVRemoteIME 控制 | 否 |
| 8088 | ADB 画面桥 | 否 |
| 5555 | 盒子 ADB | 否 |
| 8090 | gateway，只监听 127.0.0.1 | 否 |
| 443 | Tailscale Serve（tailnet 内） | 否，不需要路由器端口映射 |

省电建议：

- 控制页默认 **省电快照 1.5 秒/张**；老人模式改成 2 秒/张并切后台暂停；
- gateway 和画面桥放在常开电脑/树莓派上，盒子不装额外常驻软件；
- 盒子保持常开，不要依赖“远程断电再上电”唤醒：3C 休眠后 9978 服务会停，远程唤不醒；
- 电视老长虹没有 HDMI-CEC，电视开关仍需红外网关或智能插座，和本安装包分开处理。

---

## 五、故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `tailscale serve` 报权限错误 | 没用管理员权限 | Windows 用管理员 PowerShell；Linux 用 sudo |
| 没有 HTTPS 地址/证书报错 | 后台没开 HTTPS Certificates | Admin console → DNS → 开启 HTTPS Certificates |
| 页面打开 502 | 控制或画面后端没启动 | 检查 9978、8088；打开 gateway 的 `/api/healthz` |
| 页面能开但无画面 | ADB 没连上/未授权 | `adb devices` 看是否为 `device`；重新插拔并在电视上允许 |
| 中文打字失败 | 输入法没切到小盒精灵 | 盒子设置里手动选默认输入法 |
| 盒子装 Tailscale 失败 | Android 4.4 低于官方要求 | 不要在盒子上装；Tailscale 放电脑/树莓派 |
| GitHub Pages 仍连不上 | 地址填成了 http 或裸 IP | 填 `https://.../api/tv` 和 `.../api/screen/stream.jpeg` |

---

## 六、安全边界

- gateway 默认只监听 `127.0.0.1`，由 Tailscale Serve 转发；
- 不开放路由器端口，不用公网 IP；
- 家人设备加入同一个 tailnet 才能访问；
- 如果 tailnet 里人多，建议在 Tailscale ACL 里只允许家人设备访问这台 gateway；
- 9978/8088 本身没有密码，**绝对不要**直接做端口映射或 Funnel。

参考：

- Tailscale Android 安装要求（Android 8+）：<https://tailscale.com/kb/1079/install-android>
- Tailscale Serve 命令：<https://tailscale.com/kb/1242/tailscale-serve>
- Tailscale 子网路由：<https://tailscale.com/kb/1019/subnets>
