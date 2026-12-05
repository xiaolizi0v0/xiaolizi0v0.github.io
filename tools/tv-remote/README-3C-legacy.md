# 长虹老电视 + 腾讯极光盒子 3C：家属远程照护方案

这是一套**软件万能遥控器**，不是市面上卖的物理遥控器：极光盒子插网线，家人用手机或电脑浏览器打开一个网页，就能远程按键、打字、看盒子画面、开关电视。控制页在 `tools/tv-remote/index.html`，可以放到 GitHub Pages，也可以在家里直接打开。

界面参考海信爱家 App 的浅色卡片、设备网格和底部导航入口；只借鉴布局与配色，不使用它的 Logo、图标或品牌素材。

控制页现在按“爱家”风格分成三层：**首页入口 → 遥控器 → 画面**。首页有“我的家/客厅”、全屋/客厅/场景/遥控分区、电视主卡、六个快捷入口、设备卡和智慧场景；手机底部是“首页 / 设备 / 遥控 / 场景 / 我的”导航，中间圆形按钮直接跳到遥控器。原来的全部按键、打字、数字、应用、画面模式和省电逻辑都保留在下方，不影响原有功能。

先把最重要的结论说清楚：

- **3C 的公开参数是 Android 4.4、1GB 内存、8GB 存储、Amlogic S905 四核**。Android 4.4 没有系统录屏 API，所以 **ScreenStream 装不上**；控制用 `TVRemoteIME 1.4.1`，画面要在常开的电脑/树莓派上跑 **ADB 画面桥**。
- 如果盒子实际是 Android 5.0+，就简单了：`TVRemoteIME 2.5.0` + `ScreenStream 3.10.6`，画面直接在盒子上跑。
- **3C 跑不了腾讯会议**：腾讯会议 Rooms TV 版要求 Android 8.0+、内存至少 3GB，3C 的 1GB 内存不够。视频通话必须另加一台设备（迷你主机/旧笔记本），盒子继续只管看电视。
- **电视开关机**：老长虹一般不支持 HDMI-CEC，盒子关不了电视。要远程开关电视，需要红外网关（ESP32 + 红外发射）或智能插座；盒子本身建议常开，休眠后会失联，无法远程唤醒。

---

## 0. 先选路线：你家现在有什么

| 需求 | 只有长虹 + 3C | 加一台常开电脑/树莓派 | 加一台迷你主机 |
|---|---|---|---|
| 浏览器遥控按键、打字 | ✅ 装 TVRemoteIME | ✅ | ✅ |
| 看盒子画面（3C 是 Android 4.4） | ❌ 4.4 没有录屏 API | ✅ ADB 画面桥 | ✅ |
| 看盒子画面（盒子是 Android 5+） | ✅ ScreenStream | ✅ | ✅ |
| 电视红外开关 | 需要红外网关 | 需要红外网关 | 需要红外网关 |
| 腾讯会议视频通话 | ❌ | ❌ | ✅ |
| 7×24 低功耗 | 最低（盒子 1–2W） | 加 3–12W | 加 6–15W |

**推荐组合（按当前设备）**：

1. 盒子装 `TVRemoteIME 1.4.1`，负责按键和打字。
2. 家里找一台常开的低功耗电脑（树莓派 3/4、N100 迷你主机、旧笔记本都行），跑 ADB 画面桥，负责“看画面”。
3. 控制页放在 GitHub Pages，家里再留一份本地 HTML；外网用 Cloudflare Tunnel 或 Tailscale。
4. 电视开关先用红外网关；不想焊板子就先用智能插座 + 原遥控器。
5. 视频通话以后再加迷你主机，不跟盒子抢 HDMI。

---

## 1. 网络拓扑

```
                    ┌────────────────────────┐
                    │  家用路由器 / 光猫      │
                    │  DHCP 保留：盒子、PC    │
                    └───────┬────────┬───────┘
                            │网线    │网线/WiFi
                  ┌─────────▼──┐  ┌──▼─────────────┐
                  │ 极光盒子3C │  │ 常开电脑/树莓派 │
                  │ 9978 控制  │  │ 8088 ADB 画面桥 │
                  │ 5555 ADB   │  │ 8000 本地网页   │
                  └─────┬──────┘  └──┬─────────────┘
                        │HDMI         │
                  ┌─────▼────────────▼─────┐
                  │ 长虹老电视（HDMI/AV）   │
                  │ 红外网关放电视前方      │
                  └────────────────────────┘

家人手机/电脑 ──WiFi/4G──> GitHub Pages 控制页
                              │ HTTPS 隧道
                              └──> 家里 9978 / 8088
```

