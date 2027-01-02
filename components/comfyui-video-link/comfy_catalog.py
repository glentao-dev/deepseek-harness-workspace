# -*- coding: utf-8 -*-
"""ComfyUI 模型目录（扫描 + 能力注记 + DSH/CLI 可调用规格）。

- 扫盘：ComfyUI\models + ComfyUI-Shared\models + extra_model_paths.yaml 的 base_path
- 每个文件：能力、是否可直接生成、配套使用方式、大小、来源
- GATEWAY_MODELS：DSH 模型选择器 / comfy_gateway 暴露的“可直接调用”生成模型
"""
import json
import os
import re
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHARED = Path(os.environ.get("COMFY_SHARED_MODELS") or
              r"C:\Users\taole\AppData\Local\Comfy-Desktop\ComfyUI-Shared\models")
LOCAL_MODELS = ROOT / "ComfyUI" / "models"
MODEL_EXT = {".safetensors", ".ckpt", ".pt", ".pth", ".gguf", ".bin", ".onnx", ".sft"}

# filename(lower) -> metadata
FILE_META = {
    "flux1-dev-fp8.safetensors": {
        "slug": "flux1-dev-fp8", "name": "FLUX.1-dev FP8", "kind": "image",
        "capabilities": "文生图；all-in-one checkpoint（CLIP/T5/VAE 内置）；20 步质量档；配 Turbo LoRA 可 8 步",
        "note": "写实/质感最强，16GB 显存靠动态卸载，768² 8步 Turbo 实测约 23-38s",
        "call": 'gen image "英文提示词" --model flux -o out.png  (或 --fast 挂 8 步 Turbo LoRA)',
        "gateway_ids": ["flux1-dev", "flux1-dev-turbo"],
    },
    "sigclip_vision_patch14_384.safetensors": {
        "slug": "sigclip-vision", "name": "SigLIP Vision（384px）", "kind": "component",
        "capabilities": "视觉编码器；HunyuanVideo 1.5 图生视频的首帧条件提取",
        "note": "随 gen video --model hunyuan --image 自动加载", "used_by": "hunyuan15-i2v",
    },
    "hunyuanvideo1.5_720p_i2v_cfg_distilled_fp8_scaled.safetensors": {
        "slug": "hunyuan15-i2v", "name": "HunyuanVideo 1.5 I2V 720p（蒸馏）", "kind": "video",
        "capabilities": "首帧图生视频；720p CFG 蒸馏；写实/多主体动作强",
        "note": "需要首帧图；配套 qwen_2.5_vl_7b + byt5 + hunyuanvideo15_vae + sigclip_vision",
        "call": 'gen video "动作描述" --model hunyuan --image 首帧.png -o out.mp4',
        "gateway_ids": ["hunyuan15-i2v"],
    },
    "hunyuanvideo1.5_720p_sr_distilled_fp8_scaled.safetensors": {
        "slug": "hunyuan15-sr", "name": "HunyuanVideo 1.5 SR 720p（蒸馏）", "kind": "component",
        "capabilities": "视频超分/潜空间上采样；配合 hunyuanvideo15_latent_upsampler 720p/1080p 做 720p→1080p",
        "note": "组件：需要 ComfyUI HunyuanVideo15SuperResolution + HunyuanVideo15LatentUpscaleWithModel 工作流；暂未接入一键直调",
    },
    "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors": {
        "slug": "ltx25", "name": "LTX-2.5 22B Distilled（int8 convrot）", "kind": "video",
        "capabilities": "文生视频 / 首帧图生视频；自带同步音轨；22B 蒸馏 8 步",
        "note": "配套 gemma4-12b 文本编码器 + LTX-2.5 video/audio VAE；默认 768×512；也可 vfast ltx 直调（不经 ComfyUI）",
        "call": 'gen video "英文提示词" --model ltx [--image 首帧.png] -o out.mp4',
        "gateway_ids": ["ltx25"],
    },
    "minimax_h3_fl2va_pruned_int8_convrot.safetensors": {
        "slug": "minimax-h3", "name": "MiniMax H3 FL2VA（int8 convrot）", "kind": "video",
        "capabilities": "文生音画 / 首帧图生视频 / 首尾帧视频；24fps + 32kHz 立体声；4 步 Turbo（质量换速度）",
        "note": "34GB 级权重+编码器，16GB 显存需大量换入换出；4步 Turbo 768×448 5s 实测约 80s；别和 FLUX/LTX 混排",
        "call": 'h3 "英文提示词" --fast --4step -o out.mp4  (图生视频加 --image 首帧.png；质量档去 --4step)',
        "gateway_ids": ["minimax-h3"],
    },
    "wan2.2_ti2v_5b_fp16.safetensors": {
        "slug": "wan22-ti2v", "name": "Wan2.2 TI2V-5B（fp16）", "kind": "video",
        "capabilities": "文生视频 / 首帧图生视频；5B 轻量；中文提示词友好",
        "note": "配套 umt5_xxl + wan2.2_vae；默认 832×480；vfast wan（FastWan 5B 3步，sd.cpp 直调）更快",
        "call": 'gen video "中文或英文提示词" --model wan [--image 首帧.png] -o out.mp4',
        "gateway_ids": ["wan22-ti2v"],
    },
    "z_image_turbo_bf16.safetensors": {
        "slug": "z-image-turbo", "name": "Z-Image Turbo（bf16）", "kind": "image",
        "capabilities": "文生图；8 步 / CFG 1 / res_multistep+simple / AuraFlow shift=3；速度快、画质高；文字渲染好",
        "note": "配套 qwen_3_4b（CLIPLoader 类型 lumina2）+ ae.safetensors；768² 8步热态实测 3.6s",
        "call": 'gen image "英文或中文提示词" --model zimage -o out.png',
        "gateway_ids": ["z-image-turbo"],
    },
    "hunyuanvideo15_latent_upsampler_1080p.safetensors": {
        "slug": "hunyuan15-upsampler-1080p", "name": "HunyuanVideo 1.5 潜空间上采样 1080p", "kind": "component",
        "capabilities": "潜空间 2x 上采样到 1080p；配 HunyuanVideo15LatentUpscaleWithModel",
        "note": "组件：HunyuanVideo15 SR 流程的一环",
    },
    "hunyuanvideo15_latent_upsampler_720p.safetensors": {
        "slug": "hunyuan15-upsampler-720p", "name": "HunyuanVideo 1.5 潜空间上采样 720p", "kind": "component",
        "capabilities": "潜空间 2x 上采样到 720p；配 HunyuanVideo15LatentUpscaleWithModel",
        "note": "组件：HunyuanVideo15 SR 流程的一环",
    },
    "ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors": {
        "slug": "ltx25-spatial-upscaler", "name": "LTX-2.5 空间潜空间放大器 x2", "kind": "component",
        "capabilities": "空间分辨率 2x 上采样；LTX-2.5 两阶段高分辨率管线",
        "note": "组件：配 LTXVLatentUpsampler 节点；vfast ltx 目前单阶段未接",
    },
    "ltx-2.5-latent-temporal-upscaler-x2-bf16-1.0.safetensors": {
        "slug": "ltx25-temporal-upscaler", "name": "LTX-2.5 时间潜空间放大器 x2", "kind": "component",
        "capabilities": "时间维度 2x（帧率/流畅度）；LTX-2.5 两阶段管线",
        "note": "组件：配 LTXVLatentUpsampler 节点",
    },
    "flux1-turbo-alpha.safetensors": {
        "slug": "flux1-turbo-lora", "name": "FLUX.1-dev Turbo-Alpha LoRA", "kind": "component",
        "capabilities": "8 步蒸馏 LoRA；把 FLUX 20 步压到 8 步",
        "note": "自动：gen image --model flux --fast 即挂载", "used_by": "flux1-dev-turbo",
    },
    "minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors": {
        "slug": "h3-turbo-4step-lora", "name": "MiniMax H3 FL2V Turbo LoRA（4步 768p）", "kind": "component",
        "capabilities": "4 步 Turbo 蒸馏 LoRA；H3 速度约 1.5×，动作/音频质量略降",
        "note": "自动：h3 --fast --4step", "used_by": "minimax-h3",
    },
    "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors": {
        "slug": "h3-turbo-8step-lora", "name": "MiniMax H3 FL2V Turbo LoRA（8步）", "kind": "component",
        "capabilities": "8 步 Turbo 蒸馏 LoRA；H3 速度/质量平衡默认档",
        "note": "自动：h3 --fast（默认挂 8 步）", "used_by": "minimax-h3",
    },
    "byt5_small_glyphxl_fp16.safetensors": {
        "slug": "byt5-glyphxl", "name": "ByT5 Small GlyphXL", "kind": "component",
        "capabilities": "HunyuanVideo 1.5 文本编码器（字形/中文文字渲染）",
        "note": "随 gen video --model hunyuan 自动加载", "used_by": "hunyuan15-i2v",
    },
    "gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors": {
        "slug": "gemma4-ltx25", "name": "Gemma4 12B（LTX-2.5 文本编码器，int8）", "kind": "component",
        "capabilities": "LTX-2.5 文本编码器",
        "note": "随 gen video --model ltx 自动加载", "used_by": "ltx25",
    },
    "qwen_2.5_vl_7b_fp8_scaled.safetensors": {
        "slug": "qwen25vl-7b", "name": "Qwen2.5-VL 7B FP8", "kind": "component",
        "capabilities": "HunyuanVideo 1.5 多模态文本编码器",
        "note": "随 Hunyuan I2V 自动加载", "used_by": "hunyuan15-i2v",
    },
    "qwen_3_4b.safetensors": {
        "slug": "qwen3-4b", "name": "Qwen3 4B（Z-Image 文本编码器）", "kind": "component",
        "capabilities": "Z-Image Turbo 文本编码器；CLIPLoader type=lumina2",
        "note": "随 gen image --model zimage 自动加载", "used_by": "z-image-turbo",
    },
    "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors": {
        "slug": "qwen3vl-32b-h3", "name": "Qwen3-VL 32B（MiniMax H3 编码器，NVFP4 AWQ）", "kind": "component",
        "capabilities": "H3 文本/多模态编码器",
        "note": "随 h3 自动加载", "used_by": "minimax-h3",
    },
    "umt5_xxl_fp8_e4m3fn_scaled.safetensors": {
        "slug": "umt5-xxl", "name": "umT5-XXL FP8", "kind": "component",
        "capabilities": "Wan2.2 文本编码器（中文/英文）",
        "note": "随 gen video --model wan 自动加载", "used_by": "wan22-ti2v",
    },
    "t5xxl_fp8_e4m3fn_scaled.safetensors": {
        "slug": "t5xxl-fp8", "name": "T5-XXL FP8 E4M3FN", "kind": "component",
        "capabilities": "通用 T5-XXL 文本编码器（SD3/FLUX 双 CLIP 管线/ACE-Step）",
        "note": "本机 FLUX checkpoint 已内置编码器；ACE-Step 与部分旧工作流单独用",
    },
    "ae.safetensors": {
        "slug": "ae-vae", "name": "Flux / Z-Image VAE（ae.safetensors，16ch）", "kind": "component",
        "capabilities": "16 通道潜空间 VAE；FLUX.1 与 Z-Image Turbo 共用",
        "note": "随 gen image --model zimage / flux 自动加载", "used_by": "z-image-turbo, flux1-dev",
    },
    "hunyuanvideo15_vae_fp16.safetensors": {
        "slug": "hunyuan15-vae", "name": "HunyuanVideo 1.5 VAE", "kind": "component",
        "capabilities": "HunyuanVideo 1.5 视频 VAE",
        "note": "随 Hunyuan I2V 自动加载", "used_by": "hunyuan15-i2v",
    },
    "ltx-2.5-audio-vae-bf16.safetensors": {
        "slug": "ltx25-audio-vae", "name": "LTX-2.5 音频 VAE", "kind": "component",
        "capabilities": "LTX-2.5 同步音频解码",
        "note": "随 gen video --model ltx 自动加载", "used_by": "ltx25",
    },
    "ltx-2.5-video-vae-bf16.safetensors": {
        "slug": "ltx25-video-vae", "name": "LTX-2.5 视频 VAE", "kind": "component",
        "capabilities": "LTX-2.5 视频解码",
        "note": "随 gen video --model ltx 自动加载", "used_by": "ltx25",
    },
    "minimax_h3_audio_vae_fp32.safetensors": {
        "slug": "h3-audio-vae", "name": "MiniMax H3 音频 VAE", "kind": "component",
        "capabilities": "H3 立体声音频解码", "note": "随 h3 自动加载", "used_by": "minimax-h3",
    },
    "minimax_h3_video_vae_int8_convrot.safetensors": {
        "slug": "h3-video-vae", "name": "MiniMax H3 视频 VAE（int8 convrot）", "kind": "component",
        "capabilities": "H3 视频解码", "note": "随 h3 自动加载", "used_by": "minimax-h3",
    },
    "wan_2.1_vae.safetensors": {
        "slug": "wan21-vae", "name": "Wan 2.1 VAE", "kind": "component",
        "capabilities": "Wan 2.1 视频 VAE（旧 Wan 工作流）",
        "note": "Wan2.2 TI2V 用 wan2.2_vae；此件给 Wan2.1 工作流",
    },
    "wan2.2_vae.safetensors": {
        "slug": "wan22-vae", "name": "Wan 2.2 VAE", "kind": "component",
        "capabilities": "Wan2.2 TI2V 视频 VAE",
        "note": "随 gen video --model wan 自动加载", "used_by": "wan22-ti2v",
    },
    "mm_sd_v15_v2.ckpt": {
        "slug": "animatediff-sd15-v2", "name": "AnimateDiff SD1.5 Motion Module v2", "kind": "component",
        "capabilities": "SD1.5 动画运动模块；配合 SD1.5 checkpoint + ComfyUI-AnimateDiff-Evolved 节点",
        "note": "组件：AnimateDiff 文生视频/图生视频工作流（自定义节点已装 ComfyUI-AnimateDiff-Evolved）；暂未接一键直调",
    },
    "ace_step_1.5_turbo_aio.safetensors": {
        "slug": "ace-step-15", "name": "ACE-Step 1.5 Turbo AIO", "kind": "audio",
        "capabilities": "文生音乐/歌曲；支持标签、歌词、BPM、调性、时长",
        "note": "all-in-one checkpoint（含文本编码器与 VAE）；默认 12s / 8 步",
        "call": 'music "英文曲风标签, 乐器, 情绪" -o out.wav [--lyrics "..."] [--seconds 12] [--bpm 90]',
        "gateway_ids": ["ace-step"],
    },
    "sd_xl_base_1.0.safetensors": {
        "slug": "sdxl-base-10", "name": "SDXL Base 1.0", "kind": "image",
        "capabilities": "文生图；通用插画/写实；25 步 DPM++ 2M Karras CFG6.5",
        "note": "SDXL 生态 LoRA/ControlNet 兼容面最广",
        "call": 'gen image "英文提示词" --model sdxl [--size 1344x768] -o out.png',
        "gateway_ids": ["sdxl"],
    },
    "v1-5-pruned-emaonly-fp16.safetensors": {
        "slug": "sd15", "name": "Stable Diffusion 1.5（fp16）", "kind": "image",
        "capabilities": "文生图；512×512 / 25 步 / CFG 7；极速草稿；AnimateDiff 底模",
        "note": "512² 25步实测 7.3s；配 mm_sd_v15_v2.ckpt 可跑 AnimateDiff",
        "call": 'gen image "英文提示词" --model sd15 --size 512x512 -o out.png',
        "gateway_ids": ["sd15"],
    },
    "qwen_0.6b_ace15.safetensors": {
        "slug": "qwen06b-ace15", "name": "Qwen 0.6B（ACE-Step 1.5 文本编码器）", "kind": "component",
        "capabilities": "ACE-Step 1.5 歌词/标签文本编码器",
        "note": "随 music 自动加载（ACE-Step checkpoint 内含文本编码器）", "used_by": "ace-step-15",
    },
    "ace_1.5_vae.safetensors": {
        "slug": "ace15-vae", "name": "ACE-Step 1.5 音频 VAE", "kind": "component",
        "capabilities": "ACE-Step 1.5 音频解码", "note": "随 music 自动加载", "used_by": "ace-step-15",
    },
}

