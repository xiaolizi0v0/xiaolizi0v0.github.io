# CS336 Lecture 2：PyTorch 核心语义与大模型资源核算（显存、算力与 Roofline）

> **课程来源**：Stanford CS336 · `lecture_02.py`（Resource Accounting & PyTorch Mechanics）  
> **核心主线**：给定固定的算力（Compute）与显存（Memory），如何把大模型训练到最优？前提是能用“草稿纸数学（Napkin Math）”快速算清每一步到底花了多少**显存**、多少 **FLOPs**，以及瓶颈究竟卡在**算力**还是**带宽**。  
> **本讲三大收获**：① PyTorch / Einops 工程机制；② 随时做资源核算的思维习惯；③ 大模型训练与推理的底层直觉（无玄学）。

---

## 一、开篇热身：两道必会的“草稿纸估算题”

大模型系统工程师的必备技能，是在写一行训练代码前先在草稿纸上算出大致规模：

### 问题 1：用 1024 张 H100，在 15T Tokens 上训练 70B 参数模型要多久？

1. **总计算量（黄金法则 $6ND$）**：
   $$\text{Total FLOPs} = 6 \times (70 \times 10^9) \times (15 \times 10^{12}) = 6.30 \times 10^{24}\text{ FLOPs}$$
2. **集群单日有效算力**：
   - H100 标称 bf16 峰值 `1979 TFLOP/s` 含 2:4 稀疏性，**稠密（Dense）峰值减半**为 `989.5 TFLOP/s`；
   - 设算力利用率 $\text{MFU} = 0.5$：
   $$\text{FLOPs/day} = 989.5 \times 10^{12} \times 0.5 \times 1024 \times 86400 \approx 4.38 \times 10^{22}\text{ FLOPs/天}$$
3. **预计耗时**：
   $$\text{Days} = \frac{6.30 \times 10^{24}}{4.38 \times 10^{22}} \approx \mathbf{143.9\text{ 天}} \quad (\text{约 } 4.8\text{ 个月})$$

### 问题 2：8 张 H100（80GB/卡）使用 AdamW 最多能训多大参数的模型？

- **总显存**：$8 \times 80\text{ GB} = 640\text{ GB}$。
- **每参数静态显存（讲义混合精度口径）**：
  - 参数（bf16）：`2 bytes`
  - 梯度（bf16）：`2 bytes`
  - AdamW 优化器状态（fp32 一阶矩 + 二阶矩）：`4 + 4 = 8 bytes`
  - 合计：**`12 bytes / param`**（注：若额外维护一份 fp32 master weights，则为 `16 bytes / param`）。
- **参数量上界**：
  $$N_{\max} = \frac{640 \times 10^9}{12} \approx \mathbf{53.3\text{B 参数}}$$

> **注意**：以上未计入**激活值（Activations）**显存（取决于 batch size 与序列长度），因此 `53.3B` 只是理论**显存上界**。

---

## 二、显存核算（Memory Accounting）：Tensor、浮点精度与 GPU

### 1. Tensor 存储着训练中的一切

深度学习里所有状态都是 Tensor（张量）：**数据（data）、模型参数（parameters）、梯度（gradients）、优化器状态（optimizer state）、中间激活值（activations）**。

每个 Tensor 的维度数叫 **Rank**：
- Rank 1：向量 `(4,)`
- Rank 2：矩阵 `(4, 8)`
- Rank 3：三维张量 `(4, 8, 2)`
- **Transformer 常见 Rank 4**：`(B, S, H, D)` = `(Batch size, Sequence length, Num heads, Head dim)`。

一个 Tensor 占用的显存由两个数决定：

$$\text{Memory (bytes)} = \text{numel}() \times \text{element\_size}()$$

例如 GPT-3 的一个前馈层权重矩阵 `(12288 × 4, 12288)` 在 `fp32`（4 字节）下仅**单个矩阵**就占 `2,304 MB ≈ 2.3 GB`！