**一定要做**：在路由器里给盒子和常开电脑做 **DHCP 地址保留**（按 MAC 绑定），否则盒子重启后 IP 变了，网页里的地址就要重填。盒子也可以设静态 IP，二选一。

盒子插网线时，ScreenStream 有一个坑：它默认“仅 WiFi”，必须在设置里关掉，否则服务不启动。ADB 桥不受这个影响。

---

## 2. 第一步：确认 3C 的 Android 版本

盒子遥控器操作：

```
设置 → 关于 → Android 版本
```

- 显示 **4.4 / 4.4.2 / 4.4.4**：走 A 路线。
- 显示 **5.0 / 5.1 / 6.0 及以上**：走 B 路线。
- 看不到“关于”：在“设置 → 系统 → 关于”里找；不同固件菜单名略有差异。

公开参数页写的是 Android 4.4，但个别批次可能不同，**以盒子实际显示为准**。这一步决定后面装哪个 APK，不要跳过。

---

## 3. 盒子端：装控制软件（两条路线都要）

### 3.1 安装包

目录：`tools/tv-remote/apk/`

| 文件 | 适用 | 大小 | 作用 |
|---|---|---|---|
| `TVRemoteIME-1.4.1-Android4.4.apk` | Android 4.4（minSdk 14） | 11.8 MB | 按键、打字、启动应用 |
| `TVRemoteIME-2.5.0-Android5+.apk` | Android 5.0+（minSdk 21） | 3.8 MB | 同上，新版 |
| `ScreenStream-3.10.6-Android5+.apk` | Android 5.0+（minSdk 21） | 3.9 MB | 盒子画面推流 |

校验值在 `apk/SHA256.txt`。**1.4.1 和 2.5.0 包名相同但签名不同，不能覆盖安装；换版本先卸载旧的。**

### 3.2 用 U 盘安装

1. 把对应 APK 拷到 U 盘（FAT32 最稳）。
2. U 盘插盒子，用盒子里的“文件管理器/媒体中心”打开 APK。
3. 提示“未知来源/禁止安装”时，去 `设置 → 安全 → 未知来源` 允许当前文件管理器安装。
4. 装完先不要打开，回到桌面。

如果盒子桌面已经被你改过，找不到文件管理器：在应用列表里找“文件管理”“媒体中心”“ES 文件浏览器”；都没有的话，装一个当贝市场/小白文件管理器（需要网络），再从 U 盘安装。

### 3.3 把小盒精灵设为默认输入法

打开 `TVRemoteIME`：

1. 按屏幕提示点“启用输入法”。
2. 在系统输入法列表里勾选 `TVRemoteIME`。
3. 点“设为默认输入法”。
4. 记下主界面显示的地址，例如 `http://192.168.1.60:9978`。端口默认 **9978**，如果被占用会递增到 9979/9980，以屏幕显示为准。

设好后，物理遥控器仍然能用；小盒精灵只是让网页可以“打字”和发按键。

### 3.4 打开 ADB（4.4 看画面必需）

Android 4.4 的开发者选项：

```
设置 → 关于 → 连续点“版本号”7 次
设置 → 开发者选项 → USB 调试（打开）
```

然后在一台电脑上装 Android platform-tools，试：

```bat
adb connect 192.168.1.60:5555
adb devices
```

- 看到 `192.168.1.60:5555    device`：成功。
- 看到 `unauthorized`：去盒子屏幕上点“允许 USB 调试”。
- 看到 `cannot connect` / `refused`：盒子的网络 ADB 没开。需要 **USB 线连一次**：

```bat
adb devices
adb tcpip 5555
adb connect 192.168.1.60:5555
```

3C 的 USB 口是 Host 口，有些批次不支持 USB ADB；如果 `adb devices` 一直空，先换一根“USB 数据线”而不是充电线，再试。还是不行的话，4.4 的远程画面基本只剩 HDMI 采集卡或 root 两条路，成本会明显上升。

> 安全提醒：Android 4.4 的 ADB 没有现代配对码，局域网里能连 5555 的人就能控制盒子。不要把 5555 映射到公网；最好把盒子放在单独 VLAN/访客网络，只允许常开电脑访问。

**小盒精灵装不上/设不了默认输入法怎么办？** ADB 桥的 `/key`、`/keydown`、`/keyup`、`/text`、`/run` 和小盒精灵同一套协议，可以把控制地址直接填桥的 `http://电脑IP:8088`，按键走 ADB。中文需要盒子装 `ADBKeyboard`，否则只能发英文/数字；所以优先修小盒精灵，桥只当备选。

---

## 4. 盒子端：看画面（按版本二选一）

### 4.1 Android 5.0+：ScreenStream