# 可直接生成（DSH 模型选择器 / comfy_gateway / vmodel run）
GATEWAY_MODELS = [
    {"id": "z-image-turbo", "aliases": ["zimage", "z-image", "z-image-turbo"],
     "name": "Z-Image Turbo · ComfyUI · 文生图 · 8步快出",
     "runner": "zimage", "kind": "image", "ext": "png",
     "capability": "文生图｜8步 CFG1｜最快出图（768²热态3.6s）｜中英文提示词",
     "accepts_image": False, "image_required": False, "file": "z_image_turbo_bf16.safetensors"},
    {"id": "flux1-dev", "aliases": ["flux", "flux1"],
     "name": "FLUX.1-dev FP8 · ComfyUI · 文生图 · 画质档",
     "runner": "flux", "kind": "image", "ext": "png",
     "capability": "文生图｜20步｜高质量写实，16GB 显存动态卸载",
     "accepts_image": False, "image_required": False, "file": "flux1-dev-fp8.safetensors"},
    {"id": "flux1-dev-turbo", "aliases": ["flux-turbo", "flux-fast"],
     "name": "FLUX.1-dev Turbo · ComfyUI · 文生图 · 8步快出",
     "runner": "flux_fast", "kind": "image", "ext": "png",
     "capability": "文生图｜8步 Turbo LoRA｜画质与速度平衡（实测约23-38s）",
     "accepts_image": False, "image_required": False, "file": "flux1-dev-fp8.safetensors"},
    {"id": "sdxl", "aliases": ["sdxl-base", "sdxl-base-10"],
     "name": "SDXL Base 1.0 · ComfyUI · 文生图 · 通用",
     "runner": "sdxl", "kind": "image", "ext": "png",
     "capability": "文生图｜25步｜通用写实/插画｜生态兼容广",
     "accepts_image": False, "image_required": False, "file": "sd_xl_base_1.0.safetensors"},
    {"id": "sd15", "aliases": ["sd1.5"],
     "name": "SD 1.5 · ComfyUI · 文生图 · 极速草稿",
     "runner": "sd15", "kind": "image", "ext": "png",
     "capability": "文生图｜512²｜25步｜实测7.3s｜草稿/AnimateDiff底模",
     "accepts_image": False, "image_required": False, "file": "v1-5-pruned-emaonly-fp16.safetensors"},
    {"id": "wan22-ti2v", "aliases": ["wan", "wan22", "wan2.2"],
     "name": "Wan2.2 TI2V-5B · ComfyUI · 文生/首帧视频 · 中文友好",
     "runner": "wan", "kind": "video", "ext": "mp4",
     "capability": "文生视频/首帧图生视频｜5B轻量｜中文提示词可用",
     "accepts_image": True, "image_required": False, "file": "wan2.2_ti2v_5B_fp16.safetensors"},
    {"id": "ltx25", "aliases": ["ltx", "ltx-2.5", "ltx2.5"],
     "name": "LTX-2.5 22B · ComfyUI · 文生/首帧视频+音轨",
     "runner": "ltx", "kind": "video", "ext": "mp4",
     "capability": "文生视频/首帧图生视频｜带同步音轨｜768×512",
     "accepts_image": True, "image_required": False, "file": "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors"},
    {"id": "hunyuan15-i2v", "aliases": ["hunyuan", "hunyuan15"],
     "name": "HunyuanVideo 1.5 I2V · ComfyUI · 首帧视频 · 需图片",
     "runner": "hunyuan", "kind": "video", "ext": "mp4",
     "capability": "首帧图生视频｜720p蒸馏｜需在提示词里给本机图片路径",
     "accepts_image": True, "image_required": True,
     "file": "hunyuanvideo1.5_720p_i2v_cfg_distilled_fp8_scaled.safetensors"},
    {"id": "minimax-h3", "aliases": ["h3", "minimax"],
     "name": "MiniMax H3 · ComfyUI · 文生音画/首帧视频 · 4步Turbo",
     "runner": "h3", "kind": "video", "ext": "mp4",
     "capability": "文生音画/首帧视频｜24fps立体声｜默认4步Turbo 768×448 5s（约80s）",
     "accepts_image": True, "image_required": False, "file": "minimax_h3_fl2va_pruned_int8_convrot.safetensors"},
    {"id": "ace-step", "aliases": ["music", "ace", "ace-step-15"],
     "name": "ACE-Step 1.5 Turbo · ComfyUI · 文生音乐/歌曲",
     "runner": "music", "kind": "audio", "ext": "wav",
     "capability": "文生音乐/歌曲｜12s｜可带歌词/BPM/调性",
     "accepts_image": False, "image_required": False, "file": "ace_step_1.5_turbo_aio.safetensors"},
]

