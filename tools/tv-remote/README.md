# 长虹老电视 + 腾讯极光盒子 6SE：家属远程照护方案

这套方案按 **6SE（Android 10 / 1GB 内存 / 32GB 存储 / 全志 H618 / 百兆网口）** 重写。核心变化：**Tailscale 不再跑在常开电脑上，而是用 `tsnet` 直接跑在 6SE 盒子里**，由盒子自己给出 `https://…ts.net/` 的 HTTPS 控制页。

> 老 3C（Android 4.4）的旧方案已移到 `README-3C-legacy.md`，仅作历史参考；6SE 不要照它装。

## 1. 先看结论

- **控制**：盒子装 `TVRemoteIME 2.5.0`，端口 9978；**必须把小盒精灵设为默认输入法**，9978 才会监听。多人可同时打开网页按键、打字。
- **画面**：6SE 默认用 `box-agent` 直接调 Android `screencap` 的**省电快照**，3 秒一张，不需要 ScreenStream、不需要录屏授权。ScreenStream 只作为可选的高帧率方案。
- **远程 + HTTPS**：盒子跑 `tv-box-agent`（Tailscale 官方 `tsnet` 库，userspace，不需要 root），直接在盒内提供：
  - `https://aurora-6se.tail6646b7.ts.net/` 控制页
  - `/api/tv/*` → 盒子 9978
  - `/api/screen/stream.jpeg` → 盒内 `screencap` 快照
- **多人**：家人手机/电脑装 Tailscale，加入同一个 tailnet，打开同一个 HTTPS 地址即可；不需要公网 IP、端口映射、DDNS。
- **低功耗**：6SE 常开约 3–6W；不再需要 24 小时开电脑。快照 3–5 秒一张，不看了页面自动断开。
- **电视开关**：老长虹一般没有 HDMI-CEC，盒子关不了电视；要红外网关（ESP32/Broadlink）或智能插座。盒子建议常开，断电后无法远程唤醒。
- **腾讯会议**：6SE 的 1GB 内存跑不了腾讯会议 Rooms（要求 Android 8+、至少 3GB 内存）。视频通话仍需一台迷你主机/旧笔记本 + 摄像头，或家人用手机开会；盒子继续只管看电视。

## 2. 最终拓扑

```
                          Tailscale tailnet（私有）
   家人手机/电脑  ─────────────────────────────────┐
   （装 Tailscale，加入同一 tailnet）                │
                                                    ▼
                                      https://aurora-6se.<tailnet>.ts.net/
                                                    │
                                     ┌──────────────▼──────────────┐
                                     │ 腾讯极光盒子 6SE（Android 10）│
                                     │                             │
                                     │ tv-box-agent（tsnet :443）   │
                                     │   ├─ 控制页 index.html       │
                                     │   ├─ /api/tv  → 127.0.0.1:9978│
                                     │   └─ /api/screen/stream.jpeg │
                                     │        └─ 盒内 screencap 快照 │
                                     │                             │
                                     │ TVRemoteIME 2.5.0  :9978     │
                                     │ ScreenStream 3.10.6 :8080 可选│
                                     └──────────────┬──────────────┘
                                                    │ HDMI
                                     ┌──────────────▼──────────────┐
                                     │ 长虹老电视（HDMI/AV）        │
                                     │ 红外网关/智能插座管电视开关   │
                                     └─────────────────────────────┘
```

路由器给 6SE 做 **DHCP 地址保留**（按 MAC 绑定），避免盒子 IP 变化后 ScreenStream/ADB 地址变。Tailscale 地址不受局域网 IP 影响。

## 3. 这条方案怎么满足需求