### 2. 浮点精度演进全景：`fp32` → `fp16` → `bf16` → `fp8` → `fp4`

科学计算习惯用 `fp32`/`fp64`，但深度学习对低位小数精度非常宽容，却对**动态范围（指数位）**非常敏感。

![FP32 单精度格式：1 符号位 + 8 指数位 + 23 尾数位](../image/cs336_lec02/fp32.png)

![FP16 半精度格式：1 符号位 + 5 指数位 + 10 尾数位](../image/cs336_lec02/fp16.png)

![BF16 脑浮点格式：1 符号位 + 8 指数位 + 7 尾数位](../image/cs336_lec02/bf16.png)

| 数据类型 | 占用字节 | 位宽结构（符号/指数/尾数） | 核心特点与坑点 |
| :--- | :---: | :---: | :--- |
| **`fp32`** | `4 B` | `1 / 8 / 23` | 默认精度，训练最稳，但显存占用太大 |
| **`fp16`** | `2 B` | `1 / 5 / 10` | 显存减半，但指数位仅 5 位，动态范围太小：**`1e-8` 会直接下溢（Underflow）变成 `0`**，极易导致训练崩溃 |
| **`bf16`** | `2 B` | `1 / 8 / 7` | Google Brain 提出：**占 `fp16` 的显存，却拥有和 `fp32` 相同的动态范围**（`1e-8` 不会下溢！），牺牲尾数分辨率对深度学习影响极小 |
| **`fp8`** | `1 B` | `E4M3` / `E5M2` | H100 原生支持：`E4M3` 范围 `[-448, 448]`（精度更高），`E5M2` 范围 `[-57344, 57344]`（动态范围更大） |
| **`nvfp4`** | `0.5 B` | `4 bit` + 块缩放因子 | 2025 NVIDIA 提出（如 Nemotron 3 Super），每个元素仅 4 bit（16 个离散值），靠**分块缩放因子（per-block scale）**补回动态范围 |

```python
import torch

# fp16 动态范围不足：1e-8 直接下溢归零！
x16 = torch.tensor([1e-8], dtype=torch.float16)
assert x16 == 0  # Underflow!

# bf16 拥有与 fp32 相同的 8 位指数，不会下溢
xbf16 = torch.tensor([1e-8], dtype=torch.bfloat16)
assert xbf16 != 0  # No underflow!
```

### 3. 混合精度训练（Mixed Precision & AMP）

纯 `fp32` 显存太大，纯 `fp16`/`bf16` 长期累积更新容易精度不稳定。工业界标准方案是**混合精度**：
- **参数、激活值、梯度**：用 **`bf16`**（省显存、提速）；
- **优化器状态（累积动量与方差）**：用 **`fp32`**（保数值稳定）。

PyTorch 的自动混合精度（AMP）会自动把安全算子（如矩阵乘）转为 `bf16`，把敏感算子（如 `exp`、Softmax、LayerNorm）留在 `fp32`：

```python
with torch.amp.autocast("cuda", dtype=torch.bfloat16):
    y = x @ w
```

### 4. 把 Tensor 放到 GPU 上

Tensor 默认创建在 CPU 内存中；想利用 GPU 大规模并行算力，必须迁移到 GPU 或在 `with torch.device(device):` 上下文中直接创建：

![CPU 内存与 GPU 显存架构示意](../image/cs336_lec02/cpu-gpu.png)

```python
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
x = torch.zeros(32, 32).to(device)      # 方式 1：迁移

with torch.device(device):              # 方式 2：直接在目标设备创建（更推荐）
    y = torch.zeros(32, 32)
```

---

## 三、用 `einops` 写出可读、不出错的张量运算

传统 PyTorch 写法里满屏都是 `y.transpose(-2, -1)`、`x.view(...)`、`x.sum(dim=-1)`，维度一多极易写错。**`einops`** 通过**给维度起名字**，让代码即文档：

