# Local patch: dsh-vision-router 3.8.2-dsh041.1 (DSH 0.4.1-alpha.2)

Base: upstream `dsh-vision-router@3.8.2` (https://github.com/ysr666/dsh-vision-router).  
Source: desktop profile `node_modules/dsh-vision-router` (same version; upstream main at 2027-01-02 is still 3.8.2).

## Changes
1. `package.json` version `3.8.2-dsh041.1`; `engines.dsh` widened from
   `>=0.2.1-rc.5 <0.3.1-0 || >=0.4.0-alpha.1 <0.4.1-0`
   to `>=0.2.1-rc.5 <0.3.1-0 || >=0.4.0-alpha.1 <0.5.0-0`, so DSH 0.4.1-alpha.2 accepts the bundle.
2. Runtime dependency `@deepseek-ai/schemastery` (3.20.1) is vendored under `node_modules/@deepseek-ai/schemastery`
   locally. When linking a copied package into the profile, pnpm symlinks do not survive; without this dependency
   the host fails with `ERR_MODULE_NOT_FOUND: Cannot find package @deepseek-ai/schemastery`.
   (`.gitignore` excludes node_modules from the commit; run pnpm install or vendor the same package after clone.)
3. No JavaScript logic changes were needed for DSH 0.4.1-alpha.2; the 0.4.1-alpha.2 upgrade guide only changes
   `fiber.inject` writes and vision-router does not write `fiber.inject`.

## Desktop profile configuration (2027-01-02)
- `vision-router.autoWrapProviders: true` - every enabled provider/model gets an internal "+ Auto Vision" twin;
  original model groups stay unchanged; the composer **识图** (Vision) control switches a session to its twin.
- `localOnlyVision: true`, `freeFallback: false`, `providers: []`, `httpProviders: []` - no cloud vision.
- `localLmStudio`: enabled, OpenAI format, `baseURL: http://127.0.0.1:8090/v1`, `model: omniedu-pro-9b`,
  `reasoningEffort: none`, `maxTokens: 4096`.
  - qwen4 is text-only and cannot be a vision backend.
  - Inkling-2-Mini SQ-10 is multimodal, but on this 16GB card its picture reader runs on CPU and a 0.8MP image
    was still "reading the prompt" after 160s; not used.
  - OmniEdu-Pro-9B (llama.cpp Vulkan + mmproj) recognised a 384x384 apple image correctly in 26.5s cold
    ("主体是苹果，红色，表面带有水珠").
- `dsh-model-hide.hiddenProviders: []`; wrapper hiding is left to vision-router itself.

## Verification (2027-01-02)
- `plugin_manager set_plugin(enabled=true)` -> application `applied`; `list_plugins` -> `include:vision-router` phase=active.
- DSH desktop model picker screenshot shows original groups plus the composer **识图** control.
- The six PolyServe models (Inkling, Qwen4, zhenyi 64K, OmniEdu, zhenyi 32K, DaoTi V53) are visible in the picker.
- Full UI click-through of image attachment was not executed to avoid touching the user active conversation;
  backend vision round-trip was verified directly against PolyServe with an image.

## Rollback
- Restore `C:\Users\taole\.dsh\profiles\desktop\package.json.bak-before-visionrouter-fork-20270102` and
  `cordis.patch.yml.bak-before-vision-allmodels-20270102`, then restart DSH.
