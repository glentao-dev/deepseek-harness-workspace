# 本地大模型接入 DSH（LM Studio + gemma-4-12b-it-qat）

一台 RX 9070 16GB 的机器上跑本地模型，并在 DeepSeek Harness 里直接当对话模型用。
下面的数字都是本机实测，不是估算。

## 1. 现在有什么

| 项 | 值 |
| --- | --- |
| 模型 | `gemma-4-12b-it-qat`（12B，QAT Q4_0，7.15GB，支持图像输入） |
| 推理后端 | LM Studio 0.4.26，OpenAI 兼容服务 `http://127.0.0.1:1234/v1` |
| 加载参数 | 上下文 32768、全量 GPU 卸载、KV cache 量化后放显存 |
| 实测速度 | **约 59 tok/s**（修复前 20.1 tok/s） |
| 显存占用 | dedicated 9.86GB / shared 1.12GB（不再溢出到内存） |
| DSH 侧 | profile `local`（GUI，端口 9611）、`local-cli`（命令行） |

## 2. 三个入口

**A. 桌面快捷方式「DSH 本地模型」** —— 双击即可：自动确认 LM Studio 服务在线 →
后台起 GUI（9611）→ 打开浏览器。已经在跑就直接复用。

**B. `启动本地GUI.cmd`**（本目录）—— 和快捷方式同一套逻辑，前台能看到日志。

**C. `命令行提问.cmd`** —— 不带 GUI，答案直接回到终端：

```
命令行提问.cmd "用中文一句话解释什么是 MoE"
```

## 3. 为什么是这个模型 / 这组参数

- 16GB 显存里，12B Q4 权重约 5.7GB，KV cache 才是吃显存的大头。
- 原配置 `contextLength 65536 + offloadRatio 0.75` 让 LM Studio 估算
  「模型 5.68GB + 上下文 8.58GB = 14.26GB」越过 16GB 上限，
  于是有 2.6GB 溢出到系统内存 → 速度掉到 20 tok/s、内存常年 80%+。
- 改成 `contextLength 32768 + offloadRatio 1.0`（`lms load -c 32768 --gpu max`）后
  全部装进显存，速度 3 倍。
- DSH 侧 `contextWindow 32768 / maxTokens 4096`，按 billion-context 的算窗口公式，
  有效窗口 = 32768 − 4096 = **28672 token**；dsh-base 的基础载荷约 9.5k，
  留给对话 + 工具结果约 19k。

## 4. 配置文件位置（改之前先备份）

- LM Studio 加载参数：
  `C:\Users\taole\.lmstudio\.internal\user-concrete-model-default-config\google\gemma-4-12B-it-qat-q4_0-gguf\gemma-4-12b-it-qat-q4_0.gguf.json`
  （已备份 `.bak-20261018`；改完 `lms unload --all` 再发一次请求即可验证是否生效）
- DSH GUI 档案：`C:\Users\taole\.dsh\profiles\local\cordis.patch.yml`
- DSH 命令行档案：`C:\Users\taole\.dsh\profiles\local-cli\`（patch 与 local 相同）
- 启动脚本：本目录 `start-gui.ps1` / `ask-local.ps1`

## 5. 反复踩过的坑（改配置时注意）

1. `dsh --profile local web` 会报 `too many arguments` —— web app 收 0 个位置参数，
   正确写法是 `dsh --profile local --port 9611 --no-open`。
2. 一个 profile 同时挂 `dsh-headless` 和 `dsh-web-app` 时，**web 总是默认 app**，
   `--json` 之类的 headless 选项会报 unknown option。所以要命令行用，必须单独一个
   只挂 headless 的 profile（`local-cli`）。
3. PowerShell 的 `Set-Content -Encoding UTF8` 会给 `.json` / `.yml` 写 BOM，
   dsh 读档案时报 `SyntaxError: Unexpected token '﻿'`；用
   `[System.IO.File]::WriteAllText($p,$t,(New-Object System.Text.UTF8Encoding($false)))`。
4. `.ps1` 里带中文，必须存成 **UTF-8 with BOM**，否则 `powershell.exe` 按 GBK 读会
   满屏语法错误。
5. 本机 shell 继承了 `DSH_PROFILE=desktop` 等变量，跑别的 profile 前要先
   `Remove-Item env:DSH_PROFILE,...`，启动脚本里已经处理。
6. 往 LM Studio 发中文，`ConvertTo-Json` 直接传会变问号，要用
   `[Text.Encoding]::UTF8.GetBytes($json)` + `ContentType 'application/json; charset=utf-8'`。

## 6. 已知限制

- 12B 模型对**工具输出的读数不够可靠**：实测让它统计 `.md` 行数，真实 82 行它报 70 行。
  涉及精确数字/长文件的任务要人工复核，或改用云端模型。
- 有效窗口 28.7k，GUI 里聊太久会被截断，长任务建议新开会话。
- 关闭思考链的方式是 `reasoningEfforts` 全部映射到 `none`，本档已配好。

## 7. 排障

```
# LM Studio 服务活着吗
curl http://127.0.0.1:1234/v1/models

