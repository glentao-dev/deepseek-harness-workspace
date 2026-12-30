# dsh-chat-detach

[中文](#中文) | [English](#english) | [Русский](#русский)

## 中文

DeepSeek Harness 插件：把主对话拖出为独立浮窗并拖回置顶工作区，同时为本次已加载的上传图片提供选择、批量下载和批量保存。

### 功能

#### 对话独立浮窗

- 点击会话标题栏的 **拖出对话**，主对话变成可移动、可缩放的独立浮窗。
- 拖动浮窗顶部任意非按钮区域移动窗口；拖动右下角手柄缩放，也支持方向键微调。
- 把浮窗拖到左侧工作区，出现 **置顶工作区 / 松开即可置顶并收回** 高亮后松开；或点击浮窗右上角的 **置顶并收回**。
- 收回后恢复正常主界面布局，并把会话固定在工作区列表顶部。
- 浮窗复用同一个主对话 DOM、输入框和实时会话，不复制对话，也不会产生双输入框。
- 位置和尺寸保存在 `localStorage`（键 `dsh.chatDetach.v1`）。

#### 上传图片选择、批量下载与批量保存

- 在会话标题栏点击 **选图片**（浮窗模式下点击标题栏图片图标）进入图片选择模式；点击用户上传的图片缩略图勾选/取消，不会误开原图预览。
- 工具栏明确显示 **“已选 x / 本次已加载 N 张上传图片”**，全选按钮显示 **“全选本次已加载（N 张）”**（全选后为“取消全选（N 张）”）。尚未加载的历史图片不计入 N，需滚动加载后再选。
- **批量下载**：将所选图片逐张保存为原始文件。桌面端写入系统下载目录，重名自动递增；Web 端逐个触发下载。完成提示显示 **实际写入 N/M 张原图（本次已加载 K 张上传图片）**，部分失败时列出未写入数量与文件名；Web 端会区分“已请求下载，浏览器不返回落盘确认”。
- **批量保存**：将所选图片打包为一个 ZIP 保存，保留原始图片字节，自动处理重名。桌面端弹出系统 **另存为** 对话框；Web 端直接下载 ZIP；文件保存服务不可用时回退为浏览器下载。完成提示显示 **实际写入 N/M 张（本次已加载 K 张，非完整会话备份）**，部分失败时标明实际写入数、未写入数与文件名。
- 每个 ZIP 内包含 `DSH-IMAGES-README.txt`，用中、英、俄三语记录已加载数、选中数、实际写入数、未写入文件，以及“非完整会话备份”和同名自动编号的说明。
- 界面与文档支持中、英、俄三种语言。

#### 成果总结与下一窗口续作

- 在会话输入框仅输入 **成果总结**（或 `/成果总结`）并按 Enter，或点击会话标题栏的 **成果总结** 按钮；插件会拦截这条命令，不把它当作普通消息发送。
- 自动读取该会话的事件并尽量补全更早历史（最多 160 页或 25 秒）；生成 `成果总结-<时间>.zip` 到系统下载目录（桌面端），其中包含：
  - `成果总结.md`：最近用户请求、最近助手结论、由文本或工具调用参数提取的文件路径、上传图片/文件清单与历史覆盖范围；
  - `对话记录.md`、`conversation.json`、`manifest.json`、`HANDOFF-README.txt`（中英俄三语说明）；
  - `uploaded-images/`：可读取的上传图片（上限 60 张 / 60 MB，跳过数量会写入清单）。
- 同时在同一工作区新建一个空白会话并打开为下一窗口，将交接包绝对路径、最近请求、最后结论与续作指令预填进输入框；你可以修改后再按 Enter 开始续作（不会自动发送给模型）。
- 预填内容含上一会话标题、ID、工作区、历史读取是否完整、最近用户请求与最后结论。若桌面端没有返回本机路径，则预填摘要正文并注明压缩包文件名。
- 本功能不调用模型生成或改写总结，只自动整理已读取数据，因此可能遗漏人工判断的“未完成事项”；ZIP 是交接摘要包，不是整个工作区或全部历史的完整备份。

### 安装

```sh
dsh plugin add github:glentao-dev/dsh-chat-detach
```

或使用 Release 附件：

```sh
dsh plugin add https://github.com/glentao-dev/dsh-chat-detach/releases/download/v1.2.0/dsh-chat-detach-1.2.0.tgz
```

也可在 DeepSeek Harness 的 **插件 → 添加插件** 中选择本插件目录。需要内置 Web UI（含 `ui-conversation`、`ui-workspace`、`ui-file-actions`）；`ui-file-actions` 缺失时回退为浏览器下载。

### 兼容性与边界

- 在 DeepSeek Harness `0.4.0-rc.1` 桌面版实测：选图、勾选/取消、全选本次已加载 35 张、批量下载 2 张原图（提示“已写入 2/2 张原图（本次已加载 35 张上传图片）”）、批量保存 2 张为 ZIP（提示“ZIP 已写入 2/2 张…非完整会话备份”，ZIP 含说明文件，图片哈希与单独下载一致）、浮窗内选图、浮窗拖拽/缩放/置顶收回均通过。
- 成果总结实测：点击标题栏按钮和输入 `成果总结` 后按 Enter 都能生成交接 ZIP 并打开新窗口，续作指令已预填；测试会话生成 296/305 条消息、历史读取完整的交接包（`成果总结.md`、`对话记录.md`、`conversation.json`、`manifest.json`、`HANDOFF-README.txt`）。
- 选图只针对当前已加载对用户可见消息里的上传图片（`[data-message-attachments]`）；不包含尚未加载的历史图片、助手 Markdown 图片、工具结果图片、头像、图标和输入框草稿缩略图，ZIP 不是整个会话的完整备份。
- 保存与下载使用 DSH 已授权的附件地址与内置文件保存服务，不向第三方上传图片。纯客户端 bundle，无第三方 npm 依赖、无安装脚本。
- 独立对话框是 **应用内浮窗**，不是新建系统进程或浏览器窗口。

## English

A DeepSeek Harness plugin that detaches the main conversation into a movable, resizable floating dialog with drag-to-pin docking back into the workspace, and adds selection of uploaded images loaded in the current view for batch download and batch save.

### Features

#### Floating chat dialog

- Click **Pop out chat** in the session header to turn the main conversation into a movable, resizable floating dialog.
- Drag any non-button area of the top bar to move it; drag the bottom-right handle or use the arrow keys to resize it.
- Drag the dialog over the left workspace until **Pinned workspace / Release to pin and dock** appears, then release; or click **Pin & dock** in the dialog header.
- The dialog returns to the normal main layout and the session is pinned at the top of the workspace list.
- The floating dialog reuses the same conversation DOM, composer and live session; it does not duplicate the conversation or create two editable inputs.
- Geometry is saved in `localStorage` under `dsh.chatDetach.v1`.

#### Uploaded image selection, batch download and batch save

- Click **Select images** in the session header (or the image icon in the floating dialog header) to enter selection mode. Click uploaded-image thumbnails to toggle selection without opening the lightbox.
- The toolbar states the exact scope: **`x selected / N uploaded image(s) loaded this time`**; the select-all button reads **`Select all loaded (N)`** (then **`Clear all (N)`**). Older history images that are not loaded yet are not counted.
- **Batch download** saves each selected original image as a separate file — Downloads on Desktop with automatic renaming, or browser downloads on Web. Completion reports actual written/selected counts and the loaded count, e.g. `Wrote 2/2 original image(s) (uploaded images loaded this time: 35)`. Partial failures list the count and names of files not written. On Web, the message distinguishes a browser download request (no disk confirmation) from a confirmed Desktop save.
- **Batch save** packs the selected images into one ZIP with original bytes and automatic duplicate-name handling. Desktop opens the native **Save As** dialog; Web downloads the ZIP; a browser download fallback is used when the file-save service is unavailable. Completion reports actual written/selected counts and the scope, e.g. `ZIP saved: wrote 2/2 image(s) to … (loaded this time: 35; not a whole-session backup)`. Partial failures list written, skipped and failed names.
- Every ZIP includes `DSH-IMAGES-README.txt` with loaded, selected, written and skipped counts, the scope disclaimer and the duplicate-name note, in Chinese, English and Russian.
- UI and documentation are available in Chinese, English and Russian.

#### Handoff summary and continuation in the next chat

- Enter only **成果总结** (or `/成果总结`) in the composer and press Enter, or click **Summary** in the session header. The plugin intercepts the command instead of sending it as an ordinary message.
- It reads the session events and tries to load older history (up to 160 pages or 25 seconds), then creates `成果总结-<timestamp>.zip` in the Downloads folder on Desktop containing:
  - `成果总结.md`: recent user requests, recent assistant conclusions, file paths extracted from text or tool-call arguments, uploaded image/file lists and history coverage;
  - `对话记录.md`, `conversation.json`, `manifest.json`, `HANDOFF-README.txt` (explanations in Chinese, English and Russian);
  - `uploaded-images/`: readable uploaded images (limit 60 images / 60 MB; skipped counts are recorded in the manifest).
- It also creates a fresh blank session in the same workspace, opens it as the next chat, and pre-fills the composer with the absolute ZIP path, the latest request, the last conclusion and continuation instructions. You can edit the draft and press Enter when ready; it is not sent automatically.
- The pre-filled draft includes the previous session title, ID, workspace, whether history was read completely, the latest user request and the last assistant conclusion. If Desktop gives no local path, the draft includes the summary body and the ZIP filename instead.
- The summary is generated deterministically from loaded data without calling a model to rewrite it, so hand-written “remaining work” may be incomplete. The ZIP is a handoff summary, not a complete backup of the workspace or all history.

### Install

```sh
dsh plugin add github:glentao-dev/dsh-chat-detach
```

Or use the Release asset:

```sh
dsh plugin add https://github.com/glentao-dev/dsh-chat-detach/releases/download/v1.2.0/dsh-chat-detach-1.2.0.tgz
```

You can also choose this plugin directory under **Plugins → Add plugin**. It requires the built-in Web UI (`ui-conversation`, `ui-workspace`, `ui-file-actions`); when `ui-file-actions` is absent it falls back to browser downloads.

### Compatibility and limits

- Verified on DeepSeek Harness `0.4.0-rc.1` Desktop: selection, toggle, select-all over 35 loaded images, batch download of 2 originals (`Wrote 2/2 original image(s) (uploaded images loaded this time: 35)`), ZIP save of 2 images (`ZIP saved: wrote 2/2 … loaded this time: 35; not a whole-session backup`) with matching image hashes and embedded manifest, plus selection inside the floating dialog and drag/resize/pin-dock all pass.
- Handoff summary verified: both the header button and typing `成果总结` + Enter created a handoff ZIP and opened a new chat with the continuation draft pre-filled; test sessions produced complete handoff archives with 296/305 messages (`成果总结.md`, `对话记录.md`, `conversation.json`, `manifest.json`, `HANDOFF-README.txt`).
- Selection covers only user-uploaded images in the currently loaded conversation view (`[data-message-attachments]`). Unloaded history, assistant Markdown images, tool-result images, avatars, icons and draft thumbnails are excluded. The ZIP is not a complete backup of the whole conversation.
- Saving and downloading use DSH-authorized attachment URLs and the built-in file-save service; nothing is uploaded to third parties. Pure client bundle with no third-party npm dependencies or install scripts.
- The detached dialog is an **in-app floating dialog**, not a new OS process or browser window.

## Русский

Плагин DeepSeek Harness: открепляет основной диалог в перемещаемое и масштабируемое плавающее окно с закреплением и возвратом в рабочую область, а также добавляет выбор загруженных в текущем представлении изображений для пакетного скачивания и сохранения.

### Возможности

#### Плавающий диалог

- Нажмите **«Открепить чат»** в заголовке сессии — основной диалог откроется в перемещаемом и масштабируемом плавающем окне.
- Перетаскивайте окно за любую часть верхней панели вне кнопок; размер меняется за правый нижний угол или стрелками.
- Перетащите окно в левую панель рабочей области до подсветки **«Закреплённая область / Отпустите, чтобы закрепить и вернуть»** и отпустите; или нажмите **«Закрепить и вернуть»**.
- После возврата диалог занимает обычное место и закрепляется вверху списка рабочей области.
- Плавающее окно использует тот же DOM диалога, поле ввода и живую сессию — дублирования и второго поля ввода нет.
- Положение и размер сохраняются в `localStorage` (ключ `dsh.chatDetach.v1`).

#### Выбор загруженных изображений, пакетное скачивание и сохранение

- Нажмите **«Выбрать изображения»** в заголовке сессии (или значок изображения в заголовке плавающего окна). У загруженных пользователем изображений появятся флажки; нажатие на миниатюру выбирает или снимает выбор и не открывает просмотр оригинала.
- Панель показывает точную область: **«Выбрано x / загружено в этот раз N изображений»**, кнопка — **«Выбрать все загруженные (N)»** / **«Снять выбор (N)»**. Ещё не загруженные старые изображения в N не входят.
- **«Скачать выбранные»** сохраняет каждое выбранное изображение отдельным исходным файлом: в Desktop — в папку загрузок с автоматическим переименованием, в Web — запускает скачивание в браузере. Итог показывает фактически записанное количество и число загруженных: `Записано 2/2 исходных изображений (загружено в этот раз: 35)`; при частичных ошибках перечисляются несохранённые файлы. В Web сообщение отличает запрос скачивания (без подтверждения записи на диск) от подтверждённого сохранения в Desktop.
- **«Сохранить в ZIP»** упаковывает выбранные изображения в один ZIP с сохранением исходных байтов и автоматической обработкой одинаковых имён. В Desktop открывается системный диалог **«Сохранить как»**, в Web ZIP скачивается; при недоступности файлового сервиса используется браузерное скачивание. Итог показывает фактически записанное количество и область: `ZIP сохранён: записано 2/2 изображений в … (загружено в этот раз: 35; это не полная резервная копия диалога)`. При частичных ошибках указываются записанные, пропущенные и несохранённые файлы.
- В каждый ZIP добавляется `DSH-IMAGES-README.txt` с количеством загруженных, выбранных, записанных и пропущенных изображений, пояснением области действия и примечанием об автоматической нумерации одинаковых имён — на китайском, английском и русском языках.
- Интерфейс и документация доступны на китайском, английском и русском языках.

#### Сводка итогов и продолжение в новом чате

- Введите в поле ввода только **成果总结** (или `/成果总结`) и нажмите Enter, либо нажмите **«Итоги»** в заголовке сессии. Плагин перехватывает эту команду и не отправляет её как обычное сообщение.
- Плагин читает события сессии и старается догрузить более раннюю историю (до 160 страниц или 25 секунд), затем создаёт `成果总结-<время>.zip` в папке загрузок Desktop, содержащий:
  - `成果总结.md`: последние запросы пользователя, последние выводы ассистента, пути к файлам из текста и аргументов вызовов инструментов, список загруженных изображений/файлов и охват истории;
  - `对话记录.md`, `conversation.json`, `manifest.json`, `HANDOFF-README.txt` (описание на китайском, английском и русском);
  - `uploaded-images/`: читаемые загруженные изображения (лимит 60 изображений / 60 МБ; число пропущенных фиксируется в манифесте).
- В той же рабочей области создаётся новая пустая сессия, открывается как следующий чат, а в поле ввода заранее подставляются абсолютный путь к ZIP, последний запрос, последний вывод и инструкция для продолжения. Черновик можно отредактировать и отправить клавишей Enter — автоматической отправки модели нет.
- В черновике указаны заголовок и ID предыдущей сессии, рабочая область, полнота чтения истории, последний запрос пользователя и последний вывод ассистента. Если Desktop не вернул локальный путь, вместо пути подставляется текст сводки и имя ZIP-файла.
- Сводка строится детерминированно из загруженных данных без вызова модели для переписывания, поэтому перечень незавершённых задач может быть неполным. ZIP — это пакет передачи итогов, а не полная резервная копия рабочей области или всей истории.

### Установка

```sh
dsh plugin add github:glentao-dev/dsh-chat-detach
```

Или используйте вложение Release:

```sh
dsh plugin add https://github.com/glentao-dev/dsh-chat-detach/releases/download/v1.2.0/dsh-chat-detach-1.2.0.tgz
```

Также можно выбрать каталог плагина в **Плагины → Добавить плагин**. Требуется встроенный Web UI (`ui-conversation`, `ui-workspace`, `ui-file-actions`); при отсутствии `ui-file-actions` используется браузерное скачивание.

### Совместимость и ограничения

- Проверено в DeepSeek Harness `0.4.0-rc.1` Desktop: выбор, снятие выбора, выбор всех 35 загруженных изображений, пакетное скачивание 2 оригиналов (сообщение `Записано 2/2 исходных изображений (загружено в этот раз: 35)`), сохранение 2 изображений в ZIP (сообщение `ZIP сохранён: записано 2/2 … загружено в этот раз: 35; это не полная резервная копия диалога`, встроенный файл-описание, совпадение хешей с отдельными загрузками), выбор изображений в плавающем окне и перетаскивание/масштабирование/закрепление — всё пройдено.
- Сводка итогов проверена: кнопка в заголовке и ввод `成果总结` + Enter создают ZIP и открывают новый чат с заранее заполненной инструкцией; тестовые сессии дали полные архивы на 296/305 сообщений (`成果总结.md`, `对话记录.md`, `conversation.json`, `manifest.json`, `HANDOFF-README.txt`).
- Выбор охватывает только загруженные пользователем изображения в текущем представлении (`[data-message-attachments]`). Ещё не подгруженная история, изображения Markdown ассистента, результаты инструментов, аватары, значки и миниатюры черновика не входят. ZIP не является полной резервной копией всего диалога.
- Скачивание и сохранение используют уже авторизованные адреса вложений DSH и встроенный сервис сохранения файлов; данные не передаются третьим лицам. Чистый клиентский bundle без сторонних npm-зависимостей и install-скриптов.
- «Отдельный диалог» — это **плавающее окно внутри приложения**, а не новый системный процесс и не окно браузера.

## License

MIT
