# Changelog

## 1.2.0 — 2026-12-28

### Added

- **成果总结 / Handoff summary**: type only `成果总结` (or `/成果总结`) in the composer and press Enter, or click **成果总结** in the session header. The command is intercepted, not sent as a normal message.
- Reads the session event history, loads older pages when available, and creates `成果总结-<timestamp>.zip` in Downloads (Desktop) containing `成果总结.md`, `对话记录.md`, `conversation.json`, `manifest.json`, trilingual `HANDOFF-README.txt`, and readable `uploaded-images/` assets (up to 60 images / 60 MB).
- The summary notes exact history coverage, recent user requests, recent assistant conclusions, extracted file-path clues, uploaded files/images and whether images were skipped; it does not call a model to rewrite content and is not a complete workspace backup.
- Creates a fresh blank session in the same workspace, opens it as the next chat, and pre-fills the continuation prompt with the absolute ZIP path and recent context. The draft is editable and never auto-sent.
- Handoff button and floating-dialog toolbar icon, with localized labels/tooltips in Chinese, English and Russian.

## 1.1.2 — 2026-12-28

### Added

- Full Russian localization (`ru` / `ru-RU`) for all interface copy, titles and tooltips.
- Trilingual README and plugin descriptions in Chinese, English and Russian.
- ZIP manifest `DSH-IMAGES-README.txt` now includes Russian counts, scope disclaimer and duplicate-name note alongside the Chinese and English text.

## 1.1.1 — 2026-12-28

### Changed

- Image selection now states the exact scope: the toolbar reads `已选 x / 本次已加载 N 张上传图片`, and the select-all button reads `全选本次已加载（N 张）` / `取消全选（N 张）`. Unloaded history images are not counted.
- Batch download completion now reports actual written/selected counts and the loaded image count, e.g. `已写入 2/2 张原图（本次已加载 35 张上传图片）`; partial failures list the failed count and filenames.
- Batch save completion now reports actual written/selected counts and explicitly says it is not a whole-session backup, e.g. `ZIP 已写入 2/2 张到 …（本次已加载 35 张，非完整会话备份）`; partial failures list skipped files.
- Every generated ZIP includes `DSH-IMAGES-README.txt` recording loaded, selected, written and skipped counts, plus the scope disclaimer and duplicate-name handling note.
- Web download confirmation wording distinguishes browser-requested downloads (no disk confirmation) from Desktop-saved files.

## 1.1.0 — 2026-12-27

### Added

- **Select uploaded images**: a `选图片` button in the conversation header and an image icon in the floating dialog header enter image selection mode. Uploaded image thumbnails in user messages get a checkbox overlay; clicking a thumbnail toggles selection without opening the lightbox.
- **Select all / clear all** for all uploaded images currently rendered in the conversation.
- **Batch download**: downloads each selected original image as a separate file, with a progress indicator and automatic filename de-duplication.
- **Batch save**: packs the selected images into one ZIP archive. DSH Desktop opens the native Save As dialog; Web downloads the ZIP. Image bytes are preserved and ZIP entry names are de-duplicated.
- Image selection works in both docked and floating dialog modes.

### Changed

- Published package renamed from the local development name to `dsh-chat-detach`.
- Toast feedback moved away from the composer so it no longer covers the input toolbar.

## 1.0.0 — 2026-12-27

- Initial floating chat dialog: detach the main conversation, drag/resize it, drag it to the left workspace to pin and dock, or use the `置顶并收回` button. Reuses the live conversation DOM and composer.