1. 安装 `ScreenStream-3.10.6-Android5+.apk`。
2. 打开，允许“录屏/屏幕捕获”。
3. 进设置：
   - **关闭“仅 WiFi”**（盒子插网线时必须关）。
   - 分辨率 `50%`，帧率 `5`，JPEG 质量 `40–60`。
   - 端口保持 `8080`。
4. 回到主界面点“开始”。
5. 在电脑浏览器打开 `http://盒子IP:8080/`，能看到它自己的控制页就说明通了。

低功耗建议：只在需要看的时候点开始；平时停掉。5fps、50% 分辨率、质量 50 对 3C 这种 1GB 盒子已经够用，别开 30fps。

### 4.2 Android 4.4：ADB 画面桥（本仓库自带）

原理：常开电脑用 `adb exec-out screencap -p` 抓盒子画面，缩到 960 宽、压成 JPEG，通过 HTTP 给网页。盒子只负责“被截屏”，不装录屏 App，CPU/内存压力小。

#### 电脑要求

- Windows 10/11、Linux、树莓派都可以。
- Python 3.8+。
- Android platform-tools（`adb` 在 PATH 里，或写完整路径）。
- Pillow（强烈建议）：

```bat
python -m pip install pillow
```

没有 Pillow 也能跑，但只能发 PNG 快照，流畅模式会返回 503。

#### 启动

Windows：编辑 `bridge/start-bridge.bat` 顶部的两行：

```bat
set "BOX_IP=192.168.1.60"
set "ADB=adb"
```

双击运行。脚本会先 `adb connect`，再启动 HTTP 服务，默认端口 **8088**。

Linux/树莓派：

```bash
sudo apt install android-tools-adb python3-pil
chmod +x bridge/start-bridge.sh
BOX_IP=192.168.1.60 ./bridge/start-bridge.sh
```

也可以直接跑：

```bash
python3 bridge/adb_screen_bridge.py \
  --serial 192.168.1.60:5555 \
  --port 8088 \
  --fps 1 \
  --width 960 \
  --quality 55 \
  --idle-timeout 60
```

#### 验证

在电脑浏览器打开：

```
http://127.0.0.1:8088/health
http://127.0.0.1:8088/stream.jpeg
http://127.0.0.1:8088/
```

- `/health` 里 `"ok": true` 表示有画面；`last_error` 会写 adb 报错。
- `/` 是自带的状态页，可以直接看画面。
- `http://电脑IP:8088/health` 给家里其他设备测试；Windows 防火墙要允许 Python 的“专用网络”。

#### 参数怎么调

| 参数 | 默认 | 说明 |
|---|---|---|
| `--fps` | 1 | 老盒子建议 0.5–1；调高会明显吃 CPU |
| `--width` | 960 | 再低可以 720/640；老人看字建议不低于 720 |
| `--quality` | 55 | 40–60 足够；越低越省流量 |
| `--idle-timeout` | 60 | 无人观看 60 秒后停止抓帧；0 表示一直抓 |
| `--no-control` | 关 | 只给画面，不转发按键 |

多个人同时看时，桥只抓一次、大家共用一帧，不会因为人多而多抓；这点比 ScreenStream 更适合多人。

#### 开机自启

Windows：任务计划程序 → 创建任务 → “登录时/启动时” → 启动程序选 `start-bridge.bat`，起始目录选 `bridge`。电脑电源计划设成“从不睡眠”，否则画面会断。

树莓派：参考 `bridge/tv-bridge.service.example`：

```bash
sudo cp bridge/tv-bridge.service.example /etc/systemd/system/tv-bridge.service
sudo nano /etc/systemd/system/tv-bridge.service   # 改 User/路径/IP
sudo systemctl daemon-reload
sudo systemctl enable --now tv-bridge
sudo systemctl status tv-bridge
```

#### 已知限制

- `screencap` 是“截一帧”，不是视频；1fps 左右，适合看菜单/确认老人按到哪，不适合看电影。
- 部分 DRM 应用（Netflix、Disney+ 等）会返回黑屏，这是安全 surface 限制；极光TV、直播、设置一般能抓。
- 部分 Amlogic 盒子把视频放在硬件叠加层，`screencap` 只能抓到 UI、直播画面是黑的；这不是脚本 bug，遇到只能上 HDMI 采集卡。
- ADB 断线后桥会每 2 秒重连；网络恢复后一般能自己好。
- 抓帧时盒子会多一点点 CPU/内存开销，但比在盒子上跑录屏编码轻。

---

## 5. 控制页：`index.html`

### 5.1 家里用：本地打开最稳

有三种打开方式，按推荐顺序：