KIND_TITLE = {"image": "图像生成", "video": "视频生成", "audio": "音频生成", "component": "组件（配套模型/工作流）"}


def model_roots():
    roots = [LOCAL_MODELS, SHARED]
    yml = ROOT / "ComfyUI" / "extra_model_paths.yaml"
    if yml.exists():
        try:
            for line in yml.read_text(encoding="utf-8", errors="ignore").splitlines():
                m = re.match(r"\s*base_path:\s*(.+?)\s*$", line)
                if m:
                    roots.append(Path(m.group(1).strip('"')))
        except OSError:
            pass
    out, seen = [], set()
    for r in roots:
        try:
            key = str(r.resolve()).lower()
        except OSError:
            continue
        if r.exists() and key not in seen:
            seen.add(key)
            out.append(r)
    return out


def scan_models():
    """返回全部模型文件条目（按 kind + 名称排序）。"""
    gw_by_file = {}
    for g in GATEWAY_MODELS:
        gw_by_file.setdefault(g["file"].lower(), []).append(g["id"])
    entries, used = [], {}
    for root in model_roots():
        source = "local" if root == LOCAL_MODELS else "shared"
        for p in sorted(root.rglob("*")):
            if not (p.is_file() and p.suffix.lower() in MODEL_EXT):
                continue
            meta = FILE_META.get(p.name.lower())
            if meta is None:
                base_slug = re.sub(r"[^a-z0-9]+", "-", p.stem.lower()).strip("-") or "model"
                meta = {"slug": base_slug, "name": p.stem, "kind": "component",
                        "capabilities": "未分类/未注记（%s）" % p.parent.name,
                        "note": "自动扫描发现，未在能力表中登记；按目录归为组件"}
            base = meta["slug"]
            n = used.get(base, 0) + 1
            used[base] = n
            slug = base if n == 1 else "%s-%d" % (base, n)
            entries.append({
                "id": slug, "name": meta.get("name", p.stem), "file": p.name,
                "folder": p.parent.name, "source": source, "path": str(p),
                "size_gb": round(p.stat().st_size / (1024 ** 3), 2),
                "kind": meta.get("kind", "component"),
                "capabilities": meta.get("capabilities", ""),
                "note": meta.get("note", ""),
                "direct": bool(meta.get("call")), "call": meta.get("call", ""),
                "used_by": meta.get("used_by"), "gateway_ids": gw_by_file.get(p.name.lower(), []),
            })
    order = {"image": 0, "video": 1, "audio": 2, "component": 3}
    entries.sort(key=lambda e: (order.get(e["kind"], 9), e["name"]))
    return entries