1. **`einsum`（广义矩阵乘）**：凡是输入里出现、输出里没写的维度，自动做求和消去；支持 `...` 省略号自动广播任意前导维度。
2. **`reduce`（维度归约）**：显式写出被归约的维度名与操作（`sum` / `mean` / `max` / `min`）。
3. **`rearrange`（维度拆分与合并）**：写多头注意力（Multi-Head Attention）神器！

```python
from einops import einsum, reduce, rearrange
import torch

# 1. einsum：替代晦涩的 x @ y.transpose(-2, -1)
x = torch.ones(2, 3, 4)  # (batch, seq1, hidden)
y = torch.ones(2, 3, 4)  # (batch, seq2, hidden)
attn_scores = einsum(x, y, "... seq1 hidden, ... seq2 hidden -> ... seq1 seq2")

# 2. reduce：替代 x.sum(dim=-1)
s = reduce(x, "... hidden -> ...", "sum")

# 3. rearrange：多头拆分 -> 按头线性投影 -> 拼回原维度
h = torch.ones(3, 8)     # (seq, heads * hidden1)
w = torch.ones(4, 4)     # (hidden1, hidden2)
h = rearrange(h, "... (heads hidden1) -> ... heads hidden1", heads=2)
h = einsum(h, w, "... hidden1, hidden1 hidden2 -> ... hidden2")
h = rearrange(h, "... heads hidden2 -> ... (heads hidden2)")
```

---

## 四、算力核算（Compute Accounting）：FLOPs、FLOP/s 与 MFU

### 1. 千万别混的两个词（读音一样，含义完全不同！）

- **FLOPs（小写 s，复数）**：浮点运算**总次数**（衡量任务有多重，类似“路程公里数”）。
  - 例：GPT-3 训练约 `3.14e23 FLOPs`，GPT-4 推测约 `2e25 FLOPs`。
- **FLOP/s（或 FLOPS）**：**每秒**浮点运算次数（衡量 GPU 有多快，类似“车速 km/h”）。

### 2. 主流 GPU 峰值算力速查（来自 `lecture_02.py`）

> ⚠️ **必坑提醒**：NVIDIA 宣传页上的超高数字通常是带 **2:4 结构化稀疏** 的值，大模型常规训练的**稠密（Dense）算力要除以 2**！

| GPU 型号 | `fp32` 峰值 | `bf16 / fp16` 稠密峰值（实际训练参考） | HBM 显存带宽 |
| :--- | :---: | :---: | :---: |
| **A100** | `19.5 TFLOP/s` | `312 TFLOP/s` | `~2.0 TB/s` |
| **H100** | `67.5 TFLOP/s` | `1979 / 2 = 989.5 TFLOP/s` | `3.35 TB/s` |
| **B200** | `75 TFLOP/s` | `4500 / 2 = 2250 TFLOP/s` | `~8.0 TB/s` |

### 3. 矩阵乘法 FLOPs 与 MFU（Model FLOPs Utilization）

矩阵乘法 $Y = X W$，其中 $X \in \mathbb{R}^{B \times D}, W \in \mathbb{R}^{D \times K}$：
- 输出有 $B \times K$ 个元素，每个元素是长度为 $D$ 的点积（$D$ 次乘法 + $D$ 次加法）；
- 总计算量精确为：

$$\text{FLOPs}(X_{B\times D} \cdot W_{D\times K}) = \mathbf{2 B D K}$$

**MFU（模型算力利用率）** 衡量我们的代码把 GPU 榨干了多少：

$$\text{MFU} = \frac{\text{实际达到的 FLOP/s}}{\text{GPU 硬件标称峰值 FLOP/s}}$$

工程上 **$\text{MFU} \ge 0.5$ 就已经非常优秀**！

> **GPU 正确测速细节**：CUDA 内核是异步发射的，直接用 `timeit` 会只测到“发命令的时间”，**测速前后必须调用 `torch.cuda.synchronize()` 等待 GPU 真正算完**！