| 需求 | 实现 |
|---|---|
| 网线连接 | 6SE 百兆网口；ScreenStream 设置里关掉“仅 WiFi” |
| 远程按键/打字 | TVRemoteIME 2.5.0，端口 9978；必须设为默认输入法 |
| 远程看盒子画面 | `box-agent` 调 `screencap`，3–5 秒一张省电快照；ScreenStream 可选 |
| 多人同时控制 | 多个 Tailscale 用户/设备打开同一个 HTTPS 页；快照有 700ms 合并缓存 |
| 公网 HTTPS 地址 | `tv-box-agent` 用 tsnet `ListenTLS`；已修补 Android 端证书接口，证书可正常签发 |
| 电视开关 | 红外网关或智能插座；盒子本身用 Android POWER 键 |
| 盒子开关 | 建议常开；断电重启后要重新启动 box-agent |
| 低功耗 | 盒子 3–6W，无常开电脑；默认快照，不持续编码 |
| 老人观看 | 电视端只负责显示；家人远程操作，页面有大字/老人模式 |
| 腾讯会议 | 6SE 跑不了 Rooms；加迷你主机/旧笔记本，或家人手机开会 |

## 4. 安装前准备

1. **Tailscale 账号**：免费个人版即可；记下你的 tailnet 名称（形如 `tailxxxx.ts.net`）。
2. **启用 HTTPS**：Tailscale 管理后台 → DNS → **HTTPS Certificates** → Enable。`ListenTLS` 依赖它，不启用会报错。
3. **创建 Auth Key**：Settings → Keys → Generate auth key。建议：
   - Reusable：开（方便重装）
   - Ephemeral：关（盒子重启不要掉设备）
   - Expiry：按需，别设太短
4. **电脑装 adb**：Android platform-tools，能 `adb connect 盒子IP:5555`。
5. **盒子打开网络调试**：设置 → 关于 → 连点版本号 → 开发者选项 → USB/网络调试。
6. **同一个 tailnet**：家人手机/电脑也装 Tailscale，登录同一账号或被邀请进 tailnet。

## 5. 安装步骤

### 5.1 盒子基础软件

```powershell
cd C:\Users\xiaolizi0v0\Desktop\ponselBlog\xiaolizi0v0.github.io\tools\tv-remote\installer
.\box-install.ps1 -BoxIp 192.168.1.60
```

它会：

- 按 SDK 选包：6SE 是 SDK 29 → `TVRemoteIME 2.5.0`；
- 安装并尝试启用输入法；
- 不再强制安装 ScreenStream（省电快照不需要）。

然后在电视上：

1. 打开小盒精灵；
2. 按界面提示把 **小盒精灵设为默认输入法**；这一步不做，9978 不会监听；
3. 看到 `http://盒子IP:9978/` 后，用 adb 验证：`adb shell "ss -ltn | grep 9978"`；
4. 画面不用配置，`box-agent` 会直接 `screencap`。

### 5.2 盒内 Tailscale + HTTPS

```powershell
cd C:\Users\xiaolizi0v0\Desktop\ponselBlog\xiaolizi0v0.github.io\tools\tv-remote\box-agent
# 一般直接用已编译好的 bin\tv-box-agent-arm，不需要重新编译
.\install-box-agent.ps1 -BoxIp 192.168.1.60 -AuthKey tskey-auth-xxxx
```

如果要重新编译：

- 需要 Go 1.27+、Android NDK 27；
- `go.mod` 里已有 `replace tailscale.com => ./third_party/tailscale`；
- `third_party/tailscale` 是官方 `v1.106.4` 的本地副本，只改了 `ipn/localapi/cert.go` 和 `disabled_stubs.go`，让 Android 也能走 `/localapi/v0/cert`。不改这两处，`ListenTLS` 会一直返回 404、证书签不下来；
- 编译时必须写版本 stamp，否则 Android 的 `version` 包会 panic：

```powershell
.\build-box-agent.ps1 -Go "C:\path\to\go.exe"
```

`build-box-agent.ps1` 已把 `third_party`、版本 stamp 和 Android NDK 链接参数写进去。

`install-box-agent.ps1` 会：

- 按 `ro.product.cpu.abi` 选二进制；
- 推到 `/data/local/tmp/tv-remote/`；
- 把 Auth Key 写进 `box-agent.env`（不打印）；
- 启动进程，日志在 `/data/local/tmp/tv-remote/box-agent.log`。

