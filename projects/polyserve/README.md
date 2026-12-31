# PolyServe

一个用 Python 标准库编写的本地多模型加载器：**单一 OpenAI 兼容入口**，按需加载、独占驻留、空闲卸载，同时管理多种推理后端。

在本机（Windows 11 / AMD Ryzen 7 9700X / 32 GB RAM / AMD Radeon RX 9070 16 GB）上实测通过：

| 模型 | 后端 | 上下文 | 状态 |
|---|---|---:|---|
| `qwen4-35b-a3b-compact`（Strata Qwen4） | 复用 Strata 原生引擎与权重 | 262,144 | ✅ 可加载、可流式对话 |
| `inkling-2-mini-sq-10`（Strata Inkling） | 复用 Strata 原生引擎与权重 | 131,072 | ✅ 可加载、可流式对话、支持图片 |
| `zhenyi-mingli-27b`（真一 ZHENYI v0.1.0） | llama.cpp Vulkan，GGUF Q3_K_M | 16,384 | ✅ 已从 BF16 转换并量化，可对话 |
| `daoti-v53`（DaoTi 道体） | 独立 Python venv，卦象符号推理 | 4,096 | ✅ 可运行（非聊天 LLM） |

> 真一 27B：官方 Release 54 个附件（51.78 GB，SHA-256 全部校验）→ 合并版 BF16 → GGUF BF16（53.8 GB 写入）→ `Q3_K_M`（12.58 GB，4.02 bpw），可在 16 GB 显存上运行。  
> DaoTi：公开权重实际加载 4,423,024 个参数；**文本 token 为随机占位，只有卦象符号推理是真实的**，详见下文。

## 功能

- `GET /v1/models`、`POST /v1/chat/completions`、`POST /v1/completions`、`POST /v1/embeddings`（OpenAI 兼容，支持 `stream:true` SSE 透传）
- **独占式按需加载**：同一时刻只驻留一个后端；请求另一个模型时先等待在途请求排空，再停旧启新
- **空闲卸载**：默认 300 秒无请求自动释放显存（`ttl_s` 可调）
- `POST /admin/load` / `POST /admin/unload` / `GET /admin/status` / `GET /healthz`
- 后端类型：`llama`（llama.cpp llama-server）、`strata`（复用 Strata host/engine）、`daoti`（符号模型 worker）
- CLI：`serve / start / stop / status / models / doctor / load / unload / chat / bench / daoti`（Windows 下 `start` 可后台隐藏运行，写 PID 文件）
- 每个模型的引擎日志分文件写入 `logs/<model>.log`；`benchmarks/` 保存全部调优原始 JSON

## 架构

```
OpenAI 客户端 / DSH 的 lm.py / 其它 SDK
            │  http://127.0.0.1:8090
            ▼
      PolyServe HTTP (serve.py)
            │  ModelManager：独占 + TTL 空闲卸载
   ┌────────┼──────────────────────┐
   ▼        ▼                      ▼
 llama.cpp  Strata serve.server    DaoTi worker
 Vulkan0    + q4-lite / inkling    (venv, CPU)
 GGUF 模型  原生引擎与权重（E 盘）   卦象符号推理
```