```python
import timeit, torch

def benchmark(func, num_trials: int = 5) -> float:
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    def run():
        func()
        if torch.cuda.is_available():
            torch.cuda.synchronize()
    return timeit.timeit(run, number=num_trials) / num_trials
```

---

## 五、算术强度与 Roofline 模型：为什么训练吃算力、推理卡带宽？

为什么实际跑出来的 MFU 往往远不到 `1.0`？把 GPU 抽象成两件事就能瞬间顿悟：

![计算单元与显存之间的数据搬运示意](../image/cs336_lec02/compute-memory.png)

执行任意算子都要走三步：**显存搬入数据 → 计算单元算完 → 写回显存**。假设搬运与计算完美重叠，总耗时取决于慢的那一方：

$$T_{\text{total}} = \max\left(\underbrace{\frac{\text{Bytes}}{\text{Bandwidth}}}_{\text{访存时间}},\ \underbrace{\frac{\text{FLOPs}}{\text{Peak FLOP/s}}}_{\text{计算时间}}\right)$$

由此引出两个核心比率：
1. **硬件算术强度拐点（Accelerator Intensity / Ridge Point）**：硬件每搬 1 字节能做多少次浮点计算？
   - H100（bf16 稠密）：$\frac{989.5 \times 10^{12}}{3.35 \times 10^{12}} \approx \mathbf{295.4\text{ FLOP/byte}}$！
2. **算子算术强度（Arithmetic Intensity, AI）**：这个计算本身每搬 1 字节需要做多少次计算？
   $$\text{AI} = \frac{\text{FLOPs}}{\text{Bytes}}$$

- 若 $\text{AI} < 295.4$ → **Memory-bound（访存受限，算力在干等数据搬运）**；
- 若 $\text{AI} > 295.4$ → **Compute-bound（算力受限，吃满 GPU！）**。

### 五大常见算子实算对比（H100 `bf16`，$n = 1024$ 或 $1024^2$）

| 算子 | 搬运字节（Bytes） | 浮点计算（FLOPs） | 算术强度（FLOP/byte） | H100 瓶颈判定（阈值 `295.4`） |
| :--- | :---: | :---: | :---: | :--- |
| **ReLU**（逐元素） | $4n$（读 $2n$ + 写 $2n$） | $n$ | `0.25` | 极度 **Memory-bound** |
| **GeLU**（逐元素） | $4n$ | $\approx 20n$ | `5.0` | 依然 **Memory-bound** |
| **向量点积** $x \cdot w$ | $4n + 2$ | $2n - 1$ | `~0.5` | **Memory-bound** |
| **矩阵 × 向量** $x_{1\times n} W_{n\times n}$ | $2n^2 + 4n$ | $n(2n - 1)$ | `~1.0` | **Memory-bound** |
| **矩阵 × 矩阵** $X_{n\times n} W_{n\times n}$ | $6n^2$ | $n^2(2n - 1)$ | $\approx n/3 = \mathbf{341.2}$ | **Compute-bound！** |

### 面试必背的三条直觉结论

1. **为什么单看算子，ReLU 并不比复杂的 GeLU 快？**  
   因为两者算术强度（`0.25` vs `5`）都远低于 H100 的 `295.4`，时间全卡在把数据从 HBM 搬进搬出上，算得快也没用！
2. **为什么大模型“训练”是 Compute-bound，而“推理 Decode”是 Memory-bound？**  
   训练时把大 Batch、长序列打包做**大矩阵 × 大矩阵（GEMM）**，算术强度随矩阵尺寸 $n$ 线性增长，轻松突破 `295.4` 吃满算力；而推理逐 token 生成（Decode）时，每个权重矩阵只乘一个极细的向量（**矩阵 × 向量 GEMV**），算术强度卡死在 `~1 FLOP/byte`，GPU 算力严重闲置！
3. **Roofline 模型与 MFU 的关系**：
   $$\text{MFU} = \min\left(1,\ \frac{\text{Arithmetic Intensity}}{\text{Accelerator Intensity}}\right)$$