1. **本地 HTTP 服务（最推荐，家里多人都能用）**

   双击 `serve.bat`（Linux 用 `./serve.sh`），或在仓库根目录运行：

   ```bat
   python -m http.server 8000
   ```

   家人打开 `http://电脑IP:8000/tools/tv-remote/`。页面是 HTTP，访问盒子的 HTTP 接口不会被混合内容拦截。

2. **直接双击 `index.html`**

   地址栏是 `file://`，Chrome 实测可以 `no-cors` POST 到 `http://盒子IP:9978`，也能加载 `http://电脑IP:8088/stream.jpeg`。适合只在一台电脑上用。

3. **GitHub Pages**

   推到 `https://xiaolizi0v0.github.io/tools/tv-remote/`。页面是 HTTPS，浏览器会拦截 `http://192.168.x.x`，需要 HTTPS 隧道（见 5.3）。页面顶部会显示黄色警告条，这是正常的。

### 5.2 第一次配置

打开页面会弹出“连接设置”：

| 字段 | 填什么 | 例子 |
|---|---|---|
| 控制服务（小盒精灵） | 盒子 IP + 9978 | `http://192.168.1.60:9978` |
| 画面服务 | 5.0+ 填盒子 8080；4.4 填电脑 8088 | `http://192.168.1.50:8088` |
| 红外网关 | 有就填，没有留空 | `http://192.168.1.61` |
| 音量键控制 | 电视（红外）或盒子 | 老电视选“电视” |
| 画面模式 | 省电快照 / 流畅视频 | 默认省电快照 |
| 快照间隔 | 1–3 秒 | 1.5 秒 |
| 无操作自动断开 | 5/10/20 分钟 | 10 分钟 |
| 自动连接画面 | 勾选 | 老人打开就能看 |
| 切到后台暂停 | 勾选 | 省电 |
| 快捷应用 1/2 | 名称 + 包名 | 极光TV `com.ktcp.video`，设置 `com.android.settings` |

点“保存”，页面会自动测试控制服务和画面。状态栏应显示：

- `控制服务在线`
- `省电快照 · 1.5 秒/张`

配置存在浏览器 `localStorage`（key：`tvRemote.config.v1`），换浏览器/换人要重填；不会上传到任何服务器。

### 5.3 GitHub Pages + 外网访问

**只在家里用**：不需要 GitHub Pages，本地 HTTP 最稳。

**外网用**：GitHub Pages 是 HTTPS，不能直接访问家里的 HTTP。两条路：

- **Cloudflare Tunnel**：在常开电脑上跑 `cloudflared`，把 `http://盒子:9978` 和 `http://电脑:8088` 分别映射成两个 HTTPS 域名；最好加 Cloudflare Access（邮箱验证），否则拿到链接的人都能控制。
- **Tailscale**：电脑、家人手机装 Tailscale；用 `tailscale serve` 把 9978/8088 变成 HTTPS，或者家里直接打开本地 HTML 走 Tailscale IP。Tailscale 的 ACL 可以限定只允许家人设备。

不要把 9978、8088、5555 直接端口映射到公网。小盒精灵和 ADB 桥都没有登录密码。

部署到 GitHub Pages（只提交这个目录，别把仓库里其他未完成的改动一起提交）：

```bash
cd xiaolizi0v0.github.io
git add tools/tv-remote
git commit -m "add tv-remote control page and box bridge"
git push
```

然后在仓库 Settings → Pages 确认 Source 是 `main` / root。地址应为：

```
https://xiaolizi0v0.github.io/tools/tv-remote/
```

如果 404，先等 1–2 分钟 Pages 构建，再检查文件名大小写（`index.html` 必须是小写）。

### 5.4 多人同时控制

页面是纯静态的，没有后端、没有“抢占控制权”：

- 每个家人打开同一个地址即可，各自发的按键独立到达盒子。
- 画面请求由桥缓存/盒子推流，多人看不会重复抓帧（ADB 桥）。
- 同时按会“打架”，这是正常的；建议一个人操作、其他人看。
- 没有操作日志；需要审计就自己在路由器/隧道侧开日志。

### 5.5 按键和文字

页面按钮对应 Android `KEYCODE_*`：

| 页面 | 发送 |
|---|---|
| 方向 | `KEYCODE_DPAD_UP/DOWN/LEFT/RIGHT` |
| OK | `KEYCODE_DPAD_CENTER` |
| 返回 | `KEYCODE_BACK` |
| 主页 | `KEYCODE_HOME` |
| 菜单 | `KEYCODE_MENU` |
| 音量 | `KEYCODE_VOLUME_UP/DOWN/MUTE` |
| 播放 | `KEYCODE_MEDIA_REWIND/PLAY_PAUSE/FAST_FORWARD` |
| 数字 | `KEYCODE_0..9` |
| 频道 | `KEYCODE_CHANNEL_UP/DOWN` |
| 电源（盒子） | `KEYCODE_POWER` |

