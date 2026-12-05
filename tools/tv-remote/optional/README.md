# 可选组件

主安装包不包含官方 Tailscale Android App，因为 6SE 的 HTTPS 方案用 `box-agent`（tsnet），不需要它。

如果你只想让盒子以普通 Tailscale 客户端加入 tailnet（没有 HTTPS 地址），可以单独下载：

- `Tailscale-Android-1.104.7.apk`
- 来源：https://pkgs.tailscale.com/stable/tailscale-android-universal-1.104.7.apk
- SHA256：5A620E118C36A203BDDE43DDD93EF4122CE2D8AB2F7AD59EC30B6BBF391E01D9
- 安装：`adb install -r Tailscale-Android-1.104.7.apk`
- 包名：`com.tailscale.ipn`，启动 Activity：`com.tailscale.ipn/com.tailscale.ipn.MainActivity`
- 要求 Android 8+；6SE 是 Android 10，能装。
- 它只能加入 tailnet / 子网路由，不提供 `tailscale serve`，所以不能自己生成 `https://…ts.net/`。

主方案见 `box-agent/README.md`。