---

## 六、完整训练步的资源核算：反向传播、优化器与 `6ND` 法则

![多层深度网络前向与反向传播示意](../image/cs336_lec02/deep-network.png)

### 1. 为什么训练总算力是 `6 × 数据点数 × 参数量`？

聚焦深度网络里的任意一层 $H_2 = H_1 W_2$（$H_1 \in \mathbb{R}^{B\times D},\ W_2 \in \mathbb{R}^{D\times D}$）：

- **前向传播（Forward）**：做 **1 次**矩阵乘 $H_1 W_2$ → **$2 B D^2$ FLOPs**；
- **反向传播（Backward）**：必须算 **2 个**梯度矩阵乘：
  1. 传给上一层的激活梯度：$\frac{\partial L}{\partial H_1} = \frac{\partial L}{\partial H_2} W_2^\top$ → **$2 B D^2$ FLOPs**；
  2. 更新本层权重的参数梯度：$\frac{\partial L}{\partial W_2} = H_1^\top \frac{\partial L}{\partial H_2}$ → **$2 B D^2$ FLOPs**；
  - 反向合计 **$4 B D^2$ FLOPs**（恰好是前向的 **2 倍**！）。

```python
# 用 einops 验证反向传播的两次矩阵乘
h1_grad = einsum(h2.grad, w2, "batch out, in out -> batch in")   # 2 * B * D * D FLOPs
w2_grad = einsum(h2.grad, h1, "batch out, batch in -> in out")   # 2 * B * D * D FLOPs
```

把网络所有层加起来（设总参数量 $P = L D^2$，数据点数 $B$）：
- **前向**：$2 B P$ FLOPs
- **反向**：$4 B P$ FLOPs
- **单步训练总计**：**$6 B P$ FLOPs**（推广到短上下文 Transformer 同样是极佳近似：$6 \times \text{Tokens} \times \text{Params}$）！

### 2. 优化器演进与手写 `AdaGrad` + 训练循环

讲义用 4 句话讲透主流优化器家族的关系：
- **Momentum** = SGD + 梯度 $g$ 的指数滑动平均（一阶矩）
- **AdaGrad** = SGD + 除以历史梯度平方累积和 $\sqrt{\sum g_i^2}$
- **RMSProp** = 把 AdaGrad 的平方累加改成指数滑动平均（二阶矩）
- **Adam** = RMSProp + Momentum（同时维护一阶矩 + 二阶矩）

```python
import torch
from torch import nn
from typing import Iterable

class AdaGrad(torch.optim.Optimizer):
    def __init__(self, params: Iterable[nn.Parameter], lr: float = 0.01):
        super().__init__(params, dict(lr=lr))

    def step(self):
        for group in self.param_groups:
            lr = group["lr"]
            for p in group["params"]:
                state = self.state[p]
                grad = p.grad.data
                g2 = state.get("g2", torch.zeros_like(grad))  # 历史梯度平方和
                g2 += torch.square(grad)
                state["g2"] = g2
                p.data -= lr * grad / torch.sqrt(g2 + 1e-5)

# 标准训练四步曲（注意 set_to_none=True 及时释放梯度显存！）
for t in range(num_train_steps):
    x, y = get_batch()
    loss = F.mse_loss(model(x).mean(), y)
    loss.backward()
    optimizer.step()
    optimizer.zero_grad(set_to_none=True)
```

### 3. 单步训练的四大显存构成（以 $L$ 层宽 $D$、批大小 $B$ 的 MLP 为例）

设参数总数 $P = L D^2$，在 `bf16` + `fp32` 优化器状态配置下：
1. **模型参数（bf16）**：$2P$ bytes
2. **梯度（bf16）**：$2P$ bytes
3. **优化器状态（fp32）**：AdaGrad 占 $4P$ bytes（仅二阶矩）；**Adam 占 $8P$ bytes**（一阶矩 + 二阶矩）
4. **中间激活值（bf16）**：$2 \times B \times D \times L$ bytes（**唯一随 Batch Size $B$ 线性膨胀的部分！**）

