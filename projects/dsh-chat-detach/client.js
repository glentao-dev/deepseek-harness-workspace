/**
 * Floating chat dialog for DeepSeek Harness.
 *
 * The main conversation DOM is kept in place (one React tree, one composer,
 * one live session) and temporarily becomes a fixed, draggable, resizable
 * overlay. Dragging the title grip over the left workspace shows a pinned
 * workspace drop target; releasing there pins the session and restores the
 * normal docked layout. Everything is local to the client and persists the
 * last floating geometry in localStorage.
 */
window.__ModuleLoader__.load({
  id: 'dsh-chat-detach',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshChatDetach'
    const STORAGE_KEY = 'dsh.chatDetach.v1'
    const ACTIVE_CLASS = 'dsh-chat-detach-active'
    const HEADER_HEIGHT = 46

    const EN = {
      trigger: 'Pop out chat',
      triggerTitle: 'Detach this conversation into a movable floating dialog',
      fallbackTitle: 'Current conversation',
      dialogLabel: 'Floating conversation',
      dialogControls: 'Floating conversation controls',
      dragHandle: 'Drag the floating dialog. Drop it over the left workspace to pin and dock it. Arrow keys also move it.',
      resizeHandle: 'Resize the floating dialog with the pointer or arrow keys',
      dockButton: 'Pin & dock',
      dockButtonTitle: 'Dock this conversation back and pin it to the workspace',
      hint: 'Drag to the left workspace to pin',
      dropBadge: 'Pinned workspace',
      dropTitle: 'Release to pin and dock',
      dropHint: 'Conversation returns to the main area and is pinned at the top of the list',
      openedNotice: 'Chat popped out. Drag the top grip to move it; drop it on the left workspace to pin and dock.',
      pinningNotice: 'Docking the conversation and pinning it to the workspace…',
      dockedNotice: 'Conversation docked and pinned to the workspace.',
      pinFailedPrefix: 'Conversation docked, but pinning failed: ',
      pinUnavailable: 'Conversation docked; the pin action is unavailable.',
      pinMissingSession: 'Conversation docked; the current session could not be identified for pinning.',
      imageSelect: 'Select images',
      imageSelectTitle: 'Select uploaded images for batch download or batch save',
      imageSelectActive: 'Exit selection',
      imageSelectActiveTitle: 'Exit image selection mode',
      imageToolbarLabel: 'Image selection toolbar',
      selectedCount: '{count} selected / {total} uploaded image(s) loaded this time',
      noImages: '0 uploaded images loaded this time.',
      selectAllLoaded: 'Select all loaded ({total})',
      clearAllLoaded: 'Clear all ({total})',
      selectAllLoadedTitle: 'Selects only uploaded images loaded in this conversation view; scroll up to load older history first',
      loadedScopeHint: 'Only uploaded images loaded in this conversation view are counted; this is not a whole-session backup',
      batchDownload: 'Batch download',
      batchDownloadTitle: 'Download each selected original image as a separate file',
      batchSave: 'Batch save',
      batchSaveTitle: 'Save the selected images as one ZIP archive (only images loaded this time; Desktop opens Save As)',
      closeSelection: 'Close',
      downloading: 'Downloading {done}/{total}',
      saving: 'Packing {done}/{total}',
      nothingSelected: 'Select at least one image first.',
      downloadSaved: 'Wrote {written}/{selected} original image(s) (uploaded images loaded this time: {loaded})',
      downloadSavedPartial: 'Wrote {written}/{selected} original image(s); {failed} not written: {names} (loaded this time: {loaded})',
      downloadRequested: 'Requested {requested}/{selected} image download(s); browser gives no disk confirmation (loaded this time: {loaded})',
      downloadRequestedPartial: 'Requested {requested}/{selected} image download(s); {failed} failed: {names} (loaded this time: {loaded})',
      zipSavedPath: 'ZIP saved: wrote {written}/{selected} image(s) to {path} (loaded this time: {loaded}; not a whole-session backup)',
      zipSavedPartialPath: 'ZIP saved: wrote {written}/{selected} image(s) to {path}; {failed} not written: {names} (loaded this time: {loaded})',
      zipDownloadRequested: 'Downloading ZIP: wrote {written}/{selected} image(s) (loaded this time: {loaded}; not a whole-session backup): {name}',
      zipDownloadPartial: 'Downloading ZIP: wrote {written}/{selected} image(s); {failed} not written: {names} (loaded this time: {loaded}): {name}',
      zipNothingRead: 'No selected image could be read (0/{selected}); no ZIP was created: {names}',
      saveCancelled: 'Save cancelled; no file was written.',
      saveFailedPrefix: 'Batch save failed: ',
      selectHint: 'Click uploaded images to select them',
      handoff: 'Summary',
      handoffTitle: 'Create a handoff summary ZIP and open a new chat to continue the task',
      handoffBusy: 'Building handoff summary ZIP…',
      handoffDone: 'Handoff summary created and opened in a new chat: {messages} message(s), uploaded images {images}/{imageTotal}; ZIP: {path}',
      handoffDoneNoPath: 'Handoff summary created and opened in a new chat: {messages} message(s), uploaded images {images}/{imageTotal}; ZIP download started: {name}',
      handoffPartialHistory: 'older history not loaded',
      handoffNoContent: 'This conversation has no messages to summarize yet.',
      handoffFailedPrefix: 'Handoff summary failed: ',
      toastRole: 'status',
    }

    const ZH = {
      trigger: '拖出对话',
      triggerTitle: '把当前对话拖出为可移动的独立对话框',
      fallbackTitle: '当前对话',
      dialogLabel: '独立对话框',
      dialogControls: '独立对话框控制栏',
      dragHandle: '拖动独立对话框；拖到左侧工作区可置顶并收回；方向键也可移动',
      resizeHandle: '拖动或用方向键调整独立对话框大小',
      dockButton: '置顶并收回',
      dockButtonTitle: '收回主界面并置顶到工作区',
      hint: '拖到左侧工作区可置顶',
      dropBadge: '置顶工作区',
      dropTitle: '松开即可置顶并收回',
      dropHint: '对话回到主界面，并固定在列表顶部',
      openedNotice: '已拖出为独立对话框：拖动顶部把手移动，拖到左侧工作区即可置顶并收回。',
      pinningNotice: '正在收回对话并置顶到工作区…',
      dockedNotice: '已收回对话并置顶到工作区。',
      pinFailedPrefix: '对话已收回，但置顶失败：',
      pinUnavailable: '对话已收回；当前环境未提供置顶入口。',
      pinMissingSession: '对话已收回；未识别到当前会话，无法置顶。',
      imageSelect: '选图片',
      imageSelectTitle: '选择上传的图片，批量下载或批量保存',
      imageSelectActive: '退出选择',
      imageSelectActiveTitle: '退出图片选择模式',
      imageToolbarLabel: '图片选择工具栏',
      selectedCount: '已选 {count} / 本次已加载 {total} 张上传图片',
      noImages: '本次已加载的上传图片 0 张。',
      selectAllLoaded: '全选本次已加载（{total} 张）',
      clearAllLoaded: '取消全选（{total} 张）',
      selectAllLoadedTitle: '仅选择本次已加载到对话中的上传图片；更早的历史图片需滚动加载后再选',
      loadedScopeHint: '仅统计本次已加载的上传图片，不代表完整会话备份',
      batchDownload: '批量下载',
      batchDownloadTitle: '将所选图片逐张下载为原始文件',
      batchSave: '批量保存',
      batchSaveTitle: '将所选图片打包为一个 ZIP 保存（仅本次已加载的图片；桌面端打开另存为对话框）',
      closeSelection: '关闭',
      downloading: '正在下载 {done}/{total}',
      saving: '正在保存 {done}/{total}',
      nothingSelected: '请先选择至少一张图片。',
      downloadSaved: '已写入 {written}/{selected} 张原图（本次已加载 {loaded} 张上传图片）',
      downloadSavedPartial: '已写入 {written}/{selected} 张原图；{failed} 张未写入：{names}（本次已加载 {loaded} 张）',
      downloadRequested: '已请求下载 {requested}/{selected} 张原图；浏览器未返回落盘确认（本次已加载 {loaded} 张）',
      downloadRequestedPartial: '已请求下载 {requested}/{selected} 张原图；{failed} 张未完成：{names}（本次已加载 {loaded} 张）',
      zipSavedPath: 'ZIP 已写入 {written}/{selected} 张到 {path}（本次已加载 {loaded} 张，非完整会话备份）',
      zipSavedPartialPath: 'ZIP 已写入 {written}/{selected} 张到 {path}；{failed} 张未写入：{names}（本次已加载 {loaded} 张）',
      zipDownloadRequested: '已开始下载 ZIP：实际写入 {written}/{selected} 张（本次已加载 {loaded} 张，非完整会话备份）：{name}',
      zipDownloadPartial: '已开始下载 ZIP：实际写入 {written}/{selected} 张；{failed} 张未写入：{names}（本次已加载 {loaded} 张）：{name}',
      zipNothingRead: '所选图片均未能读取（0/{selected}），未生成 ZIP：{names}',
      saveCancelled: '已取消保存，未写入文件。',
      saveFailedPrefix: '批量保存失败：',
      selectHint: '点击上传的图片进行选择',
      handoff: '成果总结',
      handoffTitle: '生成成果总结压缩包，并在新窗口继续任务',
      handoffBusy: '正在生成成果总结压缩包…',
      handoffDone: '成果总结已生成并丢到新窗口：{messages} 条消息、上传图片 {images}/{imageTotal} 张；压缩包：{path}',
      handoffDoneNoPath: '成果总结已生成并丢到新窗口：{messages} 条消息、上传图片 {images}/{imageTotal} 张；压缩包已开始下载：{name}',
      handoffPartialHistory: '未加载更早历史',
      handoffNoContent: '当前会话没有可总结的消息。',
      handoffFailedPrefix: '成果总结生成失败：',
      toastRole: 'status',
    }

    const RU = {
      trigger: 'Открепить чат',
      triggerTitle: 'Открепить этот диалог в перемещаемое плавающее окно',
      fallbackTitle: 'Текущий диалог',
      dialogLabel: 'Плавающий диалог',
      dialogControls: 'Управление плавающим диалогом',
      dragHandle: 'Перетащите плавающий диалог. Отпустите над левой панелью рабочей области, чтобы закрепить и вернуть его. Стрелками также можно перемещать окно.',
      resizeHandle: 'Изменяйте размер плавающего диалога мышью или стрелками',
      dockButton: 'Закрепить и вернуть',
      dockButtonTitle: 'Вернуть диалог на место и закрепить его в рабочей области',
      hint: 'Перетащите в левую панель, чтобы закрепить',
      dropBadge: 'Закреплённая область',
      dropTitle: 'Отпустите, чтобы закрепить и вернуть',
      dropHint: 'Диалог вернётся в основную область и закрепится вверху списка',
      openedNotice: 'Чат открыт в плавающем окне. Тяните за верхнюю ручку, чтобы переместить его; отпустите над левой рабочей областью, чтобы закрепить и вернуть.',
      pinningNotice: 'Возвращаем диалог и закрепляем его в рабочей области…',
      dockedNotice: 'Диалог возвращён и закреплён в рабочей области.',
      pinFailedPrefix: 'Диалог возвращён, но закрепление не удалось: ',
      pinUnavailable: 'Диалог возвращён; действие закрепления недоступно.',
      pinMissingSession: 'Диалог возвращён; не удалось определить текущую сессию для закрепления.',
      imageSelect: 'Выбрать изображения',
      imageSelectTitle: 'Выберите загруженные изображения для пакетного скачивания или сохранения',
      imageSelectActive: 'Выйти из выбора',
      imageSelectActiveTitle: 'Выйти из режима выбора изображений',
      imageToolbarLabel: 'Панель выбора изображений',
      selectedCount: 'Выбрано {count} / загружено в этот раз {total} изображений',
      noImages: 'В этот раз загружено 0 изображений.',
      selectAllLoaded: 'Выбрать все загруженные ({total})',
      clearAllLoaded: 'Снять выбор ({total})',
      selectAllLoadedTitle: 'Выбирает только загруженные в текущем представлении диалога изображения; прокрутите вверх, чтобы сначала подгрузить старые',
      loadedScopeHint: 'Учитываются только загруженные в этом представлении изображения; это не полная резервная копия диалога',
      batchDownload: 'Скачать выбранные',
      batchDownloadTitle: 'Скачать каждое выбранное исходное изображение отдельным файлом',
      batchSave: 'Сохранить в ZIP',
      batchSaveTitle: 'Сохранить выбранные изображения одним ZIP-архивом (только загруженные в этот раз; в Desktop откроется «Сохранить как»)',
      closeSelection: 'Закрыть',
      downloading: 'Скачивание {done}/{total}',
      saving: 'Упаковка {done}/{total}',
      nothingSelected: 'Сначала выберите хотя бы одно изображение.',
      downloadSaved: 'Записано {written}/{selected} исходных изображений (загружено в этот раз: {loaded})',
      downloadSavedPartial: 'Записано {written}/{selected} исходных изображений; не записано {failed}: {names} (загружено в этот раз: {loaded})',
      downloadRequested: 'Запрошено скачивание {requested}/{selected} изображений; браузер не подтверждает запись на диск (загружено в этот раз: {loaded})',
      downloadRequestedPartial: 'Запрошено скачивание {requested}/{selected} изображений; не удалось {failed}: {names} (загружено в этот раз: {loaded})',
      zipSavedPath: 'ZIP сохранён: записано {written}/{selected} изображений в {path} (загружено в этот раз: {loaded}; это не полная резервная копия диалога)',
      zipSavedPartialPath: 'ZIP сохранён: записано {written}/{selected} изображений в {path}; не записано {failed}: {names} (загружено в этот раз: {loaded})',
      zipDownloadRequested: 'Скачивается ZIP: записано {written}/{selected} изображений (загружено в этот раз: {loaded}; это не полная резервная копия диалога): {name}',
      zipDownloadPartial: 'Скачивается ZIP: записано {written}/{selected} изображений; не записано {failed}: {names} (загружено в этот раз: {loaded}): {name}',
      zipNothingRead: 'Не удалось прочитать ни одно выбранное изображение (0/{selected}); ZIP не создан: {names}',
      saveCancelled: 'Сохранение отменено; файл не записан.',
      saveFailedPrefix: 'Ошибка пакетного сохранения: ',
      selectHint: 'Нажимайте на загруженные изображения, чтобы выбрать их',
      handoff: 'Итоги',
      handoffTitle: 'Создать ZIP со сводкой итогов и открыть новый чат для продолжения',
      handoffBusy: 'Создаём ZIP со сводкой итогов…',
      handoffDone: 'Сводка создана и открыта в новом чате: сообщений — {messages}, загруженных изображений — {images}/{imageTotal}; ZIP: {path}',
      handoffDoneNoPath: 'Сводка создана и открыта в новом чате: сообщений — {messages}, загруженных изображений — {images}/{imageTotal}; начато скачивание ZIP: {name}',
      handoffPartialHistory: 'более ранняя история не загружена',
      handoffNoContent: 'В этом диалоге пока нет сообщений для сводки.',
      handoffFailedPrefix: 'Ошибка создания сводки: ',
      toastRole: 'status',
    }

    const CSS = `
html.${ACTIVE_CLASS} div:has(> [data-slot-factory="conversation.content"]) {
  position: relative !important;
  z-index: 18 !important;
  overflow: visible !important;
  background: transparent !important;
}
html.${ACTIVE_CLASS} div:has(> [data-slot-factory="conversation.content"]) > :not([data-slot-factory="conversation.content"]) {
  display: none !important;
}
html.${ACTIVE_CLASS} [data-conversation-content][data-conversation-variant="main"] {
  position: fixed !important;
  box-sizing: border-box !important;
  left: var(--dsh-chat-detach-left, 320px) !important;
  top: var(--dsh-chat-detach-top, 64px) !important;
  width: var(--dsh-chat-detach-width, 820px) !important;
  height: var(--dsh-chat-detach-height, 600px) !important;
  min-width: 0 !important;
  max-width: none !important;
  max-height: none !important;
  margin: 0 !important;
  padding-top: ${HEADER_HEIGHT}px !important;
  z-index: 18 !important;
  background: var(--dsw-alias-bg-base, #ffffff) !important;
  color: var(--dsw-alias-label-primary, #111111) !important;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32)) !important;
  border-radius: 14px !important;
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.24), 0 4px 14px rgba(0, 0, 0, 0.12) !important;
  overflow: hidden !important;
  contain: none !important;
}
.dsh-chat-detach-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #555555);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}
.dsh-chat-detach-trigger:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  color: var(--dsw-alias-label-primary, #111111);
  border-color: var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.2));
}
.dsh-chat-detach-trigger:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #3157e8);
  outline-offset: 1px;
}
.dsh-chat-detach-trigger.is-active {
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  color: var(--dsw-alias-label-primary-inverted, #ffffff);
  border-color: transparent;
}
.dsh-chat-detach-trigger svg { flex: none; }
.dsh-chat-detach-header {
  position: fixed;
  left: var(--dsh-chat-detach-left, 320px);
  top: var(--dsh-chat-detach-top, 64px);
  width: var(--dsh-chat-detach-width, 820px);
  height: ${HEADER_HEIGHT}px;
  box-sizing: border-box;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px 0 6px;
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #ffffff));
  color: var(--dsw-alias-label-primary, #111111);
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32));
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.2));
  border-radius: 14px 14px 0 0;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.06);
  pointer-events: auto;
  user-select: none;
  cursor: grab;
  container-type: inline-size;
}
.dsh-chat-detach-grip {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b8f96);
  cursor: inherit;
  touch-action: none;
}
.dsh-chat-detach-grip:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12)); color: var(--dsw-alias-label-primary, #111111); }
.dsh-chat-detach-grip:focus-visible, .dsh-chat-detach-resize:focus-visible, .dsh-chat-detach-dock:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #3157e8);
  outline-offset: 1px;
}
.dsh-chat-detach-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
}
.dsh-chat-detach-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.12));
  color: var(--dsw-alias-label-secondary, #555555);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
.dsh-chat-detach-title {
  min-width: 40px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary, #111111);
  font-size: 13px;
  font-weight: 600;
}
.dsh-chat-detach-hint {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, #8b8f96);
  font-size: 12px;
}
.dsh-chat-detach-dock {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  border-radius: 8px;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: var(--dsw-alias-label-primary, #111111);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.dsh-chat-detach-dock:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  border-color: var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.2));
}
.dsh-chat-detach-imagebtn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  border-radius: 8px;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: var(--dsw-alias-label-secondary, #555555);
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}
.dsh-chat-detach-imagebtn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  color: var(--dsw-alias-label-primary, #111111);
}
.dsh-chat-detach-imagebtn[aria-pressed="true"] {
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  color: var(--dsw-alias-label-primary-inverted, #ffffff);
  border-color: transparent;
}
.dsh-chat-detach-imagebtn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #3157e8);
  outline-offset: 1px;
}
.dsh-chat-detach-trigger:disabled,
.dsh-chat-detach-imagebtn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
html.dsh-image-select-active [data-conversation-content][data-conversation-variant="main"] [data-message-attachments] button[data-variant] {
  position: relative !important;
  cursor: pointer !important;
}
html.dsh-image-select-active [data-conversation-content][data-conversation-variant="main"] [data-message-attachments] button[data-variant]::after {
  content: '';
  position: absolute;
  top: 5px;
  left: 5px;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border: 2px solid rgba(255, 255, 255, 0.96);
  border-radius: 6px;
  background: rgba(17, 24, 39, 0.5);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  color: #ffffff;
  font: 700 13px/1 system-ui, sans-serif;
  z-index: 3;
  pointer-events: none;
}
html.dsh-image-select-active [data-conversation-content][data-conversation-variant="main"] [data-message-attachments] button[data-variant][data-dsh-image-selected="1"] {
  outline: 3px solid var(--dsw-alias-brand-primary, #3157e8) !important;
  outline-offset: -3px !important;
}
html.dsh-image-select-active [data-conversation-content][data-conversation-variant="main"] [data-message-attachments] button[data-variant][data-dsh-image-selected="1"]::after {
  content: '✓';
  background: var(--dsw-alias-brand-primary, #3157e8);
  border-color: #ffffff;
}
.dsh-chat-image-toolbar {
  position: fixed;
  z-index: 55;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  box-sizing: border-box;
  padding: 7px 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #ffffff));
  color: var(--dsw-alias-label-primary, #111111);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.2);
  font-size: 12px;
  line-height: 1;
  pointer-events: auto;
  transform: translateX(-50%);
}
.dsh-chat-image-toolbar-info {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 4px;
  font-weight: 600;
  white-space: nowrap;
}
.dsh-chat-image-toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary, #111111);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, opacity 0.14s ease;
}
.dsh-chat-image-toolbar-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
}
.dsh-chat-image-toolbar-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dsh-chat-image-toolbar-btn.is-primary {
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  color: var(--dsw-alias-label-primary-inverted, #ffffff);
  border-color: transparent;
}
.dsh-chat-image-toolbar-btn.is-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  opacity: 0.88;
}
.dsh-chat-image-toolbar-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #3157e8);
  outline-offset: 1px;
}
.dsh-chat-detach-resize {
  position: fixed;
  left: calc(var(--dsh-chat-detach-left, 320px) + var(--dsh-chat-detach-width, 820px) - 32px);
  top: calc(var(--dsh-chat-detach-top, 64px) + var(--dsh-chat-detach-height, 600px) - 32px);
  width: 32px;
  height: 32px;
  z-index: 32;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 6px;
  box-sizing: border-box;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b8f96);
  cursor: nwse-resize;
  touch-action: none;
}
.dsh-chat-detach-resize:hover { color: var(--dsw-alias-label-primary, #111111); }
.dsh-chat-detach-resize svg { display: block; pointer-events: none; }
.dsh-chat-detach-dropzone {
  position: fixed;
  z-index: 24;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  padding: 26px 16px 0;
  border: 2px dashed var(--dsw-alias-label-primary, #111111);
  border-radius: 16px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111111) 4%, transparent);
  color: var(--dsw-alias-label-primary, #111111);
  pointer-events: none;
  text-align: center;
}
.dsh-chat-detach-drop-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  color: var(--dsw-alias-label-primary-inverted, #ffffff);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}
.dsh-chat-detach-drop-title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
}
.dsh-chat-detach-drop-hint {
  max-width: 238px;
  color: var(--dsw-alias-label-secondary, #555555);
  font-size: 12px;
  line-height: 1.55;
}
.dsh-chat-detach-toast {
  position: fixed;
  z-index: 60;
  left: 50%;
  top: calc(var(--dsh-windows-titlebar-height, 0px) + 66px);
  bottom: auto;
  transform: translateX(-50%);
  max-width: min(620px, calc(100vw - 48px));
  box-sizing: border-box;
  padding: 10px 16px;
  border-radius: 10px;
  background: var(--dsw-alias-button-contrast-fill, #20242b);
  color: var(--dsw-alias-label-primary-inverted, #ffffff);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.28);
  font-size: 13px;
  line-height: 1.55;
  text-align: center;
  pointer-events: none;
  animation: dsh-chat-detach-toast-in 0.16s ease-out;
}
@keyframes dsh-chat-detach-toast-in {
  from { opacity: 0; transform: translate(-50%, -6px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}
@container (max-width: 650px) {
  .dsh-chat-detach-hint { display: none; }
}
@container (max-width: 430px) {
  .dsh-chat-detach-badge { display: none; }
  .dsh-chat-detach-dock { padding: 0 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-chat-detach-trigger, .dsh-chat-detach-dock, .dsh-chat-detach-imagebtn, .dsh-chat-image-toolbar-btn, .dsh-chat-detach-toast { transition: none; animation: none; }
}
`

    function clamp(value, lo, hi) {
      return Math.min(Math.max(value, lo), hi)
    }

    function readDomSessionId() {
      const el = document.querySelector('[data-conversation-content][data-conversation-variant="main"]')
      return el === null ? null : el.getAttribute('data-conversation-session')
    }

    function readTitlebarHeight() {
      const root = document.documentElement
      let value = parseFloat(getComputedStyle(root).getPropertyValue('--dsh-windows-titlebar-height'))
      if (!Number.isFinite(value)) {
        value = root.hasAttribute('data-windows-titlebar') ? 40 : (root.dataset.platform === 'darwin' ? 28 : 0)
      }
      return Math.max(0, value)
    }

    function getMetrics() {
      const overlay = document.querySelector('[data-shell-overlay]')
      const frame = overlay === null ? null : overlay.parentElement
      const rect = frame === null ? null : frame.getBoundingClientRect()
      const frameRect = rect === null
        ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight }
        : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
      const titlebar = readTitlebarHeight()
      const topSafe = Math.max(8, frameRect.top + titlebar + 10)
      const listArea = document.querySelector('[data-sidebar-list-area]')
      const listRect = listArea === null ? null : listArea.getBoundingClientRect()
      const collapsed = frame !== null && frame.hasAttribute('data-sidebar-collapsed')
      let sidebarRight = listRect !== null && listRect.width > 0 ? listRect.right : frameRect.left + (collapsed ? 64 : 276)
      sidebarRight = Math.max(sidebarRight, frameRect.left + 260)
      const drop = {
        left: Math.max(8, frameRect.left + 8),
        top: topSafe,
        right: Math.min(window.innerWidth - 8, sidebarRight),
        bottom: window.innerHeight - 8,
      }
      return { frameRect, titlebar, topSafe, sidebarRight, collapsed, drop }
    }

    function defaultRect() {
      const m = getMetrics()
      const gap = 16
      const availableWidth = window.innerWidth - m.drop.right - gap * 2
      const w = Math.max(Math.min(360, window.innerWidth - 24), Math.min(820, availableWidth))
      const maxH = Math.max(300, window.innerHeight - m.topSafe - 56)
      const h = Math.min(660, maxH)
      const x = Math.max(m.drop.right + gap, Math.round((window.innerWidth - w) / 2))
      const y = m.topSafe + 12
      return normalizeRestRect({ x, y, w, h })
    }

    function clampRect(rect) {
      const m = getMetrics()
      const maxW = Math.max(320, window.innerWidth - 16)
      const minW = Math.min(420, maxW)
      const w = clamp(Number(rect.w) || 760, minW, maxW)
      const maxH = Math.max(300, window.innerHeight - m.topSafe - 48)
      const minH = Math.min(340, maxH)
      const h = clamp(Number(rect.h) || 600, minH, maxH)
      const maxX = Math.max(8, window.innerWidth - w - 8)
      const x = clamp(Number(rect.x) || 0, 8, maxX)
      const maxY = Math.max(m.topSafe, window.innerHeight - h - 44)
      const y = clamp(Number(rect.y) || 0, m.topSafe, maxY)
      return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
    }

    function normalizeRestRect(rect) {
      const m = getMetrics()
      const r = clampRect(rect)
      const available = window.innerWidth - m.drop.right
      if (available >= 440) r.x = Math.max(r.x, Math.round(m.drop.right + 8))
      r.x = clamp(r.x, 8, Math.max(8, window.innerWidth - r.w - 8))
      return clampRect(r)
    }

    function clampDragRect(rect) {
      const m = getMetrics()
      const w = clamp(rect.w, 360, Math.max(360, window.innerWidth - 16))
      const h = clamp(rect.h, 300, Math.max(300, window.innerHeight - 56))
      return {
        w,
        h,
        x: clamp(rect.x, -w + 160, window.innerWidth - 160),
        y: clamp(rect.y, m.topSafe, Math.max(m.topSafe, window.innerHeight - 72)),
      }
    }

    function isInRect(x, y, rect) {
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
    }

    function loadState() {
      const empty = { floating: false, rect: null, currentSessionId: null, currentTitle: '', notice: null }
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return empty
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return empty
        let rect = null
        const r = parsed.rect
        if (r !== null && typeof r === 'object' && [r.x, r.y, r.w, r.h].every(value => Number.isFinite(value))) {
          rect = { x: r.x, y: r.y, w: r.w, h: r.h }
        }
        return {
          floating: parsed.floating === true && rect !== null,
          rect,
          currentSessionId: typeof parsed.currentSessionId === 'string' ? parsed.currentSessionId : null,
          currentTitle: '',
          notice: null,
        }
      } catch (_error) {
        return empty
      }
    }

    function installStyles() {
      const id = '@local/dsh-chat-detach/styles'
      const existing = document.querySelector('style[data-dsh-chat-detach-css]')
      if (existing !== null) return () => {}
      const tag = document.createElement('style')
      tag.dataset.dshChatDetachCss = id
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => { if (tag.isConnected) tag.remove() }
    }

    function createController(ctx, t) {
      let state = loadState()
      let noticeTimer = null
      const listeners = new Set()
      const emit = () => { for (const listener of listeners) listener() }

      function persist() {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            floating: state.floating,
            rect: state.rect,
            currentSessionId: state.currentSessionId,
          }))
        } catch (_error) {
          // Storage can be unavailable in private contexts; the in-memory dialog still works.
        }
      }

      function setVars(rect) {
        const root = document.documentElement
        root.style.setProperty('--dsh-chat-detach-left', rect.x + 'px')
        root.style.setProperty('--dsh-chat-detach-top', rect.y + 'px')
        root.style.setProperty('--dsh-chat-detach-width', rect.w + 'px')
        root.style.setProperty('--dsh-chat-detach-height', rect.h + 'px')
      }

      function applyDom() {
        const root = document.documentElement
        if (state.floating && state.rect !== null) {
          root.classList.add(ACTIVE_CLASS)
          setVars(state.rect)
        } else {
          root.classList.remove(ACTIVE_CLASS)
        }
        syncBodyReference()
      }

      function syncBodyReference(active = state.floating && state.rect !== null) {
        const body = document.querySelector('[data-conversation-content][data-conversation-variant="main"]')
        if (body === null) return
        const owned = body.hasAttribute('data-dsh-chat-detach-body')
        if (active) {
          if (body.id !== 'dsh-chat-detach-body') {
            if (!owned) body.setAttribute('data-dsh-chat-detach-prev-id', body.id || '')
            body.id = 'dsh-chat-detach-body'
            body.setAttribute('data-dsh-chat-detach-body', '')
          }
          body.setAttribute('role', 'dialog')
          body.setAttribute('aria-label', t('dialogLabel'))
        } else if (owned) {
          body.removeAttribute('data-dsh-chat-detach-body')
          body.removeAttribute('role')
          body.removeAttribute('aria-label')
          const previous = body.getAttribute('data-dsh-chat-detach-prev-id')
          body.removeAttribute('data-dsh-chat-detach-prev-id')
          if (previous) body.id = previous
          else body.removeAttribute('id')
        }
      }

      function setState(patch, options = {}) {
        state = Object.assign({}, state, patch)
        if (options.save !== false) persist()
        applyDom()
        emit()
      }

      function setNotice(text) {
        if (noticeTimer !== null) clearTimeout(noticeTimer)
        setState({ notice: text }, { save: false })
        if (text) {
          noticeTimer = window.setTimeout(() => {
            noticeTimer = null
            if (state.notice === text) setState({ notice: null }, { save: false })
          }, 4200)
        }
      }

      function getTitleFor(sessionId) {
        if (sessionId === null || sessionId === undefined) return t('fallbackTitle')
        const snapshot = ctx.sessions.list.getSnapshot()
        const summary = snapshot.byId[sessionId]
        return (summary && summary.displayTitle) || state.currentTitle || t('fallbackTitle')
      }

      function open(sessionId, title) {
        const rect = state.rect === null ? defaultRect() : normalizeRestRect(state.rect)
        state = Object.assign({}, state, {
          floating: true,
          rect,
          currentSessionId: sessionId || state.currentSessionId || readDomSessionId(),
          currentTitle: title || state.currentTitle || '',
        })
        persist()
        applyDom()
        emit()
        setNotice(t('openedNotice'))
      }

      function previewRect(rect) {
        setVars(rect)
      }

      function updateRect(rect) {
        setState({ rect: normalizeRestRect(rect) })
      }

      function getRect() {
        return state.rect
      }

      async function dockAndPin(sessionIdOverride) {
        try {
          if (!state.floating) return
          const sessionId = sessionIdOverride || state.currentSessionId || readDomSessionId()
          const m = getMetrics()
          setState({ floating: false, notice: null })
          if (m.collapsed) {
            try { ctx.layout.toggleSidebar() } catch (_error) {}
          }
          if (!sessionId) {
            setNotice(t('pinMissingSession'))
            return
          }
          const service = ctx.get ? ctx.get('uiWorkspace') : ctx.uiWorkspace
          let fallback
          try { fallback = ctx.get ? ctx.get('workspaces') : undefined } catch (_error) {}
          const pin = typeof service?.pinSession === 'function'
            ? service.pinSession.bind(service)
            : (typeof fallback?.pinSession === 'function' ? fallback.pinSession.bind(fallback) : null)
          if (pin === null) {
            setNotice(t('pinUnavailable'))
            return
          }
          setNotice(t('pinningNotice'))
          try {
            await pin(sessionId)
            setNotice(t('dockedNotice'))
          } catch (error) {
            setNotice(t('pinFailedPrefix') + (error && error.message ? error.message : String(error)))
          }
        } catch (error) {
          setNotice(t('pinFailedPrefix') + (error && error.message ? error.message : String(error)))
        }
      }

      function normalizeAfterDrag(rect) {
        return normalizeRestRect(rect)
      }

      function reflow() {
        if (!state.floating || state.rect === null) return
        const next = normalizeRestRect(state.rect)
        if (next.x !== state.rect.x || next.y !== state.rect.y || next.w !== state.rect.w || next.h !== state.rect.h) {
          setState({ rect: next })
        } else {
          applyDom()
        }
      }

      applyDom()
      const onResize = () => reflow()
      window.addEventListener('resize', onResize)

      return {
        getState: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        subscribeSessions: (listener) => ctx.sessions.list.subscribe(listener),
        getSessionsSnapshot: () => ctx.sessions.list.getSnapshot(),
        setCurrentSession: (sessionId, title) => {
          const nextTitle = title || ''
          if (state.currentSessionId === sessionId && state.currentTitle === nextTitle) return
          state = Object.assign({}, state, { currentSessionId: sessionId, currentTitle: nextTitle })
          persist()
          emit()
        },
        getTitleFor,
        open,
        previewRect,
        updateRect,
        getRect,
        dockAndPin,
        setNotice,
        getMetrics,
        getDropRect: () => getMetrics().drop,
        defaultRect,
        clampDragRect,
        normalizeAfterDrag,
        getResizeBounds: (origin) => ({
          maxW: Math.max(360, window.innerWidth - origin.x - 8),
          maxH: Math.max(300, window.innerHeight - origin.y - 48),
        }),
        dispose: () => {
          window.removeEventListener('resize', onResize)
          if (noticeTimer !== null) clearTimeout(noticeTimer)
          noticeTimer = null
          listeners.clear()
          const root = document.documentElement
          root.classList.remove(ACTIVE_CLASS)
          syncBodyReference(false)
          root.style.removeProperty('--dsh-chat-detach-left')
          root.style.removeProperty('--dsh-chat-detach-top')
          root.style.removeProperty('--dsh-chat-detach-width')
          root.style.removeProperty('--dsh-chat-detach-height')
        },
      }
    }

    function sleep(ms) {
      return new Promise(resolve => setTimeout(resolve, ms))
    }

    function anchorDownload(href, name) {
      const anchor = document.createElement('a')
      anchor.href = href
      anchor.download = name
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    }

    function extensionFromMime(mediaType) {
      const type = String(mediaType || '').toLowerCase().split(';')[0].trim()
      return {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/bmp': 'bmp',
        'image/svg+xml': 'svg',
        'image/avif': 'avif',
        'image/tiff': 'tif',
      }[type] || ''
    }

    function uniqueImageName(raw, mediaType, used, index) {
      let name = String(raw || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ')
      name = name.replace(/^\.+|\.+$/g, '')
      if (name === '') name = 'image-' + String(index + 1).padStart(3, '0')
      const ext = extensionFromMime(mediaType)
      if (ext !== '' && !/\.[a-z0-9]{1,8}$/i.test(name)) name += '.' + ext
      if (name.length > 160) {
        const dot = name.lastIndexOf('.')
        const suffix = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : ''
        name = name.slice(0, 160 - suffix.length) + suffix
      }
      const dot = name.lastIndexOf('.')
      const stem = dot > 0 ? name.slice(0, dot) : name
      const suffix = dot > 0 ? name.slice(dot) : ''
      let candidate = name
      let counter = 2
      while (used.has(candidate.toLowerCase())) {
        candidate = stem + ' (' + counter + ')' + suffix
        counter++
      }
      used.add(candidate.toLowerCase())
      return candidate
    }

    let crcTable = null
    function crc32(bytes) {
      if (crcTable === null) {
        crcTable = new Uint32Array(256)
        for (let n = 0; n < 256; n++) {
          let c = n
          for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
          crcTable[n] = c >>> 0
        }
      }
      let c = 0xFFFFFFFF
      for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8)
      return (c ^ 0xFFFFFFFF) >>> 0
    }

    function buildZipBlob(entries) {
      const encoder = new TextEncoder()
      const now = new Date()
      const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F)
      const dosDate = (((Math.max(0, now.getFullYear() - 1980)) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F)
      const chunks = []
      const centralChunks = []
      let offset = 0
      let centralSize = 0
      for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name)
        const data = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes)
        const crc = crc32(data)
        const local = new Uint8Array(30 + nameBytes.length)
        const lv = new DataView(local.buffer)
        lv.setUint32(0, 0x04034b50, true)
        lv.setUint16(4, 20, true)
        lv.setUint16(6, 0x0800, true)
        lv.setUint16(8, 0, true)
        lv.setUint16(10, dosTime, true)
        lv.setUint16(12, dosDate, true)
        lv.setUint32(14, crc, true)
        lv.setUint32(18, data.length, true)
        lv.setUint32(22, data.length, true)
        lv.setUint16(26, nameBytes.length, true)
        lv.setUint16(28, 0, true)
        local.set(nameBytes, 30)

        const central = new Uint8Array(46 + nameBytes.length)
        const cv = new DataView(central.buffer)
        cv.setUint32(0, 0x02014b50, true)
        cv.setUint16(4, 20, true)
        cv.setUint16(6, 20, true)
        cv.setUint16(8, 0x0800, true)
        cv.setUint16(10, 0, true)
        cv.setUint16(12, dosTime, true)
        cv.setUint16(14, dosDate, true)
        cv.setUint32(16, crc, true)
        cv.setUint32(20, data.length, true)
        cv.setUint32(24, data.length, true)
        cv.setUint16(28, nameBytes.length, true)
        cv.setUint16(30, 0, true)
        cv.setUint16(32, 0, true)
        cv.setUint16(34, 0, true)
        cv.setUint16(36, 0, true)
        cv.setUint32(38, 0, true)
        cv.setUint32(42, offset, true)
        central.set(nameBytes, 46)

        chunks.push(local, data)
        centralChunks.push(central)
        centralSize += central.length
        offset += local.length + data.length
      }
      const end = new Uint8Array(22)
      const ev = new DataView(end.buffer)
      ev.setUint32(0, 0x06054b50, true)
      ev.setUint16(4, 0, true)
      ev.setUint16(6, 0, true)
      ev.setUint16(8, entries.length, true)
      ev.setUint16(10, entries.length, true)
      ev.setUint32(12, centralSize, true)
      ev.setUint32(16, offset, true)
      ev.setUint16(20, 0, true)
      return new Blob([...chunks, ...centralChunks, end], { type: 'application/zip' })
    }

    async function readImageBlob(url) {
      try {
        const response = await fetch(url, { credentials: 'include' })
        if (response.ok) {
          const blob = await response.blob()
          if (blob.size > 0) return blob
        }
      } catch (_error) {}
      const image = new Image()
      image.decoding = 'async'
      image.src = url
      await new Promise((resolve, reject) => {
        if (image.complete && image.naturalWidth > 0) { resolve(); return }
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('Image could not be loaded'))
      })
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth || 1
      canvas.height = image.naturalHeight || 1
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('Canvas is unavailable')
      context.drawImage(image, 0, 0)
      return await new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob === null ? reject(new Error('Image conversion failed')) : resolve(blob), 'image/png')
      })
    }

    function imageItems() {
      const root = document.querySelector('[data-conversation-content][data-conversation-variant="main"]')
      if (root === null) return []
      const frames = root.querySelectorAll('[data-message-attachments] button[data-variant]')
      const items = []
      const seen = new Set()
      for (const frame of frames) {
        const image = frame.querySelector('img')
        if (image === null) continue
        const src = image.currentSrc || image.src
        if (!src || seen.has(src)) continue
        seen.add(src)
        const alt = (image.getAttribute('alt') || '').trim()
        const name = alt !== '' ? alt : 'image-' + String(items.length + 1).padStart(3, '0') + '.png'
        items.push({ key: src, src, name, frame })
      }
      return items
    }

    function createImageController(ctx, t, notify) {
      let state = { active: false, selected: [], total: 0, busy: null, progress: { done: 0, total: 0 }, sessionId: null }
      const listeners = new Set()
      let observer = null
      let raf = null
      const emit = () => { for (const listener of listeners) listener() }

      function mainRoot() {
        return document.querySelector('[data-conversation-content][data-conversation-variant="main"]')
      }

      function clearFrameMarks() {
        const frames = document.querySelectorAll('[data-conversation-content][data-conversation-variant="main"] [data-message-attachments] button[data-variant]')
        for (const frame of frames) {
          frame.removeAttribute('data-dsh-image-selected')
          frame.removeAttribute('aria-pressed')
        }
      }

      function syncSelection() {
        const items = imageItems()
        const existing = new Set(items.map(item => item.key))
        const selected = state.selected.filter(key => existing.has(key))
        const selectedSet = new Set(selected)
        for (const item of items) {
          const frame = item.frame
          if (selectedSet.has(item.key)) {
            frame.setAttribute('data-dsh-image-selected', '1')
            frame.setAttribute('aria-pressed', 'true')
          } else {
            frame.removeAttribute('data-dsh-image-selected')
            frame.setAttribute('aria-pressed', 'false')
          }
        }
        if (selected.length !== state.selected.length || state.total !== items.length) {
          state = Object.assign({}, state, { selected, total: items.length })
          emit()
        }
        return items
      }

      function scheduleSync() {
        if (raf !== null) return
        raf = requestAnimationFrame(() => {
          raf = null
          if (state.active) syncSelection()
        })
      }

      function setActive(active) {
        if (state.active === active) return
        if (active) {
          state = Object.assign({}, state, { active: true, selected: [], total: 0 })
          document.documentElement.classList.add('dsh-image-select-active')
          const root = mainRoot()
          if (root !== null && observer === null) {
            observer = new MutationObserver(scheduleSync)
            observer.observe(root, { childList: true, subtree: true })
          }
          syncSelection()
          emit()
        } else {
          if (raf !== null) { cancelAnimationFrame(raf); raf = null }
          if (observer !== null) { observer.disconnect(); observer = null }
          document.documentElement.classList.remove('dsh-image-select-active')
          clearFrameMarks()
          state = Object.assign({}, state, { active: false, selected: [], total: 0, busy: null })
          emit()
        }
      }

      function setSession(sessionId) {
        if (state.sessionId === sessionId) return
        if (state.active) setActive(false)
        state = Object.assign({}, state, { sessionId: sessionId || null, selected: [], total: 0 })
        emit()
      }

      function toggleKey(key) {
        const selected = new Set(state.selected)
        if (selected.has(key)) selected.delete(key)
        else selected.add(key)
        state = Object.assign({}, state, { selected: Array.from(selected) })
        syncSelection()
        emit()
      }

      function onDocumentClick(event) {
        if (!state.active) return
        const target = event.target instanceof Element ? event.target : null
        if (target === null) return
        const frame = target.closest('[data-message-attachments] button[data-variant]')
        if (frame === null) return
        const root = mainRoot()
        if (root === null || !root.contains(frame)) return
        const image = frame.querySelector('img')
        if (image === null) return
        const src = image.currentSrc || image.src
        if (!src) return
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        toggleKey(src)
      }

      function selectedItems() {
        const items = syncSelection()
        const selected = new Set(state.selected)
        return items.filter(item => selected.has(item.key))
      }

      function setBusy(busy, done, total) {
        state = Object.assign({}, state, { busy, progress: { done, total } })
        emit()
      }

      function selectAll() {
        if (state.total === 0) return
        const allKeys = imageItems().map(item => item.key)
        state = Object.assign({}, state, { selected: state.selected.length === allKeys.length ? [] : allKeys })
        syncSelection()
        emit()
      }

      async function batchDownload() {
        if (state.busy !== null) return
        const items = selectedItems()
        if (items.length === 0) { notify(t('nothingSelected')); return }
        const selected = items.length
        const loaded = state.total
        const actions = ctx.get ? ctx.get('fileActions') : undefined
        const used = new Set()
        const failures = []
        let confirmed = 0
        let requested = 0
        setBusy('download', 0, items.length)
        try {
          for (let i = 0; i < items.length; i++) {
            setBusy('download', i, items.length)
            const name = uniqueImageName(items[i].name, '', used, i)
            let handled = false
            if (actions && typeof actions.save === 'function') {
              try {
                const result = await actions.save({ url: items[i].src, name }, 'download')
                if (result && result.status === 'saved') {
                  confirmed++
                  handled = true
                } else if (result && result.status === 'requested') {
                  requested++
                  handled = true
                }
              } catch (_error) {
                handled = false
              }
            }
            if (!handled) {
              try {
                anchorDownload(items[i].src, name)
                await sleep(100)
                requested++
                handled = true
              } catch (_error) {
                handled = false
              }
            }
            if (!handled) failures.push(items[i].name)
            await sleep(50)
          }
          setBusy('download', items.length, items.length)
          const names = failures.slice(0, 3).join(', ') + (failures.length > 3 ? '…' : '')
          if (requested > 0 && confirmed === 0) {
            notify(failures.length > 0
              ? t('downloadRequestedPartial', { requested, selected, failed: failures.length, names, loaded })
              : t('downloadRequested', { requested, selected, loaded }))
          } else {
            const written = confirmed + requested
            notify(failures.length > 0
              ? t('downloadSavedPartial', { written, selected, failed: failures.length, names, loaded })
              : t('downloadSaved', { written, selected, loaded }))
          }
        } finally {
          setBusy(null, items.length, items.length)
        }
      }

      async function batchSave() {
        if (state.busy !== null) return
        const items = selectedItems()
        if (items.length === 0) { notify(t('nothingSelected')); return }
        const selected = items.length
        const loaded = state.total
        setBusy('save', 0, items.length)
        try {
          const entries = []
          const used = new Set()
          const failures = []
          for (let i = 0; i < items.length; i++) {
            setBusy('save', i, items.length)
            try {
              const blob = await readImageBlob(items[i].src)
              const bytes = new Uint8Array(await blob.arrayBuffer())
              entries.push({ name: uniqueImageName(items[i].name, blob.type, used, i), bytes })
            } catch (_error) {
              failures.push(items[i].name)
            }
            setBusy('save', i + 1, items.length)
          }
          const names = failures.slice(0, 3).join(', ') + (failures.length > 3 ? '…' : '')
          if (entries.length === 0) {
            notify(t('saveFailedPrefix') + t('zipNothingRead', { selected, names }))
            return
          }
          const now = new Date()
          const pad = value => String(value).padStart(2, '0')
          const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
          const zipName = `DSH-images-${stamp}.zip`
          const encoder = new TextEncoder()
          const manifest = [
            'DeepSeek Harness — dsh-chat-detach image batch export',
            'Generated: ' + now.toISOString(),
            'Uploaded images loaded in this selection pass: ' + loaded,
            'Selected uploaded images: ' + selected,
            'Images written into this ZIP: ' + entries.length + '/' + selected,
            'Skipped / unreadable images: ' + (failures.length > 0 ? failures.join(', ') : 'none'),
            '',
            'Scope: only user-uploaded images currently loaded in the conversation view were considered.',
            'Older history images that were not loaded are not included. This ZIP is not a complete conversation backup.',
            'Duplicate file names are automatically numbered so no image overwrites another.',
            '',
            '说明：本 ZIP 只包含本次已加载对话视图中已选的用户上传图片，不是完整会话备份。',
            '更早的历史图片未加载时不在其中；同名文件已自动编号，不会互相覆盖。',
            '',
            'DeepSeek Harness — dsh-chat-detach: пакетное сохранение изображений',
            'Загружено изображений в этот раз: ' + loaded,
            'Выбрано изображений: ' + selected,
            'Записано изображений в ZIP: ' + entries.length + '/' + selected,
            'Пропущено / не прочитано: ' + (failures.length > 0 ? failures.join(', ') : 'нет'),
            'Область действия: учитываются только загруженные пользовательские изображения в текущем представлении диалога.',
            'Старые изображения, которые ещё не загружены, в архив не входят. Этот ZIP не является полной резервной копией диалога.',
            'Одинаковые имена файлов нумеруются автоматически и не перезаписывают друг друга.',
          ].join('\r\n')
          const zipBlob = buildZipBlob([...entries, { name: 'DSH-IMAGES-README.txt', bytes: encoder.encode(manifest) }])
          const actions = ctx.get ? ctx.get('fileActions') : undefined
          let result = null
          if (actions && typeof actions.save === 'function') {
            const blobUrl = URL.createObjectURL(zipBlob)
            try {
              result = await actions.save(
                { url: blobUrl, name: zipName, mediaType: 'application/zip' },
                actions.canSaveAs === true ? 'saveAs' : 'download',
              )
            } catch (_error) {
              result = null
            } finally {
              setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
            }
          }
          if (result === null) {
            const blobUrl = URL.createObjectURL(zipBlob)
            anchorDownload(blobUrl, zipName)
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
            result = { status: 'requested' }
          }
          if (result.status === 'cancelled') {
            notify(t('saveCancelled'))
          } else if (result.status === 'saved' && result.path) {
            notify(failures.length > 0
              ? t('zipSavedPartialPath', { written: entries.length, selected, failed: failures.length, names, loaded, path: result.path })
              : t('zipSavedPath', { written: entries.length, selected, loaded, path: result.path }))
          } else {
            notify(failures.length > 0
              ? t('zipDownloadPartial', { written: entries.length, selected, failed: failures.length, names, loaded, name: zipName })
              : t('zipDownloadRequested', { written: entries.length, selected, loaded, name: zipName }))
          }
        } catch (error) {
          notify(t('saveFailedPrefix') + (error && error.message ? error.message : String(error)))
        } finally {
          setBusy(null, items.length, items.length)
        }
      }

      document.addEventListener('click', onDocumentClick, true)

      return {
        getState: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        setSession,
        toggle: () => setActive(!state.active),
        setActive,
        selectAll,
        batchDownload,
        batchSave,
        dispose: () => {
          document.removeEventListener('click', onDocumentClick, true)
          setActive(false)
          if (observer !== null) { observer.disconnect(); observer = null }
          document.documentElement.classList.remove('dsh-image-select-active')
          clearFrameMarks()
          listeners.clear()
        },
      }
    }

    function useDetachState(controller) {
      return React.useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)
    }

    const HANDOFF_COMMANDS = new Set(['成果总结', '/成果总结'])

    function normalizeHandoffCommand(value) {
      return String(value || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\u00a0/g, ' ')
        .trim()
        .replace(/[。.!！]+$/g, '')
        .trim()
    }

    function textFromBlocks(content) {
      if (!Array.isArray(content)) return ''
      return content
        .filter(block => block && block.type === 'text' && typeof block.text === 'string')
        .map(block => block.text)
        .join('\n\n')
        .trim()
    }

    function truncateText(value, max) {
      const text = String(value || '').trim()
      if (text.length <= max) return text
      return text.slice(0, Math.max(0, max - 1)).replace(/\s+\S*$/, '') + '…'
    }

    function humanTime(ms) {
      if (!Number.isFinite(ms)) return ''
      const d = new Date(ms)
      const pad = n => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    }

    function extractWindowsPaths(text) {
      if (typeof text !== 'string' || text === '') return []
      const result = []
      const re = /[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*[^\\/:*?"<>|\r\n]+?\.[A-Za-z0-9]{1,12}/g
      let match
      while ((match = re.exec(text)) !== null) {
        const cleaned = match[0].replace(/[.,;:!?)\]}，。；：！？）】》]+$/g, '')
        if (cleaned.length > 3 && cleaned.length <= 260) result.push(cleaned)
        if (result.length >= 40) break
      }
      return result
    }

    function stringValuesDeep(value, out = [], depth = 0) {
      if (depth > 6 || out.length > 1200) return out
      if (typeof value === 'string') out.push(value)
      else if (Array.isArray(value)) for (const item of value) stringValuesDeep(item, out, depth + 1)
      else if (value && typeof value === 'object') for (const item of Object.values(value)) stringValuesDeep(item, out, depth + 1)
      return out
    }

    function createHandoffController(ctx, t, notify) {
      let state = { busy: false }
      const listeners = new Set()
      const emit = () => { for (const listener of listeners) listener() }
      const setBusy = busy => {
        if (state.busy === busy) return
        state = { busy }
        emit()
      }

      function composerText(card) {
        const editor = card ? card.querySelector('[data-composer-input]') : null
        if (!editor) return ''
        return normalizeHandoffCommand(editor.innerText || editor.textContent || '')
      }

      function clearComposer(sessionId) {
        try {
          const conversation = ctx.get('conversation')
          const scope = ctx.sessions.scope(sessionId)
          const input = conversation?.input && scope ? conversation.input.for(scope) : null
          if (!input) return
          const ids = input.state?.getSnapshot?.().attachmentIds || []
          for (const id of ids) {
            try { input.removeAttachment(id) } catch (_error) {}
          }
          input.setDraft('')
        } catch (_error) {}
      }

      function triggerFromCard(card, event) {
        if (state.busy) return false
        const sessionId = card ? card.getAttribute('data-composer-session') : null
        if (!sessionId || !HANDOFF_COMMANDS.has(composerText(card))) return false
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        clearComposer(sessionId)
        void run(sessionId)
        return true
      }

      function onKeyDown(event) {
        if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing) return
        const target = event.target instanceof Element ? event.target : null
        const card = target?.closest?.('[data-composer-card]')
        if (!card) return
        triggerFromCard(card, event)
      }

      function onClick(event) {
        const target = event.target instanceof Element ? event.target : null
        if (!target) return
        const button = target.closest('[data-composer-card] button[aria-busy]')
        if (!button || button.disabled) return
        const card = button.closest('[data-composer-card]')
        triggerFromCard(card, event)
      }

      async function buildHandoff(sessionId) {
        const listState = ctx.sessions.list.getSnapshot()
        const sourceSummary = listState.byId[sessionId]
        const title = sourceSummary?.displayTitle || sourceSummary?.title || sessionId
        const workspaceState = ctx.get('workspaces')?.list?.getSnapshot?.()
        const workspace = workspaceState?.items?.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
        const workspaceId = workspace?.workspaceId
        const workspaceTitle = workspace?.title || ''
        const cwd = sourceSummary?.cwd || ''

        const reference = ctx.sessions.retain(sessionId, {
          source: 'chatDetachHandoff',
          facets: { conversation: true },
          connection: true,
        })
        await reference.ready
        try {
          const binding = reference.binding
          const session = binding.session
          const startedAt = Date.now()
          let pages = 0
          while (session.getSnapshot().hasMore && pages < 160 && Date.now() - startedAt < 25000) {
            await session.loadOlder()
            pages++
            await sleep(10)
          }
          const eventWindow = binding.eventSource.getSnapshot()
          const entries = [...eventWindow.entries]
            .filter(entry => entry && entry.type === 'event' && entry.event)
            .sort((a, b) => (a.event.seq || 0) - (b.event.seq || 0))
          const historyComplete = !eventWindow.hasMore

          const messages = []
          const imageAttachments = []
          const imageSeen = new Set()
          const uploadedFiles = []
          const fileSeen = new Set()
          const filePaths = []
          const pathSeen = new Set()
          const addPath = value => {
            for (const path of extractWindowsPaths(value)) {
              if (pathSeen.has(path) || filePaths.length >= 80) continue
              pathSeen.add(path)
              filePaths.push(path)
            }
          }
          const collectImages = (blocks, output) => {
            for (const block of blocks || []) {
              if (!block || block.type !== 'image' || !block.attachment) continue
              const attachment = block.attachment
              const key = attachment.attachmentId || attachment.id || JSON.stringify(attachment)
              if (!imageSeen.has(key)) {
                imageSeen.add(key)
                imageAttachments.push(attachment)
              }
              output.push({ name: attachment.name || 'image', mediaType: attachment.mediaType || '', key })
            }
          }
          const collectFiles = (blocks, output) => {
            for (const block of blocks || []) {
              if (!block || block.type !== 'file' || !block.attachment) continue
              const attachment = block.attachment
              const key = `${attachment.name || 'file'}:${attachment.bytes || 0}`
              if (!fileSeen.has(key)) {
                fileSeen.add(key)
                uploadedFiles.push({ name: attachment.name || 'file', bytes: attachment.bytes || 0 })
              }
              output.push({ name: attachment.name || 'file', bytes: attachment.bytes || 0, key })
            }
          }
          const collectToolCalls = (blocks, output) => {
            for (const block of blocks || []) {
              if (!block || block.type !== 'tool-call') continue
              const rawArgs = typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? '')
              const call = { name: String(block.name || 'tool'), arguments: truncateText(rawArgs, 4000) }
              output.push(call)
            }
          }

          for (const entry of entries) {
            const event = entry.event
            if (event.type === 'user/message') {
              const message = event.data
              if (!message || (message.source && message.source.kind && message.source.kind !== 'user')) continue
              const text = textFromBlocks(message.content)
              const images = []
              const files = []
              collectImages(message.content, images)
              collectFiles(message.content, files)
              if (text || images.length > 0 || files.length > 0) {
                messages.push({ role: 'user', seq: event.seq, time: event.time, text, images, files })
                addPath(text)
              }
            } else if (event.type === 'assistant/message') {
              const message = event.data?.message
              if (!message) continue
              const text = textFromBlocks(message.content)
              const toolCalls = []
              collectToolCalls(message.content, toolCalls)
              if (text || toolCalls.length > 0) {
                messages.push({ role: 'assistant', seq: event.seq, time: event.time, text, toolCalls })
                addPath(text)
                for (const call of toolCalls) {
                  addPath(call.arguments)
                  try {
                    for (const value of stringValuesDeep(JSON.parse(call.arguments))) addPath(value)
                  } catch (_error) {}
                }
              }
            }
          }
          if (messages.length === 0) throw new Error(t('handoffNoContent'))

          const imageEntries = []
          const usedImageNames = new Set()
          const maxImages = 60
          const maxImageBytes = 60 * 1024 * 1024
          let imageBytes = 0
          let skippedImages = 0
          const uiConversation = ctx.get('uiConversation')
          for (let i = 0; i < imageAttachments.length; i++) {
            if (imageEntries.length >= maxImages || imageBytes >= maxImageBytes) {
              skippedImages += imageAttachments.length - i
              break
            }
            try {
              if (!uiConversation || typeof uiConversation.imageUrl !== 'function') throw new Error('image loader unavailable')
              const url = await uiConversation.imageUrl(sessionId, imageAttachments[i])
              const blob = await readImageBlob(url)
              if (imageBytes + blob.size > maxImageBytes) {
                skippedImages++
                continue
              }
              const bytes = new Uint8Array(await blob.arrayBuffer())
              const base = imageAttachments[i].name || ('image-' + String(i + 1).padStart(3, '0'))
              const name = uniqueImageName(base, blob.type, usedImageNames, i)
              imageEntries.push({ name: 'uploaded-images/' + name, bytes })
              imageBytes += bytes.length
            } catch (_error) {
              skippedImages++
            }
          }

          const now = new Date()
          const pad = value => String(value).padStart(2, '0')
          const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
          const zipName = `成果总结-${stamp}.zip`
          const userMessages = messages.filter(message => message.role === 'user')
          const assistantMessages = messages.filter(message => message.role === 'assistant' && message.text.trim() !== '')
          const coverage = historyComplete
            ? '完整（已加载全部历史消息）'
            : `部分（仍有更早历史未加载；${t('handoffPartialHistory')}）`
          const seqs = messages.map(message => message.seq).filter(Number.isFinite)
          const seqRange = seqs.length > 0 ? `${Math.min(...seqs)}–${Math.max(...seqs)}` : '—'

          const summaryLines = [
            '# 成果总结',
            '',
            `- 生成时间：${humanTime(now.getTime())}`,
            `- 原会话：${title}`,
            `- Session ID：${sessionId}`,
            `- 工作区：${workspaceTitle || '(未记录)'}${cwd ? ' — ' + cwd : ''}`,
            `- 历史读取：${coverage}；已读取消息 ${messages.length} 条（seq ${seqRange}）`,
            `- 上传图片：共 ${imageAttachments.length} 张，压缩包包含 ${imageEntries.length} 张，未包含/跳过 ${skippedImages} 张`,
            `- 上传文件（非图片）：${uploadedFiles.length > 0 ? uploadedFiles.map(file => file.name).join('、') : '无'}`,
            '',
            '## 一、最近用户请求（按时间顺序）',
            '',
          ]
          if (userMessages.length === 0) summaryLines.push('（没有用户文本消息）')
          for (const message of userMessages.slice(-6)) {
            summaryLines.push(`### ${humanTime(message.time)}（seq ${message.seq}）`, '', truncateText(message.text, 1800) || '（仅附件）', '')
          }
          summaryLines.push('## 二、最近助手回复与结论（按时间顺序）', '')
          if (assistantMessages.length === 0) summaryLines.push('（没有助手文本回复）')
          for (const message of assistantMessages.slice(-4)) {
            summaryLines.push(`### ${humanTime(message.time)}（seq ${message.seq}）`, '', truncateText(message.text, 2400), '')
          }
          summaryLines.push(
            '## 三、交付物与文件线索',
            '',
            '以下路径由对话文本或工具调用参数自动提取，仅作续作线索；压缩包不包含工作区文件本身，请下一窗口在对应工作区核对。',
            '',
          )
          if (filePaths.length > 0) for (const path of filePaths) summaryLines.push(`- \`${path}\``)
          else summaryLines.push('- 未提取到带扩展名的文件路径。')
          if (imageAttachments.length > 0) {
            summaryLines.push('', '### 上传图片清单（对话顺序）', '')
            for (const [index, attachment] of imageAttachments.entries()) {
              summaryLines.push(`- ${index + 1}. ${attachment.name || 'image'}（${attachment.mediaType || '未知类型'}）`)
            }
          }
          summaryLines.push(
            '',
            '## 四、下一窗口续作说明',
            '',
            '请下一窗口以本交接包和当前工作区为准继续任务：先读取 `成果总结.md`、`对话记录.md` 与 `manifest.json`，核对关键文件与运行结果，避免重复已完成的工作，再推进未完成事项并汇报实际结果。',
            '',
            '> 说明：本文件由 dsh-chat-detach 自动整理，未调用模型改写；没有人工填写的“未完成事项”可能遗漏，完整内容以对话记录和会话数据为准。本压缩包是交接摘要包，不是整个工作区或全部历史文件备份。',
            '',
          )
          const summaryMd = summaryLines.join('\r\n')

          const transcriptLines = [
            '# 对话记录',
            '',
            `- 原会话：${title}`,
            `- Session ID：${sessionId}`,
            `- 历史读取：${coverage}`,
            `- 消息数：${messages.length}`,
            '',
          ]
          for (const message of messages) {
            const role = message.role === 'user' ? '用户' : '助手'
            transcriptLines.push(`## [${role}] ${humanTime(message.time)}（seq ${message.seq}）`, '')
            if (message.text) transcriptLines.push(message.text, '')
            if (message.toolCalls && message.toolCalls.length > 0) {
              transcriptLines.push(`> 工具调用：${message.toolCalls.map(call => call.name).join('、')}`, '')
            }
            if (message.images && message.images.length > 0) {
              transcriptLines.push(`> 上传图片：${message.images.map(image => image.name).join('、')}`, '')
            }
            if (message.files && message.files.length > 0) {
              transcriptLines.push(`> 上传文件：${message.files.map(file => file.name).join('、')}`, '')
            }
          }
          const transcriptMd = transcriptLines.join('\r\n')

          const conversationData = {
            format: 'dsh-chat-detach-handoff/1',
            generatedAt: now.toISOString(),
            source: { sessionId, title, workspaceId: workspaceId || null, workspaceTitle, cwd },
            coverage: {
              complete: historyComplete,
              events: entries.length,
              messages: messages.length,
              seqRange,
            },
            uploadedImages: {
              total: imageAttachments.length,
              written: imageEntries.length,
              skipped: skippedImages,
              files: imageEntries.map(entry => entry.name),
            },
            uploadedFiles,
            mentionedPaths: filePaths,
            messages,
          }
          const manifestData = {
            format: 'dsh-chat-detach-handoff/1',
            generatedAt: now.toISOString(),
            source: { sessionId, title, workspaceId: workspaceId || null, cwd },
            coverage: conversationData.coverage,
            uploadedImages: conversationData.uploadedImages,
            contents: ['成果总结.md', '对话记录.md', 'conversation.json', 'manifest.json', 'HANDOFF-README.txt', ...imageEntries.map(entry => entry.name)],
            note: 'Automatic handoff summary; not a complete workspace or whole-conversation backup when history/images are marked skipped or incomplete.',
          }
          const handoffReadme = [
            'DeepSeek Harness — 成果总结交接包 / Handoff package / Пакет передачи итогов',
            '',
            '中文：本压缩包由一个对话自动整理生成，用于在下一个对话窗口继续任务。内含 成果总结.md（自动摘录）、对话记录.md（已读取消息原文）、conversation.json 与 manifest.json（机器可读数据），以及可读取到的上传图片 uploaded-images/。',
            'English: This archive was generated from one conversation for continuing work in a new chat window. It contains 成果总结.md (automatic summary), 对话记录.md (loaded message transcript), conversation.json and manifest.json (machine-readable data), and readable uploaded images under uploaded-images/.',
            'Русский: Этот архив автоматически создан из одного диалога для продолжения работы в новом чате. Внутри: 成果总结.md (автоматическая сводка), 对话记录.md (загруженная расшифровка), conversation.json и manifest.json (машиночитаемые данные), а также доступные загруженные изображения в uploaded-images/.',
            '',
            `历史读取范围 / History coverage / Область истории: ${historyComplete ? 'complete / 完整 / полностью' : 'partial / 部分 / частично'}`,
            `上传图片 / Uploaded images / Загруженные изображения: written ${imageEntries.length} / total ${imageAttachments.length}, skipped ${skippedImages}`,
            '注意：本包是交接摘要与已加载数据，不是整个工作区或全部历史的完整备份；未加载的历史、无法读取的图片和工作区文件本身不在包内。',
            'Note: this is a handoff summary of loaded data, not a complete workspace or whole-history backup. Unloaded history, unreadable images and workspace files themselves are not included.',
            'Примечание: это пакет передачи загруженных данных, а не полная резервная копия рабочей области или всей истории. Незагруженная история, нечитаемые изображения и сами файлы рабочей области в архив не входят.',
          ].join('\r\n')

          const encoder = new TextEncoder()
          const zipBlob = buildZipBlob([
            { name: '成果总结.md', bytes: encoder.encode(summaryMd) },
            { name: '对话记录.md', bytes: encoder.encode(transcriptMd) },
            { name: 'conversation.json', bytes: encoder.encode(JSON.stringify(conversationData, null, 2)) },
            { name: 'manifest.json', bytes: encoder.encode(JSON.stringify(manifestData, null, 2)) },
            { name: 'HANDOFF-README.txt', bytes: encoder.encode(handoffReadme) },
            ...imageEntries,
          ])

          const actions = ctx.get('fileActions')
          let savedPath = null
          let saveResult = null
          const blobUrl = URL.createObjectURL(zipBlob)
          try {
            if (actions && typeof actions.save === 'function') {
              saveResult = await actions.save({ url: blobUrl, name: zipName, mediaType: 'application/zip' }, 'download')
            }
            if (!saveResult) {
              anchorDownload(blobUrl, zipName)
              saveResult = { status: 'requested' }
            }
          } finally {
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
          }
          if (saveResult.status === 'cancelled') throw new Error(t('saveCancelled'))
          if (saveResult.status === 'saved' && saveResult.path) savedPath = saveResult.path

          const lastUser = userMessages[userMessages.length - 1]
          const lastAssistant = assistantMessages[assistantMessages.length - 1]
          const handoffPrompt = savedPath
            ? [
              '这是从上一对话交接过来的任务。请先读取本地压缩包：',
              savedPath,
              '',
              '压缩包内含 成果总结.md、对话记录.md、conversation.json、manifest.json 与（如有）uploaded-images/。',
              `原会话标题：${title}`,
              `原会话 ID：${sessionId}`,
              `工作区：${cwd || '(未记录)'}`,
              `历史读取：${historyComplete ? '完整' : '部分（更早历史未加载）'}`,
              '',
              '最近用户请求：',
              truncateText(lastUser?.text || '（无文本）', 1200),
              '',
              '上一对话最后结论：',
              truncateText(lastAssistant?.text || '（无文本结论，请以压缩包内对话记录为准）', 1800),
              '',
              '请基于交接包与当前工作区继续完成任务：先核对关键文件与运行结果，避免重复已完成的工作；继续推进未完成事项，并汇报实际结果。',
            ].join('\n')
            : [
              '这是从上一对话交接过来的任务。压缩包已开始下载，文件名为：',
              zipName,
              '（浏览器未返回本机路径；若可访问系统下载目录，请先解压读取其中的 成果总结.md 与 对话记录.md。）',
              `原会话标题：${title}`,
              `原会话 ID：${sessionId}`,
              `历史读取：${historyComplete ? '完整' : '部分（更早历史未加载）'}`,
              '',
              '压缩包摘要（截取）：',
              truncateText(summaryMd, 6000),
              '',
              '请基于以上摘要与当前工作区继续完成任务；先核对关键文件与运行结果，避免重复已完成的工作，再推进未完成事项并汇报实际结果。',
            ].join('\n')

          const conversationService = ctx.get('conversation')
          let newSessionId = null
          let opened = false
          try {
            const createOptions = {}
            if (workspaceId) createOptions.workspaceId = workspaceId
            else if (cwd) createOptions.cwd = cwd
            if (typeof sourceSummary?.projectionValues?.agentPreset === 'string') createOptions.agentPreset = sourceSummary.projectionValues.agentPreset
            newSessionId = await ctx.sessions.create(createOptions)
            const nextRef = ctx.sessions.retain(newSessionId, {
              source: 'chatDetachHandoff',
              facets: { conversation: true },
              connection: true,
            })
            await nextRef.ready
            let initialized = 'blocked'
            try {
              const nextBinding = ctx.sessions.binding(newSessionId)
              if (nextBinding && conversationService?.input?.requestDraftInitialization) {
                initialized = conversationService.input.requestDraftInitialization(nextBinding, {
                  prompt: handoffPrompt,
                  whenDraftExists: 'replace',
                  clearPreviousDraft: true,
                })
              }
            } catch (_error) {}
            ctx.uiWorkspace.openSession(newSessionId)
            opened = true
            if (initialized !== 'applied') {
              setTimeout(() => {
                try {
                  const scope = ctx.sessions.scope(newSessionId)
                  const input = conversationService?.input && scope ? conversationService.input.for(scope) : null
                  if (input) input.setDraft(handoffPrompt)
                } catch (_error) {}
              }, 700)
            }
            setTimeout(() => { try { nextRef.release() } catch (_error) {} }, 6000)
          } catch (error) {
            console.warn('[dsh-chat-detach] creating handoff session failed, trying startSession', error)
            if (!workspaceId) throw error
            ctx.uiWorkspace.startSession(workspaceId, {
              prompt: handoffPrompt,
              whenDraftExists: 'replace',
              clearPreviousDraft: true,
            })
            opened = true
            newSessionId = 'reused-blank-session'
          }
          if (!opened) throw new Error(t('handoffFailedPrefix'))
          if (savedPath) notify(t('handoffDone', { messages: messages.length, images: imageEntries.length, imageTotal: imageAttachments.length, path: savedPath }))
          else notify(t('handoffDoneNoPath', { messages: messages.length, images: imageEntries.length, imageTotal: imageAttachments.length, name: zipName }))
        } finally {
          try { reference.release() } catch (_error) {}
        }
      }

      async function run(sessionId) {
        if (state.busy) return
        setBusy(true)
        notify(t('handoffBusy'))
        try {
          await buildHandoff(sessionId)
        } catch (error) {
          console.error('[dsh-chat-detach] handoff summary failed', error)
          notify(t('handoffFailedPrefix') + (error && error.message ? error.message : String(error)))
        } finally {
          setBusy(false)
        }
      }

      document.addEventListener('keydown', onKeyDown, true)
      document.addEventListener('click', onClick, true)

      return {
        getState: () => state,
        subscribe: listener => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        run,
        dispose: () => {
          document.removeEventListener('keydown', onKeyDown, true)
          document.removeEventListener('click', onClick, true)
          listeners.clear()
        },
      }
    }

    function SessionListIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 1.8, y: 2.5, width: 12.4, height: 9.6, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M5 14h6M8 12v2', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
        h('path', { d: 'M8 5v4.2M6.2 7.4L8 9.2l1.8-1.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function ImageIcon({ size = 16 }) {
      const s = size || 16
      return h('svg', { width: s, height: s, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 1.9, y: 2.7, width: 12.2, height: 10.6, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 5.4, cy: 6, r: 1.15, fill: 'currentColor' }),
        h('path', { d: 'M2.7 11.7l3.1-3 2.2 2 2-1.8 3.5 3.3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function SummaryIcon({ size = 16 }) {
      const s = size || 16
      return h('svg', { width: s, height: s, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M3 2.4h6.5L12.8 5.6v8H3z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
        h('path', { d: 'M9.2 2.6v3.2h3.2M5.2 8.2h5.6M5.2 10.5h4.1M5.2 12.4h2.6', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    function GripIcon() {
      return h('svg', { width: 14, height: 18, viewBox: '0 0 14 18', fill: 'currentColor', 'aria-hidden': true },
        h('circle', { cx: 4, cy: 4, r: 1.25 }), h('circle', { cx: 10, cy: 4, r: 1.25 }),
        h('circle', { cx: 4, cy: 9, r: 1.25 }), h('circle', { cx: 10, cy: 9, r: 1.25 }),
        h('circle', { cx: 4, cy: 14, r: 1.25 }), h('circle', { cx: 10, cy: 14, r: 1.25 }))
    }

    function PinIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M9.8 2.2l4 4-1.7 1.7-1.1-.3-2.5 2.5.3 2-1.1 1.1-2.5-2.5-3.1 3.1-.8-.8 3.1-3.1L2.1 7.6 3.2 6.5l2 .3 2.5-2.5-.3-1.1 2.4-1z', stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round' }))
    }

    function ResizeIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 11 11', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M10 3L3 10M10 6.5l-3.5 3.5M10 10L8 10', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function buildTrigger(controller) {
      return function DetachTrigger({ sessionId, t }) {
        const state = useDetachState(controller)
        const title = React.useSyncExternalStore(
          controller.subscribeSessions,
          () => controller.getTitleFor(sessionId),
          () => controller.getTitleFor(sessionId),
        )
        React.useEffect(() => {
          controller.setCurrentSession(sessionId, title)
        }, [controller, sessionId, title])
        if (state.floating) return null
        return h('button', {
          type: 'button',
          className: 'dsh-chat-detach-trigger',
          'aria-label': t('triggerTitle'),
          title: t('triggerTitle'),
          onClick: (event) => {
            event.preventDefault()
            event.stopPropagation()
            controller.open(sessionId, title)
          },
        }, h(SessionListIcon), h('span', { className: 'dsh-chat-detach-trigger-label' }, t('trigger')))
      }
    }

    function buildImageTrigger(imageController) {
      return function ImageSelectTrigger({ sessionId, t }) {
        const state = React.useSyncExternalStore(imageController.subscribe, imageController.getState, imageController.getState)
        React.useEffect(() => {
          imageController.setSession(sessionId)
        }, [imageController, sessionId])
        const active = state.active
        const label = active ? t('imageSelectActive') : t('imageSelect')
        const title = active ? t('imageSelectActiveTitle') : t('imageSelectTitle')
        return h('button', {
          type: 'button',
          className: 'dsh-chat-detach-trigger' + (active ? ' is-active' : ''),
          'aria-pressed': active ? 'true' : 'false',
          'aria-label': title,
          title,
          disabled: state.busy !== null,
          onClick: (event) => {
            event.preventDefault()
            event.stopPropagation()
            imageController.toggle()
          },
        }, h(ImageIcon), h('span', { className: 'dsh-chat-detach-trigger-label' }, label))
      }
    }

    function buildHandoffTrigger(handoffController) {
      return function HandoffTrigger({ sessionId, t }) {
        const state = React.useSyncExternalStore(handoffController.subscribe, handoffController.getState, handoffController.getState)
        return h('button', {
          type: 'button',
          className: 'dsh-chat-detach-trigger',
          'aria-label': t('handoffTitle'),
          title: t('handoffTitle'),
          disabled: state.busy,
          onClick: (event) => {
            event.preventDefault()
            event.stopPropagation()
            void handoffController.run(sessionId)
          },
        }, h(SummaryIcon), h('span', { className: 'dsh-chat-detach-trigger-label' }, t('handoff')))
      }
    }

    function ImageSelectionToolbar({ imageController, detachController, t }) {
      const state = React.useSyncExternalStore(imageController.subscribe, imageController.getState, imageController.getState)
      const detach = useDetachState(detachController)
      if (!state.active) return null
      const floating = detach.floating && detach.rect !== null
      let style
      if (floating) {
        style = {
          left: (detach.rect.x + detach.rect.w / 2) + 'px',
          top: (detach.rect.y + 54) + 'px',
          maxWidth: Math.max(260, detach.rect.w - 24) + 'px',
        }
      } else {
        const m = detachController.getMetrics()
        style = {
          left: Math.round(window.innerWidth / 2) + 'px',
          top: Math.max(4, m.topSafe - 6) + 'px',
          maxWidth: Math.max(260, window.innerWidth - 32) + 'px',
        }
      }
      const busy = state.busy !== null
      const selected = state.selected.length
      const allSelected = state.total > 0 && selected === state.total
      const progress = state.progress
      const downloadLabel = state.busy === 'download'
        ? t('downloading', { done: progress.done, total: progress.total })
        : t('batchDownload')
      const saveLabel = state.busy === 'save'
        ? t('saving', { done: progress.done, total: progress.total })
        : t('batchSave')
      return h('div', {
        className: 'dsh-chat-image-toolbar',
        style,
        role: 'toolbar',
        'aria-label': t('imageToolbarLabel'),
      },
        h('span', { className: 'dsh-chat-image-toolbar-info', title: t('loadedScopeHint') },
          h(ImageIcon, { size: 15 }),
          state.total === 0 ? t('noImages') : t('selectedCount', { count: selected, total: state.total })),
        state.total > 0 ? h('button', {
          type: 'button',
          className: 'dsh-chat-image-toolbar-btn',
          disabled: busy,
          title: t('selectAllLoadedTitle'),
          onClick: () => imageController.selectAll(),
        }, allSelected
          ? t('clearAllLoaded', { total: state.total })
          : t('selectAllLoaded', { total: state.total })) : null,
        h('button', {
          type: 'button',
          className: 'dsh-chat-image-toolbar-btn is-primary',
          disabled: busy || selected === 0,
          title: t('batchDownloadTitle'),
          onClick: () => { imageController.batchDownload() },
        }, downloadLabel),
        h('button', {
          type: 'button',
          className: 'dsh-chat-image-toolbar-btn is-primary',
          disabled: busy || selected === 0,
          title: t('batchSaveTitle'),
          onClick: () => { imageController.batchSave() },
        }, saveLabel),
        h('button', {
          type: 'button',
          className: 'dsh-chat-image-toolbar-btn',
          disabled: busy,
          onClick: () => imageController.setActive(false),
        }, t('closeSelection')),
      )
    }

    function buildOverlay(controller, imageController, handoffController) {
      return function FloatingChatOverlay({ t }) {
        const state = useDetachState(controller)
        const imageState = React.useSyncExternalStore(imageController.subscribe, imageController.getState, imageController.getState)
        const handoffState = React.useSyncExternalStore(handoffController.subscribe, handoffController.getState, handoffController.getState)
        const sessions = React.useSyncExternalStore(controller.subscribeSessions, controller.getSessionsSnapshot, controller.getSessionsSnapshot)
        const [dropActive, setDropActive] = React.useState(false)
        const dropActiveRef = React.useRef(false)
        const dragRef = React.useRef(null)
        const resizeRef = React.useRef(null)

        const floating = state.floating && state.rect !== null
        const sessionId = state.currentSessionId
        const summary = sessionId && sessions.byId ? sessions.byId[sessionId] : null
        const title = (summary && summary.displayTitle) || state.currentTitle || t('fallbackTitle')

        const setDrop = (next) => {
          if (dropActiveRef.current === next) return
          dropActiveRef.current = next
          setDropActive(next)
        }

        React.useEffect(() => {
          if (!floating) setDrop(false)
        }, [floating])

        const onGripDown = (event) => {
          if (event.button !== 0) return
          if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-chat-detach-dock, .dsh-chat-detach-imagebtn, .dsh-chat-detach-handoffbtn') !== null) return
          const rect = controller.getRect()
          if (rect === null) return
          event.preventDefault()
          event.stopPropagation()
          const drop = controller.getDropRect()
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_error) {}
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            origin: Object.assign({}, rect),
            last: Object.assign({}, rect),
            drop,
          }
        }
        const onGripMove = (event) => {
          const drag = dragRef.current
          if (drag === null || drag.pointerId !== event.pointerId) return
          const next = controller.clampDragRect({
            w: drag.origin.w,
            h: drag.origin.h,
            x: drag.origin.x + (event.clientX - drag.startX),
            y: drag.origin.y + (event.clientY - drag.startY),
          })
          drag.last = next
          controller.previewRect(next)
          setDrop(isInRect(event.clientX, event.clientY, drag.drop))
        }
        const onGripUp = (event) => {
          const drag = dragRef.current
          if (drag === null || drag.pointerId !== event.pointerId) return
          dragRef.current = null
          try { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) } catch (_error) {}
          setDrop(false)
          if (isInRect(event.clientX, event.clientY, drag.drop)) {
            controller.dockAndPin(state.currentSessionId)
            return
          }
          controller.updateRect(drag.last)
        }
        const onGripCancel = (event) => {
          const drag = dragRef.current
          if (drag === null || drag.pointerId !== event.pointerId) return
          dragRef.current = null
          setDrop(false)
          controller.previewRect(drag.origin)
        }
        const onGripKey = (event) => {
          const step = event.shiftKey ? 48 : 20
          const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
          if (!delta) return
          const rect = controller.getRect()
          if (rect === null) return
          event.preventDefault()
          controller.updateRect(controller.normalizeAfterDrag({ x: rect.x + delta[0], y: rect.y + delta[1], w: rect.w, h: rect.h }))
        }

        const onResizeDown = (event) => {
          if (event.button !== 0) return
          const rect = controller.getRect()
          if (rect === null) return
          event.preventDefault()
          event.stopPropagation()
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_error) {}
          resizeRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            origin: Object.assign({}, rect),
            last: Object.assign({}, rect),
          }
        }
        const onResizeMove = (event) => {
          const resize = resizeRef.current
          if (resize === null || resize.pointerId !== event.pointerId) return
          const bounds = controller.getResizeBounds(resize.origin)
          const next = {
            x: resize.origin.x,
            y: resize.origin.y,
            w: clamp(resize.origin.w + (event.clientX - resize.startX), Math.min(360, bounds.maxW), bounds.maxW),
            h: clamp(resize.origin.h + (event.clientY - resize.startY), Math.min(300, bounds.maxH), bounds.maxH),
          }
          resize.last = next
          controller.previewRect(next)
        }
        const onResizeUp = (event) => {
          const resize = resizeRef.current
          if (resize === null || resize.pointerId !== event.pointerId) return
          resizeRef.current = null
          try { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) } catch (_error) {}
          controller.updateRect(resize.last)
        }
        const onResizeCancel = (event) => {
          const resize = resizeRef.current
          if (resize === null || resize.pointerId !== event.pointerId) return
          resizeRef.current = null
          controller.previewRect(resize.origin)
        }
        const onResizeKey = (event) => {
          const step = event.shiftKey ? 48 : 24
          const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
          if (!delta) return
          const rect = controller.getRect()
          if (rect === null) return
          event.preventDefault()
          controller.updateRect({ x: rect.x, y: rect.y, w: rect.w + delta[0], h: rect.h + delta[1] })
        }

        let dropRect = null
        if (floating && dropActive) {
          const m = controller.getMetrics()
          dropRect = m.drop
        }
        let toastStyle = null
        if (state.notice !== null) {
          const stackOffset = imageState.active ? 62 : 0
          if (floating && state.rect !== null) {
            toastStyle = {
              left: (state.rect.x + state.rect.w / 2) + 'px',
              top: (state.rect.y + 54 + stackOffset) + 'px',
              maxWidth: Math.max(220, Math.min(620, state.rect.w - 32)) + 'px',
            }
          } else {
            const m = controller.getMetrics()
            toastStyle = {
              left: Math.round(window.innerWidth / 2) + 'px',
              top: (m.topSafe + 70 + stackOffset) + 'px',
            }
          }
        }

        return h(React.Fragment, null,
          floating ? h('div', {
            className: 'dsh-chat-detach-header',
            role: 'group',
            'aria-label': t('dialogControls'),
            'aria-controls': 'dsh-chat-detach-body',
            onPointerDown: onGripDown,
            onPointerMove: onGripMove,
            onPointerUp: onGripUp,
            onPointerCancel: onGripCancel,
          },
            h('button', {
              type: 'button',
              className: 'dsh-chat-detach-grip',
              'aria-label': t('dragHandle'),
              title: t('dragHandle'),
              onKeyDown: onGripKey,
            }, h(GripIcon)),
            h('div', { className: 'dsh-chat-detach-title-wrap' },
              h('span', { className: 'dsh-chat-detach-badge' }, t('dialogLabel')),
              h('span', { className: 'dsh-chat-detach-title' }, title)),
            h('span', { className: 'dsh-chat-detach-hint' }, t('hint')),
            h('button', {
              type: 'button',
              className: 'dsh-chat-detach-imagebtn dsh-chat-detach-handoffbtn',
              'aria-label': t('handoffTitle'),
              title: t('handoffTitle'),
              disabled: handoffState.busy,
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                const target = state.currentSessionId || readDomSessionId()
                if (target) void handoffController.run(target)
              },
            }, h(SummaryIcon, { size: 15 })),
            h('button', {
              type: 'button',
              className: 'dsh-chat-detach-imagebtn',
              'aria-pressed': imageState.active ? 'true' : 'false',
              'aria-label': imageState.active ? t('imageSelectActiveTitle') : t('imageSelectTitle'),
              title: imageState.active ? t('imageSelectActiveTitle') : t('imageSelectTitle'),
              disabled: imageState.busy !== null,
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                imageController.toggle()
              },
            }, h(ImageIcon, { size: 15 })),
            h('button', {
              type: 'button',
              className: 'dsh-chat-detach-dock',
              title: t('dockButtonTitle'),
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                controller.dockAndPin(state.currentSessionId)
              },
            }, h(PinIcon), h('span', null, t('dockButton'))),
          ) : null,
          floating ? h('button', {
            type: 'button',
            className: 'dsh-chat-detach-resize',
            'aria-label': t('resizeHandle'),
            title: t('resizeHandle'),
            onPointerDown: onResizeDown,
            onPointerMove: onResizeMove,
            onPointerUp: onResizeUp,
            onPointerCancel: onResizeCancel,
            onKeyDown: onResizeKey,
          }, h(ResizeIcon)) : null,
          dropRect === null ? null : h('div', {
            className: 'dsh-chat-detach-dropzone',
            style: {
              left: dropRect.left + 'px',
              top: dropRect.top + 'px',
              width: Math.max(80, dropRect.right - dropRect.left) + 'px',
              height: Math.max(80, dropRect.bottom - dropRect.top) + 'px',
            },
          },
            h('span', { className: 'dsh-chat-detach-drop-badge' }, h(PinIcon), t('dropBadge')),
            h('span', { className: 'dsh-chat-detach-drop-title' }, t('dropTitle')),
            h('span', { className: 'dsh-chat-detach-drop-hint' }, t('dropHint')),
          ),
          h(ImageSelectionToolbar, { imageController, detachController: controller, t }),
          state.notice === null ? null : h('div', {
            className: 'dsh-chat-detach-toast',
            style: toastStyle,
            role: t('toastRole'),
          }, state.notice),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'layout'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const dictionaries = [
          ['en', EN],
          ['zh', ZH],
          ['zh-CN', ZH],
          ['ru', RU],
          ['ru-RU', RU],
        ]
        for (const [locale, dict] of dictionaries) {
          ctx.effect(() => {
            try { return ctx.locale.register(NS, locale, dict) } catch (error) {
              console.warn('[dsh-chat-detach] locale registration failed', locale, error)
              return () => {}
            }
          })
        }
        ctx.effect(installStyles)
        const controller = createController(ctx, t)
        const imageController = createImageController(ctx, t, (text) => controller.setNotice(text))
        const handoffController = createHandoffController(ctx, t, (text) => controller.setNotice(text))
        ctx.effect(() => () => { handoffController.dispose(); imageController.dispose(); controller.dispose() })
        const Trigger = buildTrigger(controller)
        const ImageTrigger = buildImageTrigger(imageController)
        const HandoffTrigger = buildHandoffTrigger(handoffController)
        const Overlay = buildOverlay(controller, imageController, handoffController)
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'chat-detach.trigger',
          order: 15,
          label: () => t('trigger'),
          locale: NS,
        }, Trigger)))
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'chat-detach.image-select',
          order: 16,
          label: () => t('imageSelect'),
          locale: NS,
        }, ImageTrigger)))
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'chat-detach.handoff',
          order: 17,
          label: () => t('handoff'),
          locale: NS,
        }, HandoffTrigger)))
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'chat-detach.overlay',
          order: 2,
          label: () => t('dialogLabel'),
          locale: NS,
        }, Overlay)))
      },
    }
  },
})