def resolve_gateway(key):
    """按 id / 别名 / 名称子串解析可直调模型。"""
    k = (key or "").strip().lower()
    if not k:
        return None
    for m in GATEWAY_MODELS:
        if k == m["id"].lower() or k in [a.lower() for a in m.get("aliases", [])]:
            return m
    for m in GATEWAY_MODELS:
        if k in m["id"].lower() or k in m["name"].lower():
            return m
    return None


def resolve_catalog(key):
    k = (key or "").strip().lower()
    for e in scan_models():
        if k == e["id"].lower() or k == e["file"].lower() or k in e["id"].lower() or k in e["name"].lower():
            return e
    return None


def render_markdown(entries):
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    gw = [e for e in entries if e["direct"]]
    comp = [e for e in entries if not e["direct"]]
    L = ["# ComfyUI 模型目录（能力与调用方式）", "",
         "> 自动扫描生成于 %s；模型文件 %d 个：可直接生成 %d 个，配套组件 %d 个。" % (now, len(entries), len(gw), len(comp)),
         "> 扫描根目录：" + "；".join(str(r) for r in model_roots()),
         "> 统一调用入口：vmodel list / vmodel show <模型> / vmodel run <模型> \"提示词\"；DSH 模型选择器分组「视频模型」（排在「本机模型」下方；OpenAI 兼容网关 http://127.0.0.1:8098/v1）。",
         "", "## 可直接生成（%d 个入口）" % len(GATEWAY_MODELS), "",
         "| 模型 id | ComfyUI 文件 | 能力 | 调用命令 |", "|---|---|---|---|"]
    for m in GATEWAY_MODELS:
        L.append("| %s | %s | %s | vmodel run %s \"提示词\"（DSH 里直接选同名模型） |" % (
            m["id"], m["file"], m["capability"], m["id"]))
    L += ["", "## 全量模型（含组件）", ""]
    for kind in ["image", "video", "audio", "component"]:
        items = [e for e in entries if e["kind"] == kind]
        if not items:
            continue
        L += ["### %s（%d）" % (KIND_TITLE.get(kind, kind), len(items)), ""]
        for e in items:
            L += ["#### %s —— %s" % (e["name"], e["id"]), "",
                  "- 文件：%s（%s，%.2f GB）" % (e["path"], e["folder"], e["size_gb"]),
                  "- 能力：%s" % e["capabilities"]]
            if e["call"]:
                L.append("- 调用：%s" % e["call"])
            if e["gateway_ids"]:
                L.append("- DSH 模型 id：" + ", ".join(e["gateway_ids"]))
            if e["used_by"]:
                L.append("- 配合：" + e["used_by"])
            if e["note"]:
                L.append("- 备注：%s" % e["note"])
            L.append("")
    return "\n".join(L) + "\n"