长按方向键会发 `/keydown`，松开发 `/keyup`；小盒精灵和 ADB 桥都支持。文字发送走 `/text`，中文需要小盒精灵设为默认输入法；ADB 桥想发中文，盒子上要装 `ADBKeyboard`，否则只能发英文/数字。

### 5.6 给老人看的界面

- 盒子桌面只留 **直播 / 极光TV / 设置** 三个大图标；把购物、游戏、推荐位收起来。
- 控制页由家人用，老人不用学；老人只需要会按物理遥控器的“开/关、音量、信号源”。
- 在物理遥控器上贴纸：`电源`、`音量+`、`音量-`、`信号源`，和电视开关步骤对应。
- 家人手机浏览器把控制页加到桌面，名字写“看电视”；打开自动连接。
- 默认“省电快照”，不要给老人开“流畅视频”；需要手把手教时再切。
- 电视关机用红外/智能插座；盒子保持常开，老人不用管盒子。

### 5.7 首页快捷入口和场景

首页不是装饰，所有入口都直接调用原有功能：

- **遥控器 / 进入遥控**：滚到下方遥控区，和原来完全一样。
- **看画面**：已配画面地址就直接连；没配就打开设置。
- **电视开关 / 信号源**：走红外网关；没配红外会提示并打开帮助。
- **打字 / 更多**：打开原来的文字输入、数字键、应用列表和盒子电源。
- **老人模式**：切到省电快照 2 秒/张、后台暂停，并滚到遥控器。
- **观影模式**：给盒子发 `com.ktcp.video` 启动极光TV，同时连画面。
- **省电模式**：断开画面，停止推流。
- **视频通话**：打开帮助里的腾讯会议说明（3C 本身跑不了，需要外接主机）。

底部导航在手机上固定显示，桌面端隐藏；手机上中间圆形“遥控”按钮是主入口。所有卡片都支持键盘聚焦，老人用大按钮时不容易点错。

### 5.8 Tailscale HTTPS 安装包（盒子 + 网关）

`installer/` 下是新的安装包，解决“GitHub Pages 是 HTTPS、盒子接口是 HTTP”的混合内容问题，同时给盒子一个固定的远程入口：

```text
https://<机器名>.<tailnet>.ts.net/
```

它包含三部分：

1. **盒子端**：`box-install.ps1` / `.bat` / `.sh`，通过 ADB 给 3C 装 TVRemoteIME 1.4.1，自动识别 SDK，设默认输入法。
2. **网关端**：`gateway/tv_gateway.py`，把控制页、`/api/tv/*`（9978）和 `/api/screen/*`（8088）收拢到同一个端口 8090。
3. **Tailscale**：`tailscale/setup-tailscale-serve.ps1` / `.sh`，执行 `tailscale serve --bg --https=443 8090`，输出 HTTPS 地址。

关键限制：**3C 是 Android 4.4，不能装 Tailscale（官方要求 Android 8+）**。Tailscale 跑在常开电脑/树莓派上，盒子只跑 TVRemoteIME；gateway 把盒子接口代理出去，所以最终仍然是一个盒子可用的 HTTPS 地址。

控制页已加自动识别：如果页面本身就是 `https://....ts.net/` 打开的，会请求 `/api/healthz`，自动把控制服务填成 `https://.../api/tv`、画面填成 `https://.../api/screen/stream.jpeg`，不用手填。GitHub Pages 上打开时，首次仍可在设置里填这两个地址。

打包好的压缩包：`dist/tv-remote-tailscale-installer.zip`（约 16.7 MB，含 APK、网关、桥和 Tailscale 脚本）。

详细步骤见 `installer/README.md`。

---

## 6. 电视和盒子的开关机

### 6.1 老长虹电视

老电视通常没有 HDMI-CEC，盒子不能直接关电视。三种办法：

1. **红外网关（推荐，能真的“按遥控器”）**
   - ESP32 + 红外发射管 + 红外接收管（学习原遥控码），放在电视前方。
   - 固件暴露 HTTP：`GET /tv?key=power|source|vol_up|vol_down|mute`，返回 200。
   - 控制页“电视开关/信号源/音量”会请求这个地址。
   - 红外码要现场学习：不同长虹型号的电源码可能不同，不能保证通用库直接可用。