看日志：

```powershell
adb shell tail -n 50 /data/local/tmp/tv-remote/box-agent.log
```

看到：

```
tailscale DNS name: aurora-6se.tailxxxx.ts.net.
open: https://aurora-6se.tailxxxx.ts.net/
```

就说明盒子已经在 tailnet 里，HTTPS 地址已就绪。

如果没有给 `-AuthKey`，日志会打印 `To authenticate, visit ...` 的登录链接，在浏览器打开授权即可。

### 5.3 家人设备

1. 手机/电脑安装 Tailscale，登录同一 tailnet；
2. 确认 Tailscale 的 **MagicDNS** 开启（Android/iOS 默认开；Windows 如果关了就 `tailscale set --accept-dns=true`）；
3. 打开 `https://aurora-6se.tail6646b7.ts.net/`；
4. 第一次打开如果提示“未配置”，在设置里确认：
   - 控制服务：`https://aurora-6se.tail6646b7.ts.net/api/tv`
   - 画面：`https://aurora-6se.tail6646b7.ts.net/api/screen/stream.jpeg`
5. 页面会自动识别 `/api/healthz`，通常不需要手填。

如果 Windows 上域名不解析，但 `tailscale ping aurora-6se` 能通，可以临时加 hosts：

```
100.79.92.58 aurora-6se.tail6646b7.ts.net
```

（路径：`C:\Windows\System32\drivers\etc\hosts`，需要管理员权限。）

### 5.4 GitHub Pages 入口（可选）

控制页源码仍在：

```
tools/tv-remote/index.html
```

可以继续 push 到 GitHub Pages。页面默认网关已经写成 `https://aurora-6se.tail6646b7.ts.net`，所以直接打开：

```
https://xiaolizi0v0.github.io/tools/tv-remote/
```

就会自动连盒子；也可以用查询参数覆盖：

```
https://xiaolizi0v0.github.io/tools/tv-remote/?gateway=https://aurora-6se.tail6646b7.ts.net
```

打开后会自动把控制/画面地址指向盒子；`tv-box-agent` 已给 `/api/*` 加了 CORS，允许 GitHub Pages 跨域调用。首次识别给 6 秒超时，慢网络也能过。

注意：

- GitHub Pages 只是入口/备份，真正干活的是盒子上的 `tv-box-agent`；
- 如果浏览器以前保存过旧配置，`adoptGatewayConfig()` 不会覆盖；先在设置里清空或换无痕窗口；
- 不要把 Tailscale Auth Key 写进 GitHub 仓库。

## 6. 电视和盒子的开关机

### 6.1 老长虹电视

老长虹通常没有 HDMI-CEC，Android 盒子无法可靠关电视。两条路：

- **红外网关**：ESP32 + 红外发射管，学习长虹遥控的电源键，放在电视前方；控制页/自动化调用它的 HTTP 接口。
- **智能插座**：电视插在智能插座上，远程断电/上电；老电视上电后可能不会自动开机，需要电视设置里找“上电自启”，没有就还是红外更稳。

### 6.2 盒子

- 建议 **常开**：6SE 空闲约 3–6W，一个月电费很低；休眠后 Tailscale/ScreenStream 可能断，远程叫不醒。
- 控制页的“电视开关”按钮发的是 Android `POWER` 键，能让盒子待机/唤醒；电视是否跟着动，取决于 HDMI-CEC，老长虹一般不会。
- 如果一定要断电：智能插座断电后盒子离线，不能远程开机；上电后 6SE 若能自动启动，再跑一次 `start-box-agent.sh`。这比常开更麻烦，不建议。

### 6.3 推荐顺序

1. 电视开（红外/插座）；
2. 盒子常开，HDMI 切到盒子；
3. 家人打开 HTTPS 控制页；
4. 看完只关电视，盒子留着；需要省电再定时关插座。

## 7. 腾讯会议视频通话

6SE 的硬限制：

