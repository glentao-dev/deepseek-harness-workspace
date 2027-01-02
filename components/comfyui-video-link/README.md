# comfyui-video-link — DSH「视频模型」分组 + ComfyUI 直调网关 + vmodel CLI

把本机 ComfyUI 的全部模型作为一个名为「视频模型」的分组接入 DeepSeek Harness（DSH）模型选择器，位置排在「PolyServe · 本机模型」之后；每个模型显示名带功能备注，可就地生成。

## 组成

| 文件 | 作用 |
|---|---|
| `comfy_catalog.py` | 模型总表：扫盘 ComfyUI 模型（本地 + 共享库 + extra_model_paths）、`FILE_META` 能力注记、`GATEWAY_MODELS`（10 个可直接生成入口）、`LINK_NAMES`/`link_models()`（DSH/网关统一清单）、`write_catalog()`、`write_link_yaml()` |
| `comfy_gateway.py` | OpenAI 兼容网关 `127.0.0.1:8098`：`/health`、`/v1/models`、`/v1/chat/completions`（stream 与非 stream）。可直调模型 → `gen.py` / `h3.py` / `music.py --json`；组件模型 → 返回「不可单独生成」+ 功能说明 |
| `vmodel.py` | CLI：`list` / `show <id>` / `run <id> "提示词" [--image 首帧.png]` / `start` / `stop` / `status` |
| `dsh-video-provider.yaml` | 可直接贴进 `~/.dsh/profiles/{desktop,headless}/cordis.patch.yml` 的 `llm-pi-ai.providers` 片段（37 个模型） |

## 模型范围（2027-01-02 本机）

- 36 个模型文件 → DSH 里 37 个条目：10 个可直调入口 + 27 个配套组件（FLUX.1-dev 有画质档 / 8 步加速档两个入口）。
- 可直调：`z-image-turbo`、`flux1-dev`、`flux1-dev-turbo`、`sdxl`、`sd15`（文生图）；`wan22-ti2v`、`ltx25`、`hunyuan15-i2v`、`minimax-h3`（文/图生视频）；`ace-step`（音乐）。
- 组件（LoRA / VAE / 文本编码器 / 超分 / 上采样 / 视觉编码 / AnimateDiff 运动模块）在名称里以「组件·」开头并写用途；选中时会回复说明而不是报错。
- 图生视频：在消息里写本机首帧图片完整路径（如 `C:\\Pics\\first.png`），或用 `vmodel run ... --image 首帧.png`；`hunyuan15-i2v` 必须带首帧。

## 接入步骤（本机已生效）

1. 三个 `.py` 复制到 `C:\\Users\\taole\\Documents\\deepseek-harness\\视频生成工作区`。
2. 在 `desktop/cordis.patch.yml` 的 `llm-pi-ai.providers` 下加入 `dsh-video-provider.yaml` 内容；`dsh-model-order.order` 插入 `comfyui-video`（`deepseek-account → strata-local → comfyui-video → keyless → workbuddy`）；`dsh-model-hide.hiddenProviders` 加 `comfyui-video-vision`（隐藏 vision-router 自动生成的重复包装组）。`headless/cordis.patch.yml` 同步 provider。
3. 启动网关：`vmodel start`（或 `python comfy_gateway.py`）；本机已用 HKCU Run `DSH-ComfyVideoGateway` 注册登录自启。
4. `~/.dsh/bin/vmodel.cmd` 调用视频工作区 `vmodel.py`。

## 验证

- `vmodel status`；`GET http://127.0.0.1:8098/v1/models` → 37 条（`x_callable` true 10 条）。
- `vmodel run sd15 "a red apple on a wooden table, soft daylight, product photo"` → 7.3s 生成 512×512 PNG。
- SSE 流式请求同样返回 `✅ 生成完成` 与 `data: [DONE]`。
- DSH RPC `models/catalog` 实时目录：9 个分组，`comfyui-video | 视频模型 | models 37` 紧跟在 `strata-local | PolyServe · 本机模型` 之后，无重复包装组。

## 注意

- ComfyUI 不在线时由 `gen.py` / `h3.py` 自动拉起 `start-ai.cmd`；`ace-step` 由网关先确保 ComfyUI 在线。
- 网关内生成任务串行（全局锁），避免 16GB 显存被并发生成挤爆；请求期间用 SSE 空分片保活。
- 增加/删除 ComfyUI 模型后：在 `comfy_catalog.py` 的 `FILE_META` / `LINK_NAMES` / `GATEWAY_MODELS` 里登记，再执行 `write_catalog()` 与 `write_link_yaml()`，把新片段同步进两份 profile 并让 DSH 重载配置。
- 沙箱里的 DSH 会话运行 `vmodel start` 可能无权写视频工作区 `output/gateway`；用普通终端或已注册的登录自启即可。