2. **智能插座（最省事，但不一定能亮屏）**
   - 电视插智能插座，远程断电/通电。
   - 部分老电视通电后自动亮屏；部分要再按一次电源。先测试：断电 10 秒再通电，看是否自动开机。
   - 插座功率要大于电视额定功率（老电视 100–200W 常见，留余量）。

3. **HDMI-CEC（基本不用考虑）**
   - 3C 可能支持 CEC，但老长虹多半不支持；就算支持，也不稳定。不要把它当主方案。

### 6.2 盒子

- **建议常开**：3C 待机约 1–2W，比反复冷启动省心；休眠后 9978 服务停止，网页无法远程唤醒。
- 控制页“盒子休眠/唤醒”按钮实际只能发 `KEYCODE_POWER` 让盒子休眠；休眠后网页会失联，不能远程唤醒。按钮带 confirm 警告。
- 如果一定要远程断电：用智能插座给盒子断电，再通电。3C 通电后是否自动开机要实测；即使自动开机，ADB/TVRemoteIME 也要等 30–60 秒才起来，体验差。
- 不要用电视的 USB 口给盒子供电（供电不足/随电视断电）；用原装电源适配器。

### 6.3 推荐开关顺序

```
开：红外/插座开电视 → 盒子常开（不用动）→ 电视信号源切到 HDMI
关：只关电视（红外/插座）→ 盒子继续待机
```

这样盒子服务一直在，家人随时能连；电视不看就关，省电最多。

---

## 7. 腾讯会议视频通话

### 7.1 为什么 3C 不行

- 3C：Android 4.4、1GB 内存、8GB 存储。
- 腾讯会议 Rooms TV 版官方要求：Android 8.0+、内存最低 3GB（推荐 8GB）。
- 腾讯会议普通 Android 版也不适合 4.4/1GB：装得上也可能闪退、没有摄像头/麦克风权限链。

所以**不要指望在 3C 上装腾讯会议**；这不是配置问题，是硬件/系统版本不够。

### 7.2 可行路线：加一台迷你主机

```
电视 HDMI 2 ← 迷你主机（N100/8GB/Windows）
电视 HDMI 1 ← 极光盒子 3C
电视遥控器/HDMI 切换器：老人选信号源
USB 摄像头 + 麦克风（或带麦克风的摄像头）接迷你主机
```

- 迷你主机装 Windows 版腾讯会议，登录一个固定账号。
- 家人用手机/电脑发起会议，固定会议号；迷你主机开机自启腾讯会议，加入固定会议。
- 老人只需要按“接听/加入”一个大按钮；如果腾讯会议支持“自动接听”，在设置里打开。
- 音频：优先用带回声消除的 USB 全向麦/会议 speakerphone；不要用电视自带喇叭 + 摄像头麦克风，容易啸叫。
- 画面：摄像头放在电视上方，正对沙发；电视当显示器，老人看大屏。
- 网络：迷你主机插网线；腾讯会议 720p 约 1–2 Mbps，上传要留余量。

### 7.3 如果不想加主机

- 用一台旧笔记本（Windows）临时接电视 HDMI，成本最低；用完收起来。
- 用一台 4GB+ 内存的 Android TV 盒子（Android 8.0+）装腾讯会议 TV 版；但 3C 不行，需要另买。
- 不要用“盒子装手机版腾讯会议 + USB 摄像头”硬凑：4.4/1GB 大概率闪退，且没有 Play 服务/权限适配。

### 7.4 老人使用和隐私

- 固定时间通话（比如每晚 7 点），减少老人操作。
- 电视旁边贴一张纸：`视频：按绿色按钮`；只教一个动作。
- 摄像头不用时盖住或拔掉；告诉老人摄像头/麦克风什么时候开。
- 会议加等候室/密码，别把会议号发到公开群。
- 不要录屏；如需录，先征得老人同意。

---

## 8. 尽可能低功耗

### 8.1 默认设置（已经写进页面）

- 画面模式：**省电快照**，1.5 秒一张，不是 30fps 视频。
- 切到后台自动暂停；关页面/切走停止请求。
- 无操作 10 分钟自动断开画面。
- ADB 桥无人观看 60 秒停止抓帧。
- 多人看共用一帧，不重复抓。

### 8.2 各设备大概功耗

| 设备 | 状态 | 大概功率 | 说明 |
|---|---|---|---|
| 3C 盒子 | 待机/轻载 | 1–2W | 保持常开，服务在线 |
| 3C 盒子 | 播放/抓屏 | 3–5W | 短时，可接受 |
| 老长虹电视 | 待机 | 2–3W | 遥控关机，不要拔插头 |
| 老长虹电视 | 观看 | 60–120W | 主要耗电，按需开 |
| 树莓派 3/4 | 常开 | 3–5W | 跑 ADB 桥够用 |
| N100 迷你主机 | 常开 | 6–12W | 跑桥 + 腾讯会议 |
| 旧笔记本 | 常开 | 15–30W | 不推荐 7×24，临时用 |