# 模型当前加载状态 / 上下文长度
& 'C:\Program Files\AMD\AI_Bundle\LMStudio\resources\app\.webpack\lms.exe' ps

# 想立刻回到 GPU 全量 + 32k
lms unload --all
lms load gemma-4-12b-it-qat -c 32768 --gpu max -y
```

GUI 起不来，看日志：`%LOCALAPPDATA%\dsh-local-ai\gui.log`。

## 8. 速度基准与逐模型调参（2026-10-18 实测）

两个模型**从不并存**（LM Studio 是 `unloadPreviousJITModelOnLoad: true`，切一个就卸另一个），
所以每个模型都可以按「独占整张 16GB 卡」来调，不必互相让路。

### 8.1 各自的最优参数（已写入模型默认配置）

| | gemma-4-12b-it-qat | glm-4.6v-flash |
| --- | --- | --- |
| 权重 | 7.15 GB | 7.95 GB |
| contextLength | **65536** | **65536** |
| GPU 卸载 | `offloadRatio 1`（全量） | `offloadRatio 1`（全量） |
| KV 缓存 | q8（`useFp16ForKVCache false`）+ 放显存 | 同左 |
| Flash Attention | 开 | 开 |
| 物理批 / 评估批 | **2048 / 4096** | **2048 / 4096** |
| CPU 线程池 | 6 | 默认 |
| 实测显存 | 11.8 GB（+共享 1.5） | 13.2 GB（+共享 0.7） |
| **解码** | **61.5 tok/s**（32k 时 62.9） | **73.0 tok/s**（32k 时 74.0） |
| **预填充** | **1,948 tok/s** | **2,734 tok/s** |

**为什么从 32k 又提到 64k**：不是为速度，是为了不出 400。DSH 按自己声明的
`contextWindow` 做预压缩，而 desktop 档案光是系统提示 + 37 个插件就要 **53,149 token**，
声明低于这个数就永远装不下、每轮失败（见第 9 节）。64k 的代价很小：解码 −2%、预填充不变、
显存 +0.7~1.0GB，仍在 16GB 内。若只用 `--profile local`（载荷约 10k），32k 一样够用且略快。

配置位置：`~/.lmstudio/.internal/user-concrete-model-default-config/<发布者>/<模型>/<文件>.gguf.json`，
key 形如 `llm.load.llama.physicalBatchSize`。改完 `lms unload --all`，下次请求 JIT 自动按新配置加载。

### 8.2 批大小是真的能提速（逐档实测）

glm-4.6v-flash，同一段 9,816 token 提示：

| physical / eval batch | 预填充 tok/s | 解码 tok/s | 显存 |
| --- | --- | --- | --- |
| 默认（512 / 2048） | 2,543 | 74.0 | 12,212 MB |
| 1024 / 2048 | 2,653 | 74.4 | — |
| **2048 / 4096** | **2,750** | **74.0** | **12,212 MB** |
| 4096 / 8192 | 2,750 | 74.0 | 12,697 MB（白占） |

gemma 同档（2048/4096）：预填充 1,860 → **1,941**，解码 61.9 → 62.9。
**收益全在预填充（首字延迟），解码几乎不动** —— 这符合「解码是带宽瓶颈、预填充是算力瓶颈」的理论。
2048/4096 是拐点，再往上只多吃显存。

### 8.3 已经做掉的提速项

1. **模型常驻显存**：`~/.lmstudio/settings.json` 里 `developer.jitModelTTL.enabled` 改成 `false`
   （备份 `settings.json.bak-20261018-ttl`）。`lms ps` 的 TTL 列变空即生效，省掉每次空闲后 6~7 秒冷加载。
2. **glm 降配**：`contextLength 131072 → 32768`、`useFp16ForKVCache true → false`（备份 `.bak-20261018`），
   显存 15,056 → 12,212 MB；后来为兼容 desktop 档案的载荷，又把两个模型统一调到 65536（见第 9 节）。
3. **批大小 2048/4096**（见 8.2）。

### 8.4 试过但不划算 / 做不到的

- **KV 缓存再量化到 Q4**：本版 LM Studio 不认 `llm.load.llama.kCacheQuantizationType` /
  `vCacheQuantizationType`（写成 `Q4_0` / `q4_0` 都被静默忽略，显存占用一字不变），
  只能用 `useFp16ForKVCache` 的 fp16 / q8 两档。所以 KV 已经是最省的可行档。
- **Vulkan 后端**：解码 63.9 tok/s（+7%），但预填充 719 tok/s（**−63%**），已回退 ROCm 2.60.0。
- **上下文降到 16k**：62.4 tok/s，只快 5%，不值。
- **MTP 投机解码**：`--speculative-draft-mtp` 报
  `MTP speculative decoding requires a GGUF model with a bundled supported MTP head`，gemma 没有。

**结论**：61.5 / 73.0 tok/s 对 16GB 卡上的 12B Q4 已是 llama.cpp + ROCm 的正常水平（约 60% 带宽利用率），
参数层面榨干了。提示缓存也确认生效（同一长提示第二次 0.14s，等效 44,000 tok/s），
所以 7,205 token 的工具定义**每个会话只付一次**。

### 8.5 还想更快就只剩换算法

- 换 4B 级模型（约 150 tok/s，质量下降）
- 挂同词表小模型做投机解码：UI 的 Speculative Decoding 面板，或
  `lms load <主模型> --speculative-draft-simple --speculative-draft-model <小模型>`，理论 1.5~2 倍。
  需要额外下载一个同词表的小 GGUF（gemma 系可用 270M/1B），这一步要下模型，得你点头。

### 8.6 换模型

```
lms ps                                   # 看当前谁在显存里
lms unload --all
lms load glm-4.6v-flash -c 65536 --gpu max -y
```

或直接在 LM Studio / DSH GUI 里选模型，切过去会自动按各自配置加载。

---

## 9. 故障记录：`400 exceed_context_size_error`

**现象**（2026-10-18，desktop 档案的 GUI 里选本地 gemma 提问）：

```
Engine protocol predict request returned 400:
{"error":{"code":400,"message":"request (39699 tokens) exceeds the available
 context size (32768 tokens), try increasing it","n_ctx":32768},
 "n_prompt_tokens":39699}
```

**根因：两边声明不一致，而不是模型坏了。**

| 谁 | 认为的窗口 |
| --- | --- |
| DSH desktop 档案 `cordis.patch.yml` | `contextWindow: 65536` |
| LM Studio 实际加载的 `n_ctx` | **32768**（我上一步为了提速把它压到了 32k） |

DSH 是**按自己声明的 contextWindow 做预压缩**的：它以为有 64k，于是把 39,699 token 的请求发出去了；
LM Studio 只有 32k，直接 400。而且这个档案光是系统提示 + 37 个插件就要 53,149 token，
所以「把声明调小」这条路走不通 —— 只能把 LM Studio 抬到 ≥ 声明的值。

**修法（已落地）**：

1. LM Studio 两个模型的 `contextLength` 都设成 **65536** 并持久化（备份 `.bak-20261018`）。
   实测 64k 装得下：gemma dedicated 11.8GB + shared 1.5GB，glm 13.2GB + 0.7GB。
2. desktop 档案里 glm 的 `contextWindow 98304 → 65536`、`maxTokens 32768 → 8192`
   （98304 装不进 16GB；32768 会把有效窗口压到 49152 < 载荷 53149，反而必挂）。
   **注意：desktop 档案由 Electron 应用独占，改完要重启 DSH 桌面端才生效。**
3. `--profile local` / `local-cli` 保持 `contextWindow 32768`：载荷只有约 10k，
   32k 够用，而且压缩更早、每轮更快（这是刻意的，不是漏改）。

**验证**：直接给 LM Studio 发 33,020 token 和 39,620 token 的请求，都返回 200（后者 8.7s，命中缓存）。

**记牢这条规则**：`LM Studio 的 n_ctx ≥ DSH profile 里声明的 contextWindow`，
否则一律 `400 exceed_context_size_error`；反方向（n_ctx 更大）是安全的，只是浪费显存。

---

## 10. 故障记录：`已达到输出 token 上限，回答被截断`

**现象**：400 修好之后，同一句话连跑两次都被截断：

> ⚠️ 已达到输出 token 上限　回答被截断，已有输出保留在对话中。发送「继续」可让模型接着输出。

**根因：`maxTokens` 是「单次请求的输出上限」，和上下文窗口是两件事。**
desktop 档案里 gemma 的 `maxTokens: 4096` —— 模型写到 4096 个 token 就被硬切断，
不是它没本事写完。12B 模型写一份清单/报表很容易超过 4k token。

**关键发现：gemma 的 KV 便宜得离谱。** 同一张 16GB 卡上实测：

| gemma 上下文 | dedicated 显存 |
| --- | --- |
| 32k | 11.1 GB |
| 64k | 11.8 GB |
| 96k | 12.4 GB |
| 128k | 13.0 GB |

16k→32k 的记忆几乎不要钱（滑窗注意力）。**所以「给输出腾额度」的正确做法不是压缩上文，
而是把窗口开到远大于「载荷 + 输出额度」。** glm 没这么便宜（96k 就到 14.5GB，太紧），保持 64k。

**修法（已落地）**：

| 档案 | 模型 | contextWindow | maxTokens | 有效窗口 | 载荷 | 余量 |
| --- | --- | --- | --- | --- | --- | --- |
| desktop | gemma | **98304** | **16384** | 81920 | 53149 | 28.7k |
| desktop | glm | 65536 | 8192 | 57344 | 53149 | 4.2k |
| local / local-cli | gemma | **65536** | **16384** | 49152 | ~10k | 39k |

**验证（不是看配置，是真跑）**：让 gemma 从 1 数到 2500，`max_tokens: 16384`：

```
finish_reason=stop   completion_tokens=11393   199.6s   57.1 tok/s
```

一次不间断输出 **11,393 token**，正常收尾 —— 以前 4,096 就断。代价是 16k 输出要 4~5 分钟，
但至少「一次出成果」而不是断在中间靠「继续」接力。

**一句实话**：desktop 档案那 53,149 token 是固定的（系统提示 + 37 个插件），
`bili` 能压的只有对话历史，压不动这部分。所以本地模型在 desktop 里永远只有 28.7k 干活空间；
要更宽裕、更快，还是 `dsh --profile local`（9611）那条路 —— 它在同样 16k 输出额度下还有 39k 余量。

---

## 11. 看每次输出的速度（tok/s）

DSH 本身只报「用时 42 秒」，不报 tok/s。这里做了两层，加起来才是完整的：

### 11.1 逐次请求：`speed-proxy` 面板（推荐看这个）

在 LM Studio 前面插了一层测速代理 `speed-proxy.mjs`（无依赖，Node 20+）：

```
DSH → http://127.0.0.1:1235/v1  →(代理转发并计时)→  http://127.0.0.1:1234/v1  LM Studio
```

- 面板：<http://127.0.0.1:1235/speed>（2 秒自动刷新，最新的在最上面）
- 快捷方式：双击 `查看输出速度.cmd`
- 日志：`%LOCALAPPDATA%\dsh-local-ai\speed.log`
- 字段：时间 / 模型 / 输出 token 数 / 生成耗时 / **tok/s** / 首字延迟 / 整轮耗时

**为什么按 SSE 事件数 token**：llama.cpp 每个 token 就是一条 `data:` 事件，数事件≈数 token；
非流式请求则直接用 `usage.completion_tokens`。

实测两行（真跑出来的）：

```
[17:20:01] gemma-4-12b-it-qat  输出 50 tok / 0.82s = 60.9 tok/s  (首字 0.44s, 整轮 1.26s)
[17:20:43] gemma-4-12b-it-qat  输出  6 tok / 0.13s = 46.5 tok/s  (首字 4.97s, 整轮 5.10s)
```

第二行说明一件事：**短回复的 tok/s 没有参考价值**（只生成 6 个 token，启动开销还没摊平），
要看 100 token 以上的那些行。首字 4.97s 是 DSH 第一次请求（带工具定义预填充），不是模型慢。

**依赖**：`local` / `local-cli` 两个档案的 `baseURL` 现在指向 **1235**。
`start-gui.ps1` 和 `ask-local.ps1` 都会先确认代理在线再干活，代理挂了就自动拉起。

### 11.2 会话累计：GUI 里的原生统计

顺手把 desktop 档案里那两件 DSH 插件接到了 `local` 档案（软链接到 desktop 的 `node_modules`，不复制）：

| 插件 | 作用 |
| --- | --- |
| `dsh-context` 0.68.0 | 侧栏「耗时统计」：活跃时长 / 模型等待(TTFT) / 模型生成 / **输出速度 TPS**、token 与缓存命中 |
| `dsh-cost-meter` 1.8.20 | 底栏费用与会话 token 汇总（本地模型显示 ¥0 / 未定价用量） |

`dsh-context` 的 TPS 口径是**会话累计**（累计解码 tokens ÷ 累计解码时长），
和逐次请求的代理面板互补：一个看「这次多快」，一个看「整体有没有退化」。

desktop 档案本来就有这两个插件，所以那边不用再改；它现在仍直连 1234（不走代理），速度看原生 TPS 即可。

### 11.3 想核对数字

```
curl -s http://127.0.0.1:1235/speed.json      # 机器可读的最近 100 条
type %LOCALAPPDATA%\dsh-local-ai\speed.log    # 纯文本流水
```