def write_catalog(out_dir=None):
    out = Path(out_dir) if out_dir else ROOT / "学习库" / "模型目录"
    out.mkdir(parents=True, exist_ok=True)
    entries = scan_models()
    data = {"generated": time.strftime("%Y-%m-%d %H:%M:%S"), "roots": [str(r) for r in model_roots()],
            "count": len(entries), "direct_count": sum(1 for e in entries if e["direct"]),
            "gateway_models": GATEWAY_MODELS, "models": entries}
    jp = out / "comfyui_models.json"
    mp = out / "ComfyUI模型目录.md"
    jp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    mp.write_text(render_markdown(entries), encoding="utf-8")
    return jp, mp, entries

# ---- DSH「视频模型」分组的显示名（功能备注写在名称里；含组件，组件不可单独生成）----
LINK_NAMES = {
    'z-image-turbo': 'Z-Image Turbo · 文生图 · 8步快出',
    'flux1-dev': 'FLUX.1-dev FP8 · 文生图 · 画质档',
    'flux1-dev-turbo': 'FLUX.1-dev Turbo · 文生图 · 8步加速',
    'sdxl': 'SDXL Base 1.0 · 文生图 · 通用',
    'sd15': 'SD 1.5 · 文生图 · 极速草稿',
    'wan22-ti2v': 'Wan2.2 TI2V-5B · 文/图生视频 · 中文友好',
    'ltx25': 'LTX-2.5 22B · 文/图生视频 · 同步音轨',
    'hunyuan15-i2v': 'HunyuanVideo 1.5 I2V · 图生视频 · 需首帧图',
    'minimax-h3': 'MiniMax H3 · 文生音画/图生视频 · 4步Turbo',
    'ace-step': 'ACE-Step 1.5 · 文生音乐/歌曲',
    'flux1-turbo-lora': '组件· FLUX.1 Turbo LoRA · FLUX 8步加速',
    'h3-turbo-4step-lora': '组件· H3 Turbo LoRA 4步 · 提速（质量略降）',
    'h3-turbo-8step-lora': '组件· H3 Turbo LoRA 8步 · 速度/质量平衡',
    'hunyuan15-sr': '组件· HunyuanVideo 1.5 SR · 视频超分（720p→1080p）',
    'hunyuan15-upsampler-720p': '组件· Hunyuan 1.5 潜空间上采样 720p · 2倍',
    'hunyuan15-upsampler-1080p': '组件· Hunyuan 1.5 潜空间上采样 1080p · 2倍',
    'ltx25-spatial-upscaler': '组件· LTX-2.5 空间放大器 · 分辨率2倍',
    'ltx25-temporal-upscaler': '组件· LTX-2.5 时间放大器 · 帧率/流畅度2倍',
    'animatediff-sd15-v2': '组件· AnimateDiff SD1.5 v2 · 运动模块（配 SD1.5）',
    'sigclip-vision': '组件· SigLIP Vision · 视觉编码（Hunyuan 首帧条件）',
    'byt5-glyphxl': '组件· ByT5 GlyphXL · 文字/中文渲染编码（Hunyuan）',
    'gemma4-ltx25': '组件· Gemma4 12B · LTX-2.5 文本编码器',
    'qwen25vl-7b': '组件· Qwen2.5-VL 7B · Hunyuan1.5 多模态文本编码',
    'qwen3-4b': '组件· Qwen3 4B · Z-Image 文本编码器',
    'qwen3vl-32b-h3': '组件· Qwen3-VL 32B · MiniMax H3 文本/视觉编码',
    'umt5-xxl': '组件· umT5-XXL · Wan2.2 文本编码（中英）',
    't5xxl-fp8': '组件· T5-XXL FP8 · 通用文本编码器',
    'ae-vae': '组件· ae VAE · FLUX / Z-Image 共用',
    'hunyuan15-vae': '组件· HunyuanVideo 1.5 VAE · 视频编解码',
    'ltx25-audio-vae': '组件· LTX-2.5 音频 VAE · 同步音轨解码',
    'ltx25-video-vae': '组件· LTX-2.5 视频 VAE · 视频解码',
    'h3-audio-vae': '组件· MiniMax H3 音频 VAE · 立体声解码',
    'h3-video-vae': '组件· MiniMax H3 视频 VAE · 视频解码',
    'wan21-vae': '组件· Wan 2.1 VAE · 旧 Wan 工作流',
    'wan22-vae': '组件· Wan 2.2 VAE · TI2V 视频编解码',
    'qwen06b-ace15': '组件· Qwen 0.6B · ACE-Step 1.5 歌词/标签编码',
    'ace15-vae': '组件· ACE-Step 1.5 音频 VAE · 音乐解码',
}