按 2W 常开算，一年约 17.5 度电；10W 常开约 87.6 度。真正费电的是电视屏幕，不是盒子。

### 8.3 省电清单

- 电视：亮度调低、开睡眠定时；不看就红外/插座关掉。
- 盒子：不要反复断电；保持待机。
- 画面：默认快照；需要教操作才切流畅，教完切回。
- ScreenStream：5fps、50%、质量 40–60；不看就停。
- ADB 桥：`--fps 1 --width 960 --quality 55 --idle-timeout 60`；不要用 30fps。
- 迷你主机：不用会议时睡眠/关机；用智能插座定时；但睡眠后无法远程唤醒，需权衡。
- 路由器：给盒子和 PC 保留 IP，减少重连；不用时关访客网络。

---

## 9. 安全

- 小盒精灵 9978、ADB 桥 8088、ADB 5555 **都没有登录密码**。只在局域网用；外网必须套 Cloudflare Access/Tailscale，不要端口映射。
- 不要把控制页链接发到公开群；GitHub Pages 本身是公开的，但里面不要写内网 IP/密码。
- 盒子开了 ADB 后，同局域网设备可完全控制盒子；最好把智能家居/客人设备分到访客网络，只让常开电脑访问盒子。
- 摄像头/麦克风涉及隐私；不用时物理遮挡；会议加等候室。
- 老 Android 4.4 没有安全更新；不要把盒子当银行/支付设备，只用来视频/看电视。

---

## 10. 故障排查

| 现象 | 先查什么 | 处理 |
|---|---|---|
| 控制服务离线 | 盒子是否开机、IP 是否变 | 盒子小盒精灵主界面看地址；路由器 DHCP 保留；`ping 盒子IP` |
| 按键没反应 | 小盒精灵是否默认输入法 | 设置 → 语言和输入法 → 当前输入法选 TVRemoteIME；重启盒子 |
| 文字发不出中文 | 输入法/ADBKeyboard | 小盒精灵设为默认输入法；ADB 桥方案装 ADBKeyboard |
| 画面 503 | 桥的 `/health` | 看 `last_error`；`adb devices` 是否有 device；`adb connect` 重连 |
| 画面黑屏 | 应用 DRM | 换极光TV/设置测试；DRM 应用需 HDMI 采集卡 |
| 画面很卡 | 分辨率/帧率 | 桥降到 640/0.5fps；ScreenStream 50%/5fps |
| GitHub Pages 连不上 | 混合内容 | 用本地 HTTP、`file://`、或 HTTPS 隧道；看页面黄色警告 |
| `adb connect` 拒绝 | 网络 ADB 未开 | USB 连一次 `adb tcpip 5555`；换数据线；查开发者选项 |
| `adb devices` unauthorized | 盒子没确认 | 盒子屏幕点“允许 USB 调试” |
| `screencap` 不是 PNG | adb 版本旧/CRLF | 更新 platform-tools；用 `adb exec-out` 而不是 `adb shell` |
| 端口 9978 不通 | 端口被占用 | 小盒精灵屏幕看实际端口；改 HTML 设置 |
| 8088 只有本机能访问 | Windows 防火墙 | 允许 Python 专用网络；或 `netsh advfirewall` 放行 8088 |
| 盒子休眠后失联 | 正常 | 不要远程休眠；保持常开；用电视红外关机 |

---

## 11. 文件清单

```
tools/tv-remote/
├── index.html                         # 控制页（纯静态）
├── serve.bat / serve.sh               # 一键本地 HTTP 服务（8000）
├── README.md                          # 本文
├── apk/
│   ├── TVRemoteIME-1.4.1-Android4.4.apk
│   ├── TVRemoteIME-2.5.0-Android5+.apk
│   ├── ScreenStream-3.10.6-Android5+.apk
│   └── SHA256.txt
└── bridge/
    ├── adb_screen_bridge.py           # ADB 画面/按键桥
    ├── start-bridge.bat               # Windows 启动
    ├── start-bridge.sh                # Linux/树莓派启动
    ├── requirements.txt               # pillow
    └── tv-bridge.service.example      # systemd 示例
```

校验：

```bat
certutil -hashfile apk\TVRemoteIME-1.4.1-Android4.4.apk SHA256
certutil -hashfile apk\TVRemoteIME-2.5.0-Android5+.apk SHA256
certutil -hashfile apk\ScreenStream-3.10.6-Android5+.apk SHA256
```

应与 `apk/SHA256.txt` 一致。