---

## 七、显存爆了怎么办？两大经典显存优化技术

大模型训练想用大 Batch Size 保证梯度稳定，但激活值显存随 $B$ 和层数 $L$ 暴涨，讲义给出两招核心解法：

### 1. 梯度累积（Gradient Accumulation）

- **思路**：把大 Batch $B$ 拆成 $k$ 个微批次（micro-batch = $B/k$），每个微批次照常前向+反向算出梯度，**先不清零直接累加到 `.grad` 上**；每跑满 $k$ 步才执行一次 `optimizer.step()` 和 `zero_grad()`。
- **效果**：数学上与大 Batch $B$ **完全等价**，但峰值激活显存直接降至原来的 **$1/k$**！

### 2. 激活重计算（Activation Checkpointing / Rematerialization）

- **核心哲学**：**用算力换显存（Tradeoff memory for compute）**。
- **为什么推理省显存、训练费显存？** 推理不需要反向传播，算完当前层就能把上一层激活扔掉；训练时反向传播求梯度必须用到前向留下的各层激活。
- **做法**：前向传播时只保留少数“检查点（Checkpoint）”层的激活值，其余层丢弃；反向传播需要时，从最近的检查点再临时重算一遍前向。

| 检查点策略 | 激活值显存占用 | 额外前向重计算量 |
| :--- | :---: | :---: |
| **全存（默认）** | $O(L)$ | $0$ |
| **全不存** | $O(1)$ | $O(L^2)$（每层都要从头重算，太慢） |
| **每隔 $\sqrt{L}$ 层存 1 个（最优权衡）** | **$O(\sqrt{L})$** | **$O(L)$**（仅多花约 1 次前向时间，即总训练时间只增加 ~33%！） |

```python
import torch
from torch import nn

class DeepNetworkCheckpointed(nn.Module):
    def __init__(self, dim: int, num_layers: int):
        super().__init__()
        self.layers = nn.ModuleList([Block(dim) for _ in range(num_layers)])

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        for layer in self.layers:
            # 仅保留检查点边界激活，反向时自动重算块内中间激活
            x = torch.utils.checkpoint.checkpoint(layer, x)
        return x
```

---

## 八、CS336 Lecture 2 高频面试 / 作业速查表

| 考点 | 一句话标准答案 |
| :--- | :--- |
| **`fp16` vs `bf16`** | 都是 2 字节；`fp16` 指数仅 5 位易下溢（`1e-8 == 0`），`bf16` 指数 8 位与 `fp32` 动态范围一致、训练更稳 |
| **混合精度分工** | 参数/激活/梯度用 `bf16`，优化器累积状态用 `fp32` |
| **矩阵乘 FLOPs** | $(B, D) \times (D, K)$ 需要 $2BDK$ FLOPs |
| **训练 `6ND` 法则** | 前向 $2ND$ + 反向 $4ND$（输入梯度 $2ND$ + 权重梯度 $2ND$）= 总计 $6ND$ FLOPs |
| **算术强度与 Roofline** | H100 `bf16` 拐点约 `295.4 FLOP/byte`；大矩阵乘（训练）是 Compute-bound，逐元素与矩阵×向量（推理 Decode）是 Memory-bound |
| **为什么 ReLU 不比 GeLU 快** | 两者单独跑都严重 Memory-bound（AI 远小于 295），耗时全卡在显存带宽而非计算 |
| **GPU 测速陷阱** | CUDA 异步执行，测速前后必须加 `torch.cuda.synchronize()` |
| **降激活显存两板斧** | 梯度累积（降 Batch 维度激活至 $1/k$）+ 激活检查点（每 $\sqrt{L}$ 层存一次，显存降为 $O(\sqrt{L})$，仅增 $O(L)$ 重算） |