- 腾讯会议 Rooms TV 版要求 **Android 8.0+、内存最低 3GB（推荐 8GB）**；
- 6SE 是 Android 10，但只有 **1GB 内存**，装上也跑不动，会卡死/闪退。

可行路线：

1. **迷你主机/旧笔记本 + USB 摄像头/麦克风**，HDMI 接电视（或经 HDMI 切换器）；腾讯会议跑在主机上，电视只当显示器。老人不用操作，家人远程协助入会。
2. **家人手机开腾讯会议**，老人用电视看盒子里的节目；需要 face-to-face 时，家人把手机画面投屏/拿给老人。这不是“电视视频通话”，但最省设备。
3. 不建议在 6SE 上硬装腾讯会议手机版：1GB 内存 + 遥控器操作，体验会很差。

如果后续要“电视上直接视频通话”，优先级是加一台 4GB+ 的迷你主机，而不是换盒子。

## 8. 尽可能低功耗

已经做的：

- Tailscale 用 `tsnet` userspace，不启用 Android VPNService，不接管所有 App 流量；
- 控制页默认 **省电快照 3 秒一张**，不打开“看画面”就不抓屏；
- 快照由 `box-agent` 调一次 `screencap`，返回 1280×720 JPEG，约 30–60KB；多人同时看有 700ms 合并缓存；
- 切到后台/10 分钟无操作自动断开，盒子停止抓屏；
- ScreenStream 只在需要高帧率时开，不看了就停止；
- 不需要常开电脑/树莓派；
- 6SE 空闲 3–6W，比 N100 主机（6–15W）+ 常开路由器方案低。

建议：

- 电视看完就关；盒子常开；
- 默认 3 秒快照，老人不盯着看时切 5 秒；
- ScreenStream 分辨率 720p、5fps、码率别拉满；
- 不在外网时关掉 Tailscale（家人手机侧），减少手机耗电；
- 如果一天只看一两小时，可以用智能插座给盒子定时断电，但远程控制会失效，按需取舍。

## 9. 安全

- 控制页只在 **tailnet 内**可访问，没有公网端口映射；不要开 Tailscale Funnel。
- Tailscale ACL 限制只有家人设备能访问 `aurora-6se:443`；离职/设备丢失就移除设备。
- Auth Key 有有效期；泄露后在 admin console 撤销并重装。
- `tv-box-agent` 的 CORS 是 `*`，方便 GitHub Pages 调用；因为服务只在 tailnet 内，风险可控。若只用盒子页面，可把 CORS 改成固定域名。
- 智能插座/红外网关用独立账号，别和主 Wi-Fi 密码共用；能改默认密码就改。

## 10. 文件清单

| 路径 | 作用 |
|---|---|
| `index.html` | 海信爱家风格控制页；可放 GitHub Pages，也由 box-agent 内置 |
| `box-agent/` | 盒内 Tailscale + HTTPS + 快照 + 反代（Go/tsnet） |
| `box-agent/third_party/tailscale/` | 官方 v1.106.4 本地副本；修补 Android 证书接口 |
| `box-agent/bin/tv-box-agent-arm64` | 6SE arm64 二进制 |
| `box-agent/bin/tv-box-agent-arm` | 6SE 32 位二进制（本机实机用的是这个） |
| `box-agent/bin/tv-box-agent-dev.exe` | Windows 本地测试 |
| `box-agent/install-box-agent.ps1` | 推送并启动盒内 agent |
| `box-agent/start-box-agent.sh` / `stop-box-agent.sh` | 盒子端启停 |
| `installer/box-install.ps1` | 装 TVRemoteIME 2.5.0 / 可选 ScreenStream |
| `apk/TVRemoteIME-2.5.0-Android5+.apk` | 6SE 控制 |
| `apk/ScreenStream-3.10.6-Android5+.apk` | 可选高帧率画面 |
| `gateway/tv_gateway.py` | 旧方案的电脑网关，保留作 fallback |
| `bridge/adb_screen_bridge.py` | 旧 3C 的 ADB 画面桥，6SE 不需要 |
| `README-3C-legacy.md` | 旧 3C 方案备份 |
| `dist/tv-remote-6se-box-agent.zip` | 6SE 一键包（构建后生成） |