---

## 12. 验收和还没确认的事

### 12.1 建议的验收顺序

1. 盒子“关于”确认 Android 版本。
2. 装对应小盒精灵，设默认输入法；电脑浏览器打开 `http://盒子IP:9978/version` 有返回。
3. 4.4：电脑 `adb connect` 成功，桥 `/health` 的 `ok=true`；5+：`http://盒子:8080/` 能打开。
4. 本地打开 `index.html`，填控制/画面，状态变“在线”，画面出图。
5. 按 OK/返回/主页，电视上有反应；发一条中文，搜索框有字。
6. 两个浏览器同时打开，各自按键都生效；画面不崩。
7. 电视红外/插座开关一次；盒子保持在线。
8. 断网 1 分钟再恢复，桥能自动重连；页面刷新后能继续看。
9. 连续跑 24 小时，看桥内存/CPU、盒子是否被系统杀进程。
10. 老人实际按一次：只教“开电视/音量/信号源”，确认能看懂。

### 12.2 还没确认/需要实测

- **3C 实际 Android 版本**：公开参数是 4.4，但以盒子为准。
- **3C 网络 ADB 是否默认可用**：不一定；可能需 USB 一次 `adb tcpip 5555`。
- **TVRemoteIME 1.4.1 在 3C 定制 ROM 上能否设为默认输入法**：源码/API 已确认，实际 ROM 可能改过输入法设置页。
- **`screencap` 对极光TV/直播是否黑屏**：DRM 应用可能黑；先测。
- **红外码**：长虹型号多，必须现场学习；没有通用保证。
- **GitHub Pages 是否已部署**：仓库还没 commit/push；部署后访问 `https://xiaolizi0v0.github.io/tools/tv-remote/` 确认。
- **腾讯会议**：3C 确定不行；加迷你主机后才算完成视频层。

### 12.3 下一步

1. 先按第 2 节确认版本，把结果记下来。
2. 按第 3 节装小盒精灵，先把“按键”跑通；这一步不需要买任何东西。
3. 4.4 的话，找一台常开电脑/树莓派跑桥；5+ 直接装 ScreenStream。
4. 本地打开控制页，完成第 12.1 的 1–7 项。
5. 再决定要不要红外网关、迷你主机；不要一次把所有东西堆给老人。

---

## 附录 A：接口约定

### A.1 TVRemoteIME（盒子，端口 9978）

```
POST /key       code=KEYCODE_DPAD_CENTER
POST /keydown   code=KEYCODE_DPAD_UP
POST /keyup     code=KEYCODE_DPAD_UP
POST /text      text=新闻联播
POST /run       packageName=com.ktcp.video
GET  /version
```

`code` 支持 `KEYCODE_*` 名称或数字。无 CORS 头，所以控制页用 `fetch(..., {mode:'no-cors'})`。

### A.2 ADB 画面桥（电脑，端口 8088）

```
GET  /health
GET  /stream.jpeg
GET  /stream.mjpeg
GET  /version
POST /key       code=KEYCODE_DPAD_CENTER
POST /keydown   code=KEYCODE_DPAD_UP
POST /keyup     code=KEYCODE_DPAD_UP
POST /text      text=新闻联播
POST /run       packageName=com.ktcp.video
```

返回 CORS `*`；`/stream.mjpeg` 是 `multipart/x-mixed-replace`；没有 Pillow 时返回 503。

### A.3 红外网关（可选，端口自定）

```
GET /tv?key=power
GET /tv?key=source
GET /tv?key=vol_up
GET /tv?key=vol_down
GET /tv?key=mute
```

返回 200 即可；控制页不解析响应。需要 CORS `*`，否则 GitHub Pages 的 `no-cors` 也能发，但本地调试建议加。

---

## 附录 B：来源

- 3C 参数（Android 4.4、1G/8G）：<https://g.pconline.com.cn/product/hd_player/tencent/1359868_detail.html>、<https://detail.zol.com.cn/hd-player/index1395074.shtml>
- 腾讯官方 3C 介绍（网线/WiFi/开放安装）：<https://tv.qq.com/tvinfodetail/135.html>
- 腾讯会议 Rooms 要求：<https://meeting.tencent.com/support/topic/1932/index.html>
- TVRemoteIME 1.4.1：<https://github.com/newPersonKing/TVRemoteIME>
- TVRemoteIME 2.5.0：<https://github.com/abai569/TVRemoteIME>
- ScreenStream 3.10.6：<https://github.com/dkrivoruchko/ScreenStream>

> 版本/接口以实际安装和盒子固件为准；这份文档把“已知”和“待实测”分开写了，遇到不一致先按第 10 节排查。