def link_models():
    """DSH「视频模型」分组 / 网关 /v1/models 的统一清单：10 个可直调入口 + 27 个配套组件。"""
    gw_files = {g['file'].lower() for g in GATEWAY_MODELS}
    out = []
    for g in GATEWAY_MODELS:
        out.append({'id': g['id'], 'name': LINK_NAMES.get(g['id'], g['name']),
                    'kind': g['kind'], 'callable': True, 'capability': g['capability'],
                    'file': g['file'], 'ext': g['ext'], 'runner': g['runner'],
                    'accepts_image': bool(g.get('accepts_image')), 'image_required': bool(g.get('image_required'))})
    for e in scan_models():
        if e['file'].lower() in gw_files:
            continue
        out.append({'id': e['id'], 'name': LINK_NAMES.get(e['id'], '组件· ' + e['name']),
                    'kind': e['kind'], 'callable': False, 'capability': e['capabilities'],
                    'file': e['file'], 'ext': '', 'runner': '', 'accepts_image': False, 'image_required': False})
    return out


def write_link_yaml(models=None):
    """输出 DSH llm-pi-ai 的 comfyui-video provider YAML 片段（写到 学习库/模型目录/）。"""
    data = link_models() if models is None else models
    L = ['      comfyui-video:',
         '        displayName: 视频模型',
         '        api: openai-completions',
         '        baseURL: http://127.0.0.1:8098/v1',
         '        defaultContextWindow: 8192',
         '        defaultMaxTokens: 2048',
         '        models:']
    for m in data:
        L += ['          - id: ' + m['id'],
              '            name: ' + m['name'],
              '            reasoningEfforts: false']
    out = ROOT / '学习库' / '模型目录'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'dsh-video-provider.yaml').write_text('\n'.join(L) + '\n', encoding='utf-8')
    return out / 'dsh-video-provider.yaml'