## 11. 已验证 / 还没验证

已在 6SE 实机验证：

- ADB 型号 `Q601F` / `cupid-p2`，Android 10 / SDK 29 / `armeabi-v7a`；
- `TVRemoteIME 2.5.0` 安装成功；**设为默认输入法后** `9978` 端口正常监听；
- `tv-box-agent` arm 32 位二进制运行，Tailscale 节点 `aurora-6se` 在线（`100.79.92.58`）；
- HTTPS 证书已签发，`https://aurora-6se.tail6646b7.ts.net/api/healthz` 返回 200；
- `/api/tv/version` 返回 `2.5.0`，`/api/tv/key` 能控制盒子（已用主页键验证）；
- `/api/screen/stream.jpeg` 返回 1280×720 JPEG，页面显示“省电快照 · 3 秒/张”“画面在线”；
- GitHub Pages 同款页面用 `?gateway=https://aurora-6se.tail6646b7.ts.net` 自动识别成功，无 JS 错误。

还没验证 / 仍需硬件：

- 6SE 的 `eth0` 当前 `NO-CARRIER`，实际走 Wi-Fi；要用网线，先确认路由器 LAN 口/网线/端口灯；
- 盒子重启后 `box-agent` 不会自启（没有 root），需要重跑安装脚本；下一步可做开机自启 APK；
- 电视红外/智能插座还没落地；老长虹没有 HDMI-CEC；
- USB 摄像头/麦克风没在 6SE 上验证；腾讯会议仍不建议装在 6SE；
- ScreenStream 因 8080 被 `com.xiaopaitech.castreceiver` 占用，未跑通；省电快照已替代它。

## 12. 常见问题

**Q：日志里没有 `open: https://...`，只有登录链接？**
A：没给 Auth Key，或 Key 过期。打开日志里的链接授权，或重新生成 Key 后重跑安装脚本。

**Q：`ListenTLS: ... HTTPS is not enabled`？**
A：Tailscale 管理后台 → DNS → 启用 HTTPS Certificates；再重跑 `start-box-agent.sh`。

**Q：`Permission denied` / `no such file`？**
A：确认 ABI 选对（这台 6SE 是 **armeabi-v7a**，用 `tv-box-agent-arm`，不是 arm64），`chmod 755` 已由脚本执行。

**Q：HTTPS 打不开，日志里是 `TLS handshake error ... 404 page not found`？**
A：这是 Android 版 `tsnet` 的证书接口被 Tailscale 官方构建标签排除了。当前 `third_party/tailscale` 已修补 `ipn/localapi/cert.go` 和 `disabled_stubs.go`，重新编译的二进制才能签证书。直接换用本包里的 `bin/tv-box-agent-arm`，不要用旧包。

**Q：9978 没监听，页面显示“控制服务离线”？**
A：把小盒精灵设为默认输入法。它是输入法服务里起的 HTTP 服务，只“启用”不“设为默认”时端口不会开。用 `adb shell "ss -ltn | grep 9978"` 确认。

**Q：盒子重启后 HTTPS 打不开？**
A：没有 root，无法注册开机服务；盒子常开即可。断电重启后重跑 `install-box-agent.ps1` 或 `adb shell "cd /data/local/tmp/tv-remote && sh start-box-agent.sh"`。下一步可做开机自启 APK。

**Q：ScreenStream 页面打不开？**
A：6SE 不需要它；省电快照已内置。确实要流畅画面时，先停掉 `com.xiaopaitech.castreceiver` 释放 8080，或在 ScreenStream 里换端口，并让 `box-agent -screen` 指向同一端口。

**Q：GitHub Pages 打开提示离线？**
A：用 `?gateway=https://aurora-6se.tailxxxx.ts.net` 打开，或清掉旧 localStorage；CORS 已允许。

**Q：老人不会用？**
A：电视端不用操作；家人远程控制。控制页有老人模式/大字，默认快照省流量；把常用入口放首页即可。
