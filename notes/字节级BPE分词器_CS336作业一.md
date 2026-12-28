# 从 low 到 lowest：字节级 BPE 分词器完全指南（CS336 作业一）

> **视频来源**：[从 low 到 lowest，动画看懂字节级 BPE｜CS336 作业一](https://www.bilibili.com/video/BV184UUzfEKY/)（UP 主：`monight_yu`，时长 `19:23`）  
> **配套源码**：[bnuzhanyu/code-in-motion/tree/main/apps/ai/bpe](https://github.com/bnuzhanyu/code-in-motion/tree/main/apps/ai/bpe)  
> **笔记说明**：基于视频 473 条 AI 字幕校对整理，并配齐 23 张关键帧图解，适合零基础入门与 CS336 作业一/面试复习。

---

## 核心全景图：文本如何变成数字，又如何回到文本？

大模型只认识整数（Token ID），不认识英文字母、汉字或表情符号。**字节级 BPE（Byte-level Byte Pair Encoding）** 的核心任务，就是把包含英文、中文、符号、Emoji 的任意文本，稳定、无损地编码为整数序列，并在生成结束后安全还原为文本。

```text
原始语料 (英文 / 中文 / Emoji / 特殊标记)
   │
   ▼  ① 预处理与预分词：先隔离 <|endoftext|>，再用 GPT-2 正则切块 + 词频去重
去重词频表 (如 low×5, lower×2, widest×3, newest×6)
   │
   ▼  ② BPE 训练：UTF-8 拆字节 (0~255) → 反复合并最高频相邻对 (平局选字典序更大)
   │     └─ 加速三板斧：倒排索引局部更新 + 惰性删除最大堆 + 边界对齐多进程
词表 vocab (ID → bytes) + 有序合并规则 merges (按先后顺序保存)
   │
   ▼  ③ 推理编解码
   │     ├─ Encode：特殊词元最长优先 → 同款预分词 → 严格按 merges Rank 从小到大合并
   │     └─ Decode：ID 查 vocab 取字节 → 拼接字节流 → UTF-8 解码 (errors="replace")
   ▼  ④ 词表扩容实战
自定义新词匹配规则 → Embedding 扩容与旧子词平均初始化 → 冻结主体做读写双位置预热
```

---

## 一、开场：为什么选择“字节级 + 子词”？

> 对应视频：`00:00 - 01:34`

把自然语言转成整数序列，先看两种最直观的方案为什么都不够用：

| 切分粒度 | 核心做法 | 主要缺陷 |
| :--- | :--- | :--- |
| **按单词切分（Word-level）** | 每个完整单词分配一个 ID | 词表动辄**上百万**；只要遇到词表里没见过的新词，只能替换成未知符号 `<UNK>` |
| **按字符切分（Char-level）** | 按 Unicode 字符逐字切分 | 光 Unicode 字符就有**十几万个**；一句短话会被拆成极长序列，严重拖慢注意力计算 |
| **子词切分（Subword）** | 常见整词保持完整，生僻词拆成可复用的词根与词缀 | **折中方案**：同时控制词表大小与序列长度，又能复用常见片段 |

![子词切分示意：low / lower / lowest 复用常见片段](../image/bpe_cs336/01_tokenization_granularity.png)

> **关键细节**：BPE 是纯粹基于统计频率学出来的切分，**并不保证切出的片段严格等于语言学意义上的词根/词缀**，只是高频词根恰好最容易胜出。

### 字节级 BPE 的两步核心思路

1. **UTF-8 字节兜底**：先用 UTF-8 把任意文本拆成 `0 ~ 255` 的字节序列，初始词表只有 **256 项**，从根本上消灭 `<UNK>`（永远不会出现未知词）。
2. **高频相邻合并**：反复找出语料里最常相邻出现的一对词元，把它们合并成新的子词加入词表，直到词表达到目标大小（`vocab_size`）或没有可合并的相邻对为止。

![字节级 BPE 核心循环：反复寻找最常出现的相邻对](../image/bpe_cs336/02_byte_level_bpe_overview.png)

### 明确任务边界（训练器输入与输出）

- **输入**：
  - `input_path`：训练语料路径
  - `vocab_size`：目标词表大小
  - `special_tokens`：特殊词元列表（如 `<|endoftext|>`）
- **输出**：
  - `vocab`：最终词表（`整数编号 ID -> 字节串 bytes`）
  - `merges`：**按先后顺序**保存的合并规则列表

![BPE 训练器的输入与输出](../image/bpe_cs336/03_task_io_boundary.png)

---

## 二、预处理与预分词：先划边界，再建词频表

> 对应视频：`01:34 - 04:38`

如果直接在整篇原始文本上统计相邻字节对，会立刻遇到两个麻烦：

1. **特殊词元不能被破坏**：像文档分隔符 `<|endoftext|>` 必须保持完整，绝不能被拆成单字节，也不能和旁边的正文合并。
2. **单词与标点粘连**：单词后面的标点会和单词连在一起，导致 `dog.` 和 `dog!` 被当成完全不同的片段，浪费词表容量。

因此训练前必须先做**特殊词元隔离**与**预分词（Pre-tokenization）**：

![先隔离文档标记 <|endoftext|>，两侧分别预分词](../image/bpe_cs336/04_special_token_and_punct.png)

### 1. GPT-2 正则预分词是如何切块的？

预分词的本质是在学习合并规则之前，**先在文本里画出不可跨越的边界线**：
- 边界线内部（如 `d`、`o`、`g`）未来有机会合并成一个词元；
- 隔着边界线（如 `g` 和 `.`），就算相邻出现 1 万次，也连候选资格都没有。

以例句 `We're teaching 42 cats to code!!  你信吗?`（注意 `!!` 与 `你信吗` 之间有**两个连续空格**）为例，GPT-2 正则从左往右扫描切出 **11 块**：

- `We` + `'re`：英文缩写规则会把 `'re` 单独切出；
- **前导空格跟随词块**：字母、数字、汉字都会顺手带走前面的**一个**普通空格（`␣teaching`、`␣42`、`␣cats`、`␣to`、`␣code`）；
- **连续标点成块**：两个感叹号 `!!` 连在一起算 1 块；
- **双空格拆分**：第一个空格 `␣` 单独留下，第二个空格跟着后面的中文 `␣你信吗` 走；
- **汉字归属字母类**：在该正则规则里汉字属于字母类，因此 `你信吗` 三个字连在一起，问号 `?` 另起一块。

![GPT-2 正则预分词 11 块按顺序无损拼回原句](../image/bpe_cs336/05_gpt2_regex_pretokenize.png)

把这 11 块按顺序拼回去，连那两个空格都完整保留（完全无损）。后续每一块会各自转为 UTF-8 字节，再按 BPE 规则逐步合并。

### 2. 不同预分词策略的边界差异

同一句 `␣code!!␣␣你信吗?` 在三种常见方案下边界截然不同：
- **GPT-2 正则**：带前导空格、连续标点成块、中文连续成块；
- **按空白切分**：标点直接留在单词尾部（`code!!`、`你信吗?`）；
- **BERT 基础分词**：标点逐个拆开，常用汉字逐字拆块。

![同一句话三种预分词边界对比](../image/bpe_cs336/06_pretokenize_comparison.png)

> **工程铁律**：哪些邻居有机会合并在预分词阶段就已定型，因此**训练阶段与推理阶段的预分词规则必须严格一致**。

### 3. 去重词频表的压缩红利

语料里像 `the` 这样的高频词可能出现 10 万次。因为合并绝不跨预分词边界，我们不需要存 10 万份原文，只需合并计数做成**去重词频表**（`the × 100,000`），就能把几百 MB 语料压缩成几万条去重记录，大幅降低后续计算量。

![相同的预分词只保留一份，出现次数成为统计权重](../image/bpe_cs336/07_word_freq_table.png)

#### Python 核心代码：隔离特殊词元 + GPT-2 预分词建词频表

```python
import re
from collections import Counter
import regex  # 需支持 Unicode 类别 \p{L} / \p{N}（pip install regex）

# GPT-2 官方预分词正则（训练与推理必须完全一致）
GPT2_PAT = regex.compile(
    r"""'(?:[sdmt]|ll|ve|re)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+"""
)

def build_word_freqs(text: str, special_tokens: list[str]) -> Counter[tuple[bytes, ...]]:
    """先按特殊词元切分隔离，再做预分词并去重统计词频"""
    if special_tokens:
        # 按长度降序拼接，保证前缀重叠时“最长优先”匹配
        special_pat = "|".join(re.escape(tok) for tok in sorted(special_tokens, key=len, reverse=True))
        chunks = re.split(special_pat, text)
    else:
        chunks = [text]

    word_freqs: Counter[tuple[bytes, ...]] = Counter()
    for chunk in chunks:
        for match in GPT2_PAT.finditer(chunk):
            raw_bytes = match.group(0).encode("utf-8")
            # 拆成单字节元组，例如 b"low" -> (b"l", b"o", b"w")
            token_tuple = tuple(bytes([b]) for b in raw_bytes)
            word_freqs[token_tuple] += 1
    return word_freqs
```

---

## 三、手算一遍 BPE：高频合并与字典序平局规则

> 对应视频：`04:38 - 06:36`

使用 CS336 讲义经典小语料推演完整流程：
- **词频表**：`low (×5)`、`lower (×2)`、`widest (×3)`、`newest (×6)`
- **初始词表**：256 个单字节（`0 ~ 255`）+ 1 个特殊词元 `<|endoftext|>`（`ID 256`）= **257 项**。

### 第 1 轮合并与平局（Tie-breaking）规则

将每个词拆成单字节后，按词频加权统计所有相邻字节对的总频次：
- `e + s`：`widest (×3) + newest (×6) = 9`
- `s + t`：`widest (×3) + newest (×6) = 9`
- `w + e`：`8`，`o + w`：`7`，`l + o`：`7`

遇到 **9 vs 9 平局** 怎么选？

> **CS336 平局规则**：频次相同时，选择**字节字典序（lexicographical order）更大**的那一对！  
> 比较字节编码：`s (115) > e (101)`，因此 **`s + t` 胜出**，合并为新词元 `st`，分配编号 `257`。

![第 1 轮合并与字典序平局规则：s=115 > e=101，s+t 胜出](../image/bpe_cs336/08_bpe_hand_calc_tiebreak.png)

### 连续 6 轮合并全记录

替换掉所有相邻的 `s, t -> st` 后继续迭代，共 6 轮结果如下：

| 序号（Rank） | 合并的相邻对 | 加权频次 | 新词元 | Token ID |
| :---: | :---: | :---: | :---: | :---: |
| `0` | `s + t` | 9（字典序胜出 `e + s`） | `st` | `257` |
| `1` | `e + st` | 9 | `est` | `258` |
| `2` | `o + w` | 7（字典序胜出 `l + o`） | `ow` | `259` |
| `3` | `l + ow` | 7 | `low` | `260` |
| `4` | `w + est` | 6 | `west` | `261` |
| `5` | `n + e` | 6 | `ne` | `262` |

![6 轮合并完成：6 条有序规则，词表大小达到 263](../image/bpe_cs336/09_bpe_hand_calc_6_rounds.png)

6 轮后词表大小变为 **263**，且这 6 条规则按产生顺序存入 `merges` 列表。

#### Python 核心代码：朴素版 BPE 训练与平局规则

```python
from collections import defaultdict

def merge_word(word: tuple[bytes, ...], pair: tuple[bytes, bytes]) -> tuple[bytes, ...]:
    """把单词序列中所有相邻的 pair=(a, b) 替换为 a+b"""
    a, b = pair
    merged = a + b
    out, i, n = [], 0, len(word)
    while i < n:
        if i + 1 < n and word[i] == a and word[i + 1] == b:
            out.append(merged)
            i += 2
        else:
            out.append(word[i])
            i += 1
    return tuple(out)

def train_bpe_naive(
    word_freqs: dict[tuple[bytes, ...], int],
    vocab_size: int,
    special_tokens: list[str],
):
    # 1. 初始化词表：0~255 单字节 + 特殊词元
    vocab: dict[int, bytes] = {i: bytes([i]) for i in range(256)}
    for tok in special_tokens:
        vocab[len(vocab)] = tok.encode("utf-8")

    merges: list[tuple[bytes, bytes]] = []
    freqs = dict(word_freqs)

    # 2. 迭代合并，直到词表达到目标大小
    while len(vocab) < vocab_size:
        pair_counts: dict[tuple[bytes, bytes], int] = defaultdict(int)
        for word, count in freqs.items():
            for i in range(len(word) - 1):
                pair_counts[(word[i], word[i + 1])] += count
        if not pair_counts:
            break

        # 核心平局规则：Python 元组比较先比频次 x[1]，频次相同再比字节字典序 x[0]（取更大者）
        best_pair, _ = max(pair_counts.items(), key=lambda x: (x[1], x[0]))
        merges.append(best_pair)
        vocab[len(vocab)] = best_pair[0] + best_pair[1]

        # 全量重写词频表（朴素版性能瓶颈所在）
        freqs = {merge_word(word, best_pair): count for word, count in freqs.items()}

    return vocab, merges
```

---

## 四、朴素实现的两大性能瓶颈

> 对应视频：`06:36 - 07:41`

若面对几万个去重预分词、连续合并 1 万次，最直接的朴素实现每轮都要做三遍全量扫描：
1. 遍历全部 $W$ 个预分词，重算所有相邻字节对频次；
2. 遍历全部 $P$ 个不同字节对，找出频次最高、字典序最大的那一对；
3. 再遍历全部 $W$ 个预分词，将命中的字节对替换为新词元。

总时间复杂度高达：

$$O(M \times W \times L)$$

其中 $M$ 为合并次数，$W$ 为去重后的预分词个数，$L$ 为预分词平均长度。

![朴素版瓶颈：48 种片段里只有 3 种包含 s+t，另 45 种毫无变化](../image/bpe_cs336/10_naive_bottleneck.png)

**两大核心瓶颈**：
1. **全量重算**：每次合并只影响极少数词（如 48 种里只有 3 种含 `st`），其余绝大多数词每轮都在被白白重扫。
2. **全量找最大值**：就算局部更新了频次表，每轮仍需扫描全部 $P$ 个字节对找全局最大值，跑上万轮依然很慢。

---

## 五、快速训练三板斧：倒排索引、惰性堆与并行分块

> 对应视频：`07:41 - 10:32`

### 第一板斧：倒排索引 + 局部增量更新

不再每轮全量重算，而是全局维护两张哈希表：
- `pair_counts`：实时记录每个字节对的总频次；
- `pair_to_words`（**倒排索引**）：记录每个字节对出现在哪些词的编号里。

决定合并 `s + t` 时，直接查倒排表，**只取出命中的 `widest (×3)` 和 `newest (×6)`**，跳过未受影响的 `low` 与 `lower`：
- 减去受影响词合并前的旧相邻对频次（如 `s+t: 9→0`、`e+s: 9→0`）；
- 加上合并后新产生的相邻对频次（如 `e+st: 0→9`），并同步更新倒排索引。

![第一板斧：倒排索引定位受影响词，做局部增量更新](../image/bpe_cs336/11_opt1_inverted_index.png)

### 第二板斧：惰性删除最大堆（Lazy-Deletion Max-Heap）

把所有候选字节对放入最大堆，将“每轮扫 $P$ 个对”优化为对数级堆操作：
- Python 的 `heapq` 默认是最小堆：通过**频次取负** + **反转比较顺序的包装类**包住字节对，精确实现“高频优先、字典序大优先”：

```python
class ReversePair:
    """配合 heapq 实现：频次相同时，字节字典序更大的排在前面"""
    def __init__(self, pair: tuple[bytes, bytes]):
        self.pair = pair

    def __lt__(self, other: "ReversePair") -> bool:
        return self.pair > other.pair

    def __eq__(self, other: object) -> bool:
        return isinstance(other, ReversePair) and self.pair == other.pair

# 入堆格式：(-count, ReversePair(pair))
```

- **惰性删除机制**：当某字节对频次变化时，不去堆里费力删除旧记录，直接把最新频次压入堆中；弹出堆顶时，拿堆顶频次去和实时表 `pair_counts` 核对——**对不上说明是过期记录，直接丢弃再弹下一个；对得上就一定是当前真正的全局最大值**。

![第二板斧：惰性删除最大堆核对实时频次表，丢弃过期记录](../image/bpe_cs336/12_opt2_lazy_max_heap.png)

#### Python 核心代码：倒排索引 + 惰性最大堆合并主循环

```python
import heapq
from collections import defaultdict

def train_bpe_fast(
    word_freqs: dict[tuple[bytes, ...], int],
    vocab_size: int,
    special_tokens: list[str],
):
    vocab: dict[int, bytes] = {i: bytes([i]) for i in range(256)}
    for tok in special_tokens:
        vocab[len(vocab)] = tok.encode("utf-8")

    # 用列表下标 wid 标识每个去重词，便于倒排索引定位
    words = [list(w) for w in word_freqs.keys()]
    counts = list(word_freqs.values())

    pair_counts: dict[tuple[bytes, bytes], int] = defaultdict(int)
    pair_to_words: dict[tuple[bytes, bytes], set[int]] = defaultdict(set)

    # 初始化全局频次表与倒排索引
    for wid, (word, freq) in enumerate(zip(words, counts)):
        for i in range(len(word) - 1):
            p = (word[i], word[i + 1])
            pair_counts[p] += freq
            pair_to_words[p].add(wid)

    # 初始化最大堆：(-频次, ReversePair(字节对))
    heap = [(-cnt, ReversePair(p)) for p, cnt in pair_counts.items() if cnt > 0]
    heapq.heapify(heap)

    merges: list[tuple[bytes, bytes]] = []
    while len(vocab) < vocab_size and heap:
        # 1. 惰性弹出：核对实时频次表，丢弃过期记录
        neg_cnt, rev_pair = heapq.heappop(heap)
        best_pair = rev_pair.pair
        if pair_counts.get(best_pair, 0) != -neg_cnt or -neg_cnt <= 0:
            continue

        merges.append(best_pair)
        merged_token = best_pair[0] + best_pair[1]
        vocab[len(vocab)] = merged_token

        # 2. 查倒排索引：只取出真正包含 best_pair 的受影响词
        affected_wids = list(pair_to_words.pop(best_pair, set()))
        touched_pairs: set[tuple[bytes, bytes]] = set()

        for wid in affected_wids:
            old_word, freq = words[wid], counts[wid]
            # 减去旧相邻对的加权频次
            for i in range(len(old_word) - 1):
                p = (old_word[i], old_word[i + 1])
                pair_counts[p] -= freq
                pair_to_words[p].discard(wid)
                touched_pairs.add(p)

            # 原地合并该词中的 best_pair
            new_word = list(merge_word(tuple(old_word), best_pair))
            words[wid] = new_word

            # 加上新相邻对的加权频次并写回倒排表
            for i in range(len(new_word) - 1):
                p = (new_word[i], new_word[i + 1])
                pair_counts[p] += freq
                pair_to_words[p].add(wid)
                touched_pairs.add(p)

        # 3. 仅把发生变动的字节对压入堆中（不删除旧堆元素）
        for p in touched_pairs:
            cnt = pair_counts[p]
            if cnt > 0:
                heapq.heappush(heap, (-cnt, ReversePair(p)))
            else:
                pair_counts.pop(p, None)
                pair_to_words.pop(p, None)

    return vocab, merges
```

### 第三板斧：边界对齐的多进程并行预分词

面对几百 MB 甚至上 GB 的语料，单核跑正则预分词本身也很慢：
1. 按进程数将文件粗切成多块；
2. 把每个切分点**向后对齐到最近的 `<|endoftext|>` 边界**，避免把特殊词元或完整文档从中间“腰斩”；
3. 各进程并行统计局部词频表，最后直接相加汇总。

![第三板斧：按 <|endoftext|> 边界对齐的多进程并行预分词](../image/bpe_cs336/13_opt3_parallel_chunking.png)

#### Python 核心代码：边界对齐分块 + 多进程并行统计

```python
import os
from concurrent.futures import ProcessPoolExecutor
from collections import Counter

def find_chunk_boundaries(file_path: str, num_chunks: int, split_special_token: bytes) -> list[int]:
    """按字节粗切后，将切分点向后对齐到最近的 <|endoftext|> 边界，防止腰斩文档"""
    file_size = os.path.getsize(file_path)
    chunk_size = file_size // num_chunks
    boundaries = [i * chunk_size for i in range(num_chunks + 1)]
    boundaries[-1] = file_size

    mini_chunk = 4096
    with open(file_path, "rb") as f:
        for bi in range(1, len(boundaries) - 1):
            pos = boundaries[bi]
            f.seek(pos)
            while True:
                buf = f.read(mini_chunk)
                if not buf:  # 到达文件末尾
                    boundaries[bi] = file_size
                    break
                found = buf.find(split_special_token)
                if found != -1:
                    boundaries[bi] = pos + found
                    break
                pos += mini_chunk
    return sorted(set(boundaries))

def _worker_count_chunk(args: tuple[str, int, int, list[str]]) -> Counter:
    path, start, end, special_tokens = args
    with open(path, "rb") as f:
        f.seek(start)
        text = f.read(end - start).decode("utf-8", errors="ignore")
    return build_word_freqs(text, special_tokens)

def parallel_pretokenize(file_path: str, special_tokens: list[str], num_workers: int = 4) -> Counter:
    boundaries = find_chunk_boundaries(file_path, num_workers, b"<|endoftext|>")
    tasks = [(file_path, s, e, special_tokens) for s, e in zip(boundaries[:-1], boundaries[1:])]
    total = Counter()
    with ProcessPoolExecutor(max_workers=num_workers) as pool:
        for partial in pool.map(_worker_count_chunk, tasks):
            total += partial  # 各进程局部词频表直接相加
    return total
```

### 实测基准对比：提速约 19 倍

从同一张包含 `6,412` 种预分词的词频表出发，合并 `1,000` 次（不计预分词耗时）：
- **朴素重算**：`6.968 s`
- **倒排索引 + 惰性堆**：`0.361 s`（耗时降至约 **1/19**，且产出的 `vocab` 与 `merges` 顺序完全一致！）

![性能对比：朴素重算 6.968s vs 倒排索引+堆 0.361s](../image/bpe_cs336/14_benchmark_19x_speedup.png)

---

## 六、推理阶段：Encode 与 Decode 怎么做？

> 对应视频：`10:32 - 13:45`

### 1. Encode（编码）三步走

1. **特殊词元最长优先切出**：优先匹配最长的特殊词元，直接查表映射为固定 ID，不参与任何合并；
2. **同款正则预分词**：对剩余普通文本用和训练时完全相同的 GPT-2 正则切块，各自转为 UTF-8 字节序列；
3. **严格按 `merges` 的先后顺序（Rank 从小到大）依次合并**。

> **最易混淆点**：训练时看**频次最高**；而推理 Encode 时**不再看频次**，必须严格按 `merges` 列表里的 **Rank 从小到大**依次触发合并！

以训练集从未出现过的新词 `lowest` 为例：
- 拆为 6 个单字节：`l, o, w, e, s, t`
- 依次触发：`Rank 0 (s+t→st)` → `Rank 1 (e+st→est)` → `Rank 2 (o+w→ow)` → `Rank 3 (l+ow→low)`
- 最终切分成 `[low, est]`，查表输出 **`[260, 258]`** —— 即便从未见过，也能靠子词无损表示！

![Encode 演示：按 Rank 顺序将未见新词 lowest 编码为 [260, 258]](../image/bpe_cs336/15_encode_lowest_by_rank.png)

#### Python 核心代码：按 Rank 合并的 Encode（含特殊词元最长优先 & 短块缓存）

```python
class BPETokenizer:
    def __init__(self, vocab: dict[int, bytes], merges: list[tuple[bytes, bytes]], special_tokens: list[str] | None = None):
        self.vocab = vocab
        self.bytes_to_id = {b: i for i, b in vocab.items()}
        # 核心：将 merges 顺序映射为 rank（0 优先级最高）
        self.ranks = {pair: rank for rank, pair in enumerate(merges)}
        self.special_tokens = sorted(special_tokens or [], key=len, reverse=True)
        self._special_re = (
            re.compile("(" + "|".join(re.escape(t) for t in self.special_tokens) + ")")
            if self.special_tokens else None
        )
        self._cache: dict[bytes, list[int]] = {}  # 缓存单个预分词短块的编码结果

    def _encode_word_naive(self, word_bytes: bytes) -> list[int]:
        """紧凑数组版 O(L^2)：英文短词缓存友好，速度极快"""
        tokens = [bytes([b]) for b in word_bytes]
        while len(tokens) >= 2:
            # 严禁看频次！只找当前相邻对里 rank 最小的一对
            best_pair = min(
                ((tokens[i], tokens[i + 1]) for i in range(len(tokens) - 1)),
                key=lambda p: self.ranks.get(p, float("inf")),
            )
            if best_pair not in self.ranks:
                break
            tokens = list(merge_word(tuple(tokens), best_pair))
        return [self.bytes_to_id[t] for t in tokens]

    def encode(self, text: str) -> list[int]:
        ids: list[int] = []
        # 1. 最长优先切出特殊词元
        parts = self._special_re.split(text) if self._special_re else [text]
        for part in parts:
            if not part:
                continue
            if part in self.special_tokens:
                ids.append(self.bytes_to_id[part.encode("utf-8")])
                continue
            # 2. 对普通文本复用与训练一致的 GPT-2 正则预分词
            for m in GPT2_PAT.finditer(part):
                raw = m.group(0).encode("utf-8")
                if raw not in self._cache:
                    self._cache[raw] = self._encode_word_naive(raw)
                ids.extend(self._cache[raw])
        return ids
```

### 2. Encode 提速：短块缓存 + 双向链表与最小堆

- **短词块**：英文常见短词长度通常不到 10，紧凑数组 $O(L^2)$ 反而因缓存局部性极快（`tiktoken` 即采用此法）；工程上还会缓存**单个预分词短块**（如 `the`、`world`，而非整段话）的编码结果。
- **超长预分词块（无空格长中文 / 超长 URL）**：长度上千时 $O(L^2)$ 会明显卡顿。此时把词元串成**双向链表**，将候选相邻对按 `rank` 放入**最小堆**：
  - 每次弹出堆顶最小 `rank`，$O(1)$ 修改链表指针原位合并，仅将新产生的最多两条左右边界压回堆；
  - 弹出旧记录时若发现节点已失效（如 `#2 w` 已被并入 `#1 ow`），直接丢弃；
  - 总复杂度降至 **$O(L \log L)$**。

![双向链表 + 最小堆实现 O(L log L) 编码](../image/bpe_cs336/16_encode_dll_minheap.png)

#### Python 核心代码：超长预分词块的双向链表 + 最小堆 $O(L \log L)$

```python
import heapq

def encode_word_dll_heap(
    word_bytes: bytes,
    ranks: dict[tuple[bytes, bytes], int],
    bytes_to_id: dict[bytes, int],
) -> list[int]:
    """用数组模拟双向链表 + 最小堆，处理超长无空格中文/URL 降至 O(L log L)"""
    tokens = [bytes([b]) for b in word_bytes]
    n = len(tokens)
    if n <= 1:
        return [bytes_to_id[t] for t in tokens]

    prev_idx = list(range(-1, n - 1))
    next_idx = list(range(1, n)) + [-1]
    alive = [True] * n

    # 堆元素：(rank, 左节点索引, 右节点索引, 预期左词元, 预期右词元)
    heap: list[tuple[int, int, int, bytes, bytes]] = []
    for i in range(n - 1):
        r = ranks.get((tokens[i], tokens[i + 1]))
        if r is not None:
            heapq.heappush(heap, (r, i, i + 1, tokens[i], tokens[i + 1]))

    while heap:
        _, left, right, exp_l, exp_r = heapq.heappop(heap)
        # 惰性校验：任一节点失效、不再相邻或内容已变（如 #2 w 已并入 #1 ow），直接丢弃
        if not (alive[left] and alive[right]) or next_idx[left] != right:
            continue
        if tokens[left] != exp_l or tokens[right] != exp_r:
            continue

        # O(1) 原位合并：结果保留在 left，摘除 right
        tokens[left] = tokens[left] + tokens[right]
        alive[right] = False
        nxt = next_idx[right]
        next_idx[left] = nxt
        if nxt != -1:
            prev_idx[nxt] = left

        # 最多只压入新产生的左边界 (prev, left) 和右边界 (left, nxt)
        prv = prev_idx[left]
        if prv != -1:
            r = ranks.get((tokens[prv], tokens[left]))
            if r is not None:
                heapq.heappush(heap, (r, prv, left, tokens[prv], tokens[left]))
        if nxt != -1:
            r = ranks.get((tokens[left], tokens[nxt]))
            if r is not None:
                heapq.heappush(heap, (r, left, nxt, tokens[left], tokens[nxt]))

    # 沿链表收集最终存活节点
    out, cur = [], 0
    while cur != -1:
        out.append(bytes_to_id[tokens[cur]])
        cur = next_idx[cur]
    return out
```

### 3. Decode（解码）与截断容错

解码非常直接：按整数 ID 序列逐个查 `vocab` 取回字节块 → 拼成完整字节流 → UTF-8 解码为字符串。

```python
def decode(ids: list[int], vocab: dict[int, bytes]) -> str:
    raw_bytes = b"".join(vocab[token_id] for token_id in ids)
    # 中文/Emoji 跨 3~4 字节，若生成中途截断，errors="replace" 用 U+FFFD 占位防止崩溃
    return raw_bytes.decode("utf-8", errors="replace")
```

![Decode 流程及 errors="replace" 防止多字节截断崩溃](../image/bpe_cs336/17_decode_utf8_replace.png)

---

## 七、进阶：自定义词元匹配规则与嵌入向量预热

> 对应视频：`13:45 - 19:08`

如果想让 `lowest` 或工具调用标记 `<tool_call>` 只占 **1 个词元**，仅仅写进 `vocab` 是不够的——词表只定义“找到后对应几号 ID”，还需要完成**匹配规则、向量扩容初始化、冻结预热**三件事。

### 1. 给分词器配置匹配规则

- **特殊功能标记（如 `<tool_call>`）**：注册为特殊词元，从左往右**最长优先**整串匹配（原占 13 字节，现只占 1 个编号 `263`），两侧文本走原 BPE 流程。
- **普通单词（如 `lowest`）**：绝不能见到子串就切！否则 `slowest` 会被拦腰截断成 `s` + `lowest`。必须约束**大小写一致 + 完整单词边界**（左右紧挨字母、数字、下划线时跳过；遇到空格和感叹号才命中，且完整保留两边字符）。

![自定义普通词匹配成功：保留两侧空格与标点，不误切 slowest](../image/bpe_cs336/18_custom_token_matching.png)

#### Python 核心代码：自定义普通词的“整词边界”匹配规则

```python
import re

# 负向环视：确保 lowest 左右不紧挨字母、数字或下划线，且保留两边空格与标点
WHOLE_WORD_LOWEST = re.compile(r"(?<![A-Za-z0-9_])(lowest)(?![A-Za-z0-9_])")

print(WHOLE_WORD_LOWEST.split("slowest"))   # ['slowest'] —— 跳过，不破坏原词
print(WHOLE_WORD_LOWEST.split(" lowest!"))  # [' ', 'lowest', '!'] —— 精准命中，保留两侧字符
```

### 2. Embedding 表扩容与平均初始化

新词分配了编号 `264`，模型旧词向量表里根本没有第 `264` 行：
1. **扩容权重表**：输入 Embedding 表加一行；若要模型能生成该词，输出层（LM Head）也需加一行（权重共享时两边共用同一行）。
2. **语义均值初始化**：
   - **普通词（`lowest`）**：趁加词前先用旧分词器切分，得到 `low (260)` 和 `est (258)`，将两行旧向量逐列求平均填入新行：

$$E[264] = \frac{E[260] + E[258]}{2}$$

   - **特殊标记（`<tool_call>`）**：直接平均尖括号等符号语义太弱，可用一句**描述该标记用途的短语**，对其词元向量求平均初始化。

![Embedding 扩容与子词向量逐列求平均初始化](../image/bpe_cs336/19_embedding_resize_init.png)

### 3. 为什么平均初始化后还必须做“预热（Warmup）”？

对照实验非常直观：小模型此前见过 `...|min:lowest!` 这类记录。现在换一条未练过的验证前缀 `I|min:` 让模型填空：
- **仅初始化未预热**：模型把 **96.3%** 的概率给了旧写法 `low`（准备分两次写出 `low` + `est`），留给新词 `lowest` 的概率只有 **3.2%**！
- **原因**：平均初始化只是给新向量找了个合理起点，模型从未在上下文中练过“直接写出 `264`”，也没练过“读入单个 `264` 后该接什么”。

![仅初始化未预热：模型 96.3% 仍倾向旧写法 low，仅 3.2% 选新词 lowest](../image/bpe_cs336/20_before_warmup_prob.png)

### 4. 向量预热的四步标准流程

1. **重新编码训练数据**：用**新分词器**重新编码含新词的样本（确保冒号与感叹号之间只剩单个 ID `264`）。
2. **冻结模型主体与旧词向量**：**只把新加的第 `264` 行交给优化器**（若输入输出未共享权重，则把两边新行都交给优化器），防止初期大梯度破坏已有能力。
3. **在同一句话里同时训练“写”与“读”**：
   - **写位置**：读到 `:` 时，目标标签是 `264`（`lowest`），必须保留标签参与 Loss 计算，教模型何时主动输出；
   - **读位置**：右移一格喂入 `lowest`，预测后面的 `!`，逼迫模型学会读取并理解新向量；
   - *注：若是工具调用标记，训练集需同时包含“该调用”与“直接回答”两类样本。*

![预热第 3 步：在同一句话里同时练习写（: -> lowest）和读（lowest -> !）](../image/bpe_cs336/21_warmup_training_loop.png)

#### Python 核心代码（PyTorch）：扩容均值初始化 + 冻结主体做新词向量预热

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

def resize_and_init_new_token(
    embedding: nn.Embedding,
    old_subword_ids: list[int],  # 例如旧分词器切出的 [260 ("low"), 258 ("est")]
) -> tuple[nn.Embedding, int]:
    """扩容词向量表，并用旧子词向量的平均值初始化新行"""
    old_num, dim = embedding.weight.shape
    new_emb = nn.Embedding(old_num + 1, dim, device=embedding.weight.device, dtype=embedding.weight.dtype)
    with torch.no_grad():
        new_emb.weight[:old_num].copy_(embedding.weight)
        # E[264] = (E[260] + E[258]) / 2
        new_emb.weight[old_num].copy_(embedding.weight[old_subword_ids].mean(dim=0))
    return new_emb, old_num  # 返回新表与新词元 ID (264)

def warmup_new_token(model: nn.Module, new_token_id: int, reencoded_batches: list[torch.Tensor], steps: int = 40):
    """冻结模型主体与旧词向量，仅通过新分词器重编码后的样本预热新词行"""
    # 1. 冻结全模型参数，只放开 Embedding 权重
    for p in model.parameters():
        p.requires_grad = False
    emb_weight = model.token_embedding.weight
    emb_weight.requires_grad = True

    # 2. 注册梯度钩子：把旧词向量 (0..new_token_id-1) 的梯度全部清零，只更新新词这一行
    def mask_old_rows(grad: torch.Tensor) -> torch.Tensor:
        masked = grad.clone()
        masked[:new_token_id] = 0
        return masked

    hook = emb_weight.register_hook(mask_old_rows)
    optimizer = torch.optim.AdamW([emb_weight], lr=1e-2)

    # 3. 常规 Next-Token Prediction：同一条样本里同时训练“写 (: -> lowest)”和“读 (lowest -> !)”
    model.train()
    for step in range(steps):
        batch = reencoded_batches[step % len(reencoded_batches)]  # shape: [B, T]
        logits = model(batch[:, :-1])                             # 预测下一词元
        loss = F.cross_entropy(
            logits.reshape(-1, logits.size(-1)),
            batch[:, 1:].reshape(-1),                             # 保留 new_token_id 参与 Loss 计算
        )
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

    hook.remove()
```

4. **新旧双样本验收**：
   - 仅用单层模型单独更新第 `264` 行 **40 步**，再次测试验证前缀 `I|min:`：
     - **主动写出 `lowest`**：`3.2%` → **`91.8%`**
     - **读入 `lowest` 后接写 `!`**：`22.3%` → **`88.7%`**
   - **检验旧能力退化**：同时用**不含新词的旧句子**测一遍平均 Loss（实验中旧句子平均 Loss 仅略微升高），结合验证集效果决定何时停止预热、以及是否放开全参微调。

![预热第 4 步验收：写出 lowest 升至 91.8%，读后接 ! 升至 88.7%](../image/bpe_cs336/22_after_warmup_results.png)

> **核心结论**：**初始化**解决的是“从哪儿开始”，**预热**解决的是“在什么上下文里怎么读写这个新词”。

![总结：初始化给出起点 -> 预热训练上下文读写](../image/bpe_cs336/23_warmup_summary.png)

---

## 八、CS336 作业一 & 面试避坑速查表

| 模块 | 高频踩坑点 | 正确实现规范 |
| :--- | :--- | :--- |
| **词表初始化** | 遗漏字节或特殊词元 | 初始包含 `0~255` 单字节 + `special_tokens`，彻底杜绝 `<UNK>` |
| **预分词** | 训练与推理正则不一致 | 必须共用完全相同的预分词规则；先按特殊词元分割，禁止跨界合并 |
| **平局打破** | 频次相同时随机选择 | CS336 规定：**选字节字典序更大的 Pair**（如 `s+t > e+s`） |
| **训练优化** | 朴素版 $O(MWL)$ 超时 | 倒排索引局部增量更新 + 惰性删除最大堆 + `<|endoftext|>` 边界对齐多进程 |
| **推理 Encode** | 误按频次合并 | **严禁看频次**，严格按 `merges` 的 **Rank 从小到大**合并；特殊词元**最长优先** |
| **长文本 Encode** | 长中文/长 URL 触发 $O(L^2)$ 卡顿 | 短词块加缓存；超长词块改用**双向链表 + 最小堆**降至 $O(L \log L)$ |
| **解码 Decode** | 多字节截断报 `UnicodeDecodeError` | 解码务必加 `errors="replace"`，以 `U+FFFD` 安全占位 |
| **词表扩容** | 只改 `vocab` 没配规则或没预热 | 配整词/最长匹配规则 → 扩容输入/输出 Embedding → 旧子词均值初始化 → 冻结主体读写双位置预热 → 检查旧句 Loss |

---

## 附：视频分段速查导航

| 时间段 | 章节主题 | 直达链接 |
| :--- | :--- | :--- |
| `00:00 - 01:34` | 开场：大模型怎么读懂文字？ | [跳转 00:00](https://www.bilibili.com/video/BV184UUzfEKY/?t=0) |
| `01:34 - 04:38` | 预处理与预分词：先切块，再建词频表 | [跳转 01:34](https://www.bilibili.com/video/BV184UUzfEKY/?t=94) |
| `04:38 - 06:36` | 手算一遍 BPE：高频合并与字典序平局 | [跳转 04:38](https://www.bilibili.com/video/BV184UUzfEKY/?t=278) |
| `06:36 - 07:41` | 朴素实现的两大瓶颈 | [跳转 06:36](https://www.bilibili.com/video/BV184UUzfEKY/?t=396) |
| `07:41 - 10:32` | 快速训练三板斧：倒排索引、惰性堆与并行分块 | [跳转 07:41](https://www.bilibili.com/video/BV184UUzfEKY/?t=461) |
| `10:32 - 13:45` | 推理阶段：Encode 与 Decode 怎么做？ | [跳转 10:32](https://www.bilibili.com/video/BV184UUzfEKY/?t=632) |
| `13:45 - 19:08` | 自定义词元的匹配规则与嵌入向量预热 | [跳转 13:45](https://www.bilibili.com/video/BV184UUzfEKY/?t=825) |
| `19:08 - 19:23` | 结语：从文本到词元，再回到文本 | [跳转 19:08](https://www.bilibili.com/video/BV184UUzfEKY/?t=1148) |