- 设计借鉴了 [llama.cpp](https://github.com/ggml-org/llama.cpp) router（`--models-dir/--fit`）与 [llama-swap](https://github.com/mostlygeek/llama-swap)（按请求切换、TTL 卸载），以及 Strata 的“单模型独占、显存预留、按需唤醒”策略。
- 未引入第三方 Python 依赖，主程序只使用 Python 3.12 标准库。

## 实测结果（RX 9070 16 GB，默认无额外思考预算限制）

| 模型 | 加载耗时 | 解码速度（warm） | 长上下文预填 | 备注 |
|---|---:|---:|---|---|
| Qwen4-35B-A3B Compact | 34–37 s | 约 64–76 tok/s | 4k prompt TTFT 1.54 s（约 2585 tok/s） | `--prefill 4096` 比 8192 更快；262k 上下文 |
| Inkling-2-Mini SQ-10 | 12–13 s | 约 87–114 tok/s | 4k prompt TTFT 2.2–2.8 s；20k prompt TTFT 11.9 s（约 1700 tok/s） | 多轮 4k 上下文 97 tok/s |
| 真一 27B Q3_K_M | 9–15 s | 约 22–30 tok/s（预热后） | 8k prompt TTFT 约 5.7 s（约 1400 tok/s） | 16k 上下文最终配置；32k 上下文降至约 14–16 tok/s，故回退 16k |
| DaoTi V53 | 即时 | 每次约 2 s | — | 4.4M 参数；符号路径 64/64 |

关键调优记录（原始 JSON 在 [`benchmarks/`](benchmarks/)）：

- Qwen4：`prefill 8192` 实测长上下文预填 2300–2440 tok/s、解码 64–67 tok/s；`prefill 4096` 为 2585 tok/s、70–76 tok/s → **最终保留 4096**。
- 真一：去掉 `-ngl 99` 让 `--fit` 自动调层时，解码从约 30 降到 19–22 tok/s（为给桌面让 VRAM 卸载了层）；保留 `-ngl 99 --fit on --fit-target 3500 --fit-ctx 4096` 实测最快。`-c 8192 → 16384` 可通过且长对话更好；`32768` 使解码减半 → **最终 16384**。`--parallel 1` 未影响解码速度，最终未强制。
- 真一加载时 `n_gpu_layers=99` 会让 `--fit` 打印 “failed to fit ... abort”，实测该组合仍比 fit 真生效（不指定 ngl）更快；这是实测取舍。
- Inkling：保留原生的 `--vram-experts-gb 8.06`、`--max-context 131072`、`--vision-reader cpu`；在 4k～20k prompt 下保持 1700–1830 tok/s 预填与 87–114 tok/s 解码。

## 快速开始

```powershell
# 1) 代码与目录
cd E:\PolyServe
# 2) 取 llama.cpp Windows Vulkan b13810 解压到 runtime\llama.cpp
#    https://github.com/ggml-org/llama.cpp/releases/download/b13810/llama-b13810-bin-win-vulkan-x64.zip
# 3) 准备模型：models\**\*.gguf（真一按 docs 里转换/量化流程）
# 4) 编辑 config\models.json 中的路径
polyserve doctor
polyserve start            # 后台启动 http://127.0.0.1:8090
polyserve status
polyserve chat --model zhenyi-mingli-27b --stream "乾造，四柱为甲子 甲戌 戊寅 庚申。请分析事业。"
```

### Strata 引擎与 Qwen4/Inkling 复用

PolyServe **不重新实现** Strata 的专有推理内核：把本机已合法安装的 `components\` 复制到 `E:\PolyServe\runtime\strata-components\`，用其 Control 的 Python 宿主 `python -m serve.server --engine strata --config <backend>.json` 启动原生引擎，模型文件路径由 `config/backend-qwen4.json` / `config/backend-inkling.json` 指向 E 盘。

- 实测：Qwen4 与 Inkling 在只有 E 盘组件与权重（C 盘 Strata 原目录已删除）时都能正常加载与对话。
- **Qwen4 注意点**：原生引擎会从 `%LOCALAPPDATA%\Strata\Strata-data\models\qwen4-35b-a3b\Qwen4-35B-A3B-Compact.strata` 读取 Q4S experts 文件（即使 `--pack/--native` 都在 E 盘）。本机做法：把 `Qwen4-35B-A3B-Compact.strata` 放在 `E:\PolyServe\models\strata-data\models\qwen4-35b-a3b\`，并让 `%LOCALAPPDATA%\Strata\Strata-data` 是指向 `E:\PolyServe\models\strata-data` 的**目录联接**（0 占用；所有数据在 E 盘）。
- Strata 桌面程序、`AppData\Local\Strata` 的非联接内容、`Documents\Strata`、`Roaming\Strata`、`.strata`、`strata.cmd` 均已清理；旧开机启动项替换为 `E:\PolyServe\bin\polyserve-autostart.vbs`。运行 Qwen4 时宿主会重建 `procs/`、`runtime/` 两个仅含元数据的小目录（实测各 0 MB 级），无 Strata 二进制。
- 原生引擎、.strata 权重与 Strata 控制宿主**不包含在本仓库**，请自行从其合法来源获取；本仓库只包含 MIT 许可的 PolyServe 源码与配置模板。

### 真一 Mingli-AI 转换与量化（可复现）

```powershell
# 1) 下载 Release 54 个附件（自动校验 SHA-256，断点续传，镜像回退）
python tools\fetch_mingli.py --dest E:\PolyServe\models\zhenyi\assets --workers 6
# 2) 按官方 merged-manifest.json 合并分卷
python <Mingli-AI仓库>\scripts\reconstruct-model.py E:\PolyServe\models\zhenyi\assets E:\PolyServe\models\zhenyi\model
# 3) 用 llama.cpp b13810 的 convert_hf_to_gguf.py 转 BF16 GGUF（约 54 GB）
python convert_hf_to_gguf.py E:\PolyServe\models\zhenyi\model --outfile E:\PolyServe\models\zhenyi\gguf\zhenyi-27b-bf16.gguf --outtype bf16 --model-name zhenyi
# 4) 量化到 Q3_K_M（约 12.6 GB）
llama-quantize.exe zhenyi-27b-bf16.gguf zhenyi-27b-Q3_K_M.gguf Q3_K_M
```

### DaoTi 道体

`models/daoti/` 为 DaoTi V53 源码 + 权重 + 独立 CPU venv（torch 2.16 + gradio 6.34）。`polyserve chat --model daoti-v53` 或 `POST /daoti/predict` 会调用 `tools/daoti_worker.py`，以确定性 seed 加载 `.pt` 并输出：卦象、八宫、六亲、六神、干支、旺相、动爻、相干性；原始 demo/app 仍可用 `polyserve daoti [--app]` 启动。

**重要限制（实测）**：公开权重的中文文本 token 在官方 demo/app 中由 `torch.randint` 随机生成，5 个不同中文问题输出完全一致；只有“给定卦象 → 结构化符号输出”是真实可复现的（64/64）。因此它是卦象符号模型，不是自然语言算命聊天模型。

## 配置文件

`config/models.json` 结构：

```json
{
  "server": {"host": "127.0.0.1", "port": 8090, "max_loaded": 1, "idle_ttl_s": 300},
  "models": {
    "<id>": {"backend": "llama|strata|daoti", "port": 8091, "context_length": 16384, "ttl_s": 300, "args": ["..."]}
  }
}
```

所有路径支持 `${ROOT}` 占位符（自动展开为 `E:\PolyServe`）。`polyserve doctor` 会检查 llama-server、GPU（Vulkan0 RX 9070）、内存与各模型文件。

## 局限

- 仅支持已配置的后端类型；新模型需在 `config/models.json` 增加条目（GGUF 架构需 llama.cpp 支持）。
- Strata 复用依赖 Windows + 该 RX 9070 构建的组件副本；其它平台/显卡需替换对应引擎包。
- 单模型独占（`max_loaded=1`）；同时服务多模型需要多份进程/显存。
- 真一 27B 的 Q3_K_M 在 16 GB 显存 + 16k 上下文下可运行，但首轮请求可能因预热较慢（实测 13.6 tok/s），预热后约 22–30 tok/s；32k 上下文可加载但明显变慢。
- Ziwei-llama-7B 未公开权重（官方仓库/Release/HF 均无），本项目未包含。

## 许可与致谢

- PolyServe 源码：MIT（见 `LICENSE`）。
- [llama.cpp](https://github.com/ggml-org/llama.cpp)（MIT）：GGUF 转换、Vulkan 推理、量化与 router 设计参考；[llama-swap](https://github.com/mostlygeek/llama-swap)（MIT）：按需切换/TTL 设计参考。
- [真一 Mingli-AI](https://github.com/ZHENYI-ORG/Mingli-AI)：模型权重及其许可归原作者（Apache-2.0 叠加 Qwen 底模许可）；本仓库只含下载/转换脚本。
- [DaoTi 道体](https://github.com/zhibaiYingChuan/DaoTi)：代码 Apache-2.0，权重 DaoTi Research License v1.0（禁止逆向工程与再分发）。
- Strata 原生引擎与 .strata 权重归其各自权利人所有，本仓库不再分发。

## DeepSeek Harness 接入

- **桌面 GUI**：`desktop` profile 的 `llm-pi-ai.providers.strata-local` 指向 `http://127.0.0.1:8090/v1`，模型：`inkling-2-mini-sq-10`、`qwen4-35b-a3b-compact`、`zhenyi-mingli-27b-dsh`（32K）。
- **Headless / 远程**：`headless` profile 配置 provider `polyserve`，默认模型 `qwen4-35b-a3b-compact`，实测 `dsh --profile headless --approval-policy never --permission-mode workspace-write` 可调用本地模型并执行 pwsh 工具。
- **真一适配**：16K 档 `zhenyi-mingli-27b` 无法容纳 DSH 的 system prompt + 工具定义（实测约 23,208 tokens，CONTEXT_WINDOW_EXCEEDED）；新增 `zhenyi-mingli-27b-dsh`（`-c 32768`，端口 8092），DSH headless 实测可用（首轮约 74 s）。
- **微信/QQ 远程桥**：独立项目 [glentao-dev/dsh-bridge](https://github.com/glentao-dev/dsh-bridge)（本机位于 `E:\DSH-Bridge`，默认 `127.0.0.1:8787`），支持 OneBot v11（QQ）、通用微信 webhook 与任意程序 HTTP 调用。
- DSH headless 调用需要环境变量 `POLYSERVE_API_KEY=local`（`apiKeyEnv` 引用；PolyServe 不校验 key）。

