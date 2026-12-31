# PolyServe 架构说明

## 目标
用一个 OpenAI 兼容 HTTP 入口管理多种本地模型：GGUF（llama.cpp）、Strata 原生引擎模型（Qwen4 / Inkling 复用）、以及 DaoTi 这类特殊 Python 模型。

## 进程模型
- `polyserve serve`：Python 标准库 ThreadingHTTPServer，监听 `127.0.0.1:8090`（可配置）。
- `ModelManager`：独占式模型管理。同一时刻只保留一个后端进程；请求另一个模型时，先等待当前在途请求结束，停止旧后端，再启动新后端并等待 /health。
- 空闲回收：后台线程每 5 秒检查一次，空闲超过 `ttl_s`（默认 300 秒）自动卸载模型进程。
- 后端日志按模型名写入 `logs/<model>.log`；启动/停止/切换/请求均有日志。

## 后端类型
1. `llama`：启动 `runtime/llama.cpp/llama-server.exe`，参数来自 `config/models.json`。OpenAI 请求原样代理。使用最新 b13810 Vulkan 构建，`--fit on --fit-target 3500` 给桌面留 3.5GiB 显存，KV 量化 `q8_0`，FlashAttention on。
2. `strata`：复用 Strata 的控制宿主 `serve.server`（复制到 E:\PolyServe\runtime\strata-components\control\0.1.90，通过 `STRATA_COMPONENTS_DIR` 指向 E 盘组件目录）与原生引擎 `q4-lite-0.1.89` / `inkling-0.1.83`。运行配置由 `config/backend-qwen4.json` 与 `config/backend-inkling.json` 提供，路径全部重写到 E 盘。引擎与权重文件只在本机复用，不进入 Git 仓库。
3. `daoti`：非自回归符号模型（4.4M 参数），不需要常驻进程。`/v1/chat/completions` 与 `/daoti/predict` 通过 `tools/daoti_worker.py` 在专用 CPU venv 中加载 `.pt` 权重并推理，输出卦象/八宫/六亲/六神/干支/旺相/动爻/相干性。注意：公开权重的中文文本 token 为随机占位，只做卦象符号推理。

## 关键 API
- `GET /healthz`：服务状态、内存、已加载模型。
- `GET /v1/models`：OpenAI 模型列表（附 `context_length`、`state`、`backend`、`kind`）。
- `POST /v1/chat/completions`、`POST /v1/completions`、`POST /v1/embeddings`：转发到当前后端；支持 `stream:true` 的 SSE 透传。
- `POST /admin/load` `{"model": id}`：预加载/切换模型。
- `POST /admin/unload`：卸载当前模型。
- `GET /admin/status`：详细状态（管理器状态 + 各后端状态）。
- `POST /daoti/predict`：DaoTi 结构化推理入口。

## 显存与资源策略
- llama.cpp：依赖引擎 `--fit` 自动按可用显存调整未设置参数；`--fit-target 3500` 预留 MiB 给桌面；`--fit-ctx 4096` 最低上下文；`-fa on -ctk q8_0 -ctv q8_0` 降低 KV 占用。
- Strata 复用：沿用其原生 run config 的 VRAM 预留与专家缓存策略（`--vram-experts-gb`、`--max-context`、`--prefill`、`--spec`、`--kv q4_0`），由 host 的 `serve.server --parallel 1` 调度。
- 单模型独占：避免多个模型同时占显存拖慢桌面。
