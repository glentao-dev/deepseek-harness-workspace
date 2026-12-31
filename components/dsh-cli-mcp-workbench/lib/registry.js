/**
 * CLI 连接器内置登记表。
 *
 * 每一项对应 ~/.dsh/bin 下的一个包装器（.cmd / .bat / .exe / 无扩展名）。
 * `entry` 是包装器实际转发的脚本（用于显示与存在性检查）；
 * `verify` 是「检测」按钮执行的参数，必须是只读、快速、无副作用的命令。
 *
 * 用户可以写 %USERPROFILE%\.dsh\cli-connector.json 覆盖或追加：
 * {
 *   "hidden": ["node"],
 *   "commands": {
 *     "mycli": { "title": "我的工具", "description": "…", "category": "dev",
 *                "entry": "C:\\path\\to\\mycli.py", "usage": "mycli --help",
 *                "verify": ["--help"] }
 *   }
 * }
 */

export const CATEGORIES = [
  { id: 'model', title: '模型与推理', order: 10 },
  { id: 'doc', title: '文档与办公', order: 20 },
  { id: 'editorial', title: '编辑与出版', order: 30 },
  { id: 'bid', title: '工程与标书', order: 40 },
  { id: 'data', title: '数据与网盘', order: 50 },
  { id: 'knowledge', title: '规范与技能', order: 60 },
  { id: 'media', title: '视频与媒体', order: 65 },
  { id: 'dev', title: '研发与工具', order: 70 },
  { id: 'python', title: 'Python 环境', order: 80 },
  { id: 'runtime', title: '系统运行时', order: 90 },
];

/**
 * 包装器里会出现的解释器；解析「目标入口」时跳过它们。
 * 只用于兜底解析，登记过的命令以 entry 为准。
 */
export const INTERPRETERS = [
  'python.exe',
  'python3.exe',
  'node.exe',
  'cmd.exe',
  'powershell.exe',
  'pwsh.exe',
];

export const BUILTIN = {
  cli: {
    title: 'CLI 聚合入口',
    description: '全量 CLI 清单、并发健康检查与 CLI-STANDARD v1.0 规范审计。',
    category: 'dev',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\default-workspace\\cli-standard\\bin\\cli.mjs',
    usage: 'cli list',
    verify: ['list'],
    order: 5,
  },
  lm: {
    title: '本机模型路由',
    description: '本机 LM Studio 路由 / 问答 / 状态；一次只驻留一个模型，失败就地报错。',
    category: 'model',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\default-workspace\\local-ai\\lm.py',
    usage: 'lm status',
    verify: ['doctor'],
    order: 10,
  },
  pdf: {
    title: 'PDF 原生读写',
    description: '直接读写 PDF：提取、查找、改字、水印、页操作、表单与加密（PyMuPDF）。',
    category: 'doc',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\default-workspace\\pdf_kit.py',
    usage: 'pdf --help',
    verify: ['--help'],
    order: 10,
  },
  'office-kit': {
    title: 'Office 工具链',
    description: 'Office 转换 / 文本提取 / 渲染成图 / 公式重算 / 环境自检。',
    category: 'doc',
    entry: '%USERPROFILE%\\dsh-cli\\tools\\office_kit.py',
    usage: 'office-kit doctor',
    verify: ['doctor'],
    order: 20,
  },
  bj: {
    title: '编校流水线',
    description: '排版、错别字、参考文献、事实核验与出件检查。',
    category: 'editorial',
    entry: '%USERPROFILE%\\dsh-cli\\bj\\bj.py',
    usage: 'bj doctor',
    verify: ['doctor'],
    order: 10,
  },
  tpl: {
    title: '编辑出版工作台',
    description: '11 个模块 + 41 个内置技能：编、排、校、印一体化。',
    category: 'editorial',
    entry: '%USERPROFILE%\\dsh-cli\\plugs\\cli\\edit-template-cli\\package\\bin\\tpl.mjs',
    usage: 'tpl doctor',
    verify: ['doctor'],
    order: 20,
  },
  novel: {
    title: '长篇小说引擎',
    description: '规划、续写、门禁、导出；长篇写作工作流。',
    category: 'editorial',
    entry: '%USERPROFILE%\\dsh-cli\\novel\\novel.cmd',
    usage: 'novel doctor',
    verify: ['doctor'],
    order: 30,
  },
  bid: {
    title: '标书生成',
    description: '识读、生成、成册、审标、算量与组价，覆盖招投标全流程。',
    category: 'bid',
    entry: '%USERPROFILE%\\dsh-cli\\plugs\\cli\\bid-cli\\package\\bin\\bid.mjs',
    usage: 'bid doctor',
    verify: ['doctor'],
    order: 10,
  },
  stock: {
    title: '股票研究',
    description: '本地行情、技术指标、回测与复盘（只做统计，不含投资建议）。',
    category: 'data',
    entry: '%USERPROFILE%\\dsh-cli\\plugs\\cli\\stock-cli\\package\\bin\\stock.mjs',
    usage: 'stock doctor',
    verify: ['doctor'],
    order: 10,
  },
  bdy: {
    title: '百度网盘',
    description: '复用已登录客户端：列目录、上传下载、增量备份与恢复。',
    category: 'data',
    entry: '%USERPROFILE%\\dsh-cli\\baidu-netdisk\\bdy.py',
    usage: 'bdy status',
    verify: ['status'],
    order: 20,
  },
  spec: {
    title: '规范检索',
    description: '离线标准 / 法规目录检索，生成 GB/T 7714 引用。',
    category: 'knowledge',
    entry: '%USERPROFILE%\\dsh-cli\\tools\\spec_hub.py',
    usage: 'spec selfcheck',
    verify: ['selfcheck'],
    order: 10,
  },
  skill: {
    title: '技能索引',
    description: '本地技能索引：find 检索、install 安装。',
    category: 'knowledge',
    entry: '%USERPROFILE%\\dsh-cli\\tools\\skill_tool.py',
    usage: 'skill find "pdf"',
    verify: ['find', 'pdf'],
    order: 20,
  },
  mingli: {
    title: '命理研读',
    description: '山医命相卜与西方象征 v4.0：19,065 条道藏/GuWen 三仓典籍、14,846 部去重整合藏书与可点击 HTML 目录、紫微 iztro、六爻、子平、西占/塔罗、全课程语料与 OCR、GitHub 学习清单。',
    category: 'knowledge',
    entry: '%USERPROFILE%\\dsh-cli\\mingli\\bin\\mingli.mjs',
    usage: 'mingli --help',
    verify: ['doctor'],
    order: 30,
  },
  video: {
    title: '视频成片流水线',
    description: '一句话到成片：分镜、配音、渲染、编码；AI 关键帧与 LTX 片段，含 ComfyUI 与显存管理。',
    category: 'media',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\视频生成工作区\\video.py',
    usage: 'video doctor',
    verify: ['doctor'],
    order: 10,
  },
  gen: {
    title: '文生图 / 文生视频',
    description: '单张图或单段视频：gen image / gen video，走本机 ComfyUI。',
    category: 'media',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\视频生成工作区\\gen.py',
    usage: 'gen --help',
    verify: ['--help'],
    order: 20,
  },
  h3: {
    title: 'MiniMax H3 出片',
    description: 'H3 本机出片：首尾帧、时长与 Turbo LoRA；显存不足时走云端。',
    category: 'media',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\视频生成工作区\\h3.py',
    usage: 'h3 --help',
    verify: ['--help'],
    order: 30,
  },
  music: {
    title: 'ACE-Step 音乐',
    description: '按曲风标签生成配乐 / 歌声，可指定时长、BPM、调性与歌词。',
    category: 'media',
    entry: '%USERPROFILE%\\Documents\\deepseek-harness\\视频生成工作区\\music.py',
    usage: 'music --help',
    verify: ['--help'],
    order: 40,
  },
  utils: {
    title: '通用工具',
    description: 'OCR、脱敏、代码检查、文档互转等日常批处理。',
    category: 'dev',
    entry: '%USERPROFILE%\\dsh-cli\\utils\\utils.py',
    usage: 'utils doctor',
    verify: ['doctor'],
    order: 40,
  },
  // 2026-12-10：soft / craft 两个条目已删除。
  // 程序本体随 E:\deepseek harness\plugs 一起丢失（craft 是二进制，上游需
  // `cargo install --path apps/craft-anything-cli`；soft 是自制软件工作流壳，磁盘与两份
  // 备份快照里都没有原件）。包装器已改名 *.removed-20261210 停用，
  // 这里同步摘除，避免 cli 聚合器把「命令不存在」当成常驻故障。
  rea: {
    title: '逆向分析',
    description: '二进制 / APK / Electron / 游戏逆向分析入口。',
    category: 'dev',
    entry: '%APPDATA%\\npm\\node_modules\\rea-agents\\scripts\\rea.mjs',
    usage: 'rea --help',
    verify: ['--help'],
    order: 30,
  },
  python: {
    title: 'Python 运行时',
    description: 'DSH 内置 Python（3.12），预装文档与 Office 依赖。',
    category: 'python',
    entry: '%USERPROFILE%\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe',
    usage: 'python --version',
    verify: ['--version'],
    order: 10,
  },
  uv: {
    title: 'uv',
    description: 'Python 包 / 环境 / 工具管理（高速）。',
    category: 'python',
    entry: '%USERPROFILE%\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\Scripts\\uv.exe',
    usage: 'uv --version',
    verify: ['--version'],
    order: 20,
  },
  uvx: {
    title: 'uvx',
    description: 'uv 的工具运行器：临时环境执行 Python CLI。',
    category: 'python',
    entry: '%USERPROFILE%\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\Scripts\\uvx.exe',
    usage: 'uvx --version',
    verify: ['--version'],
    order: 30,
  },
  uvw: {
    title: 'uvw',
    description: 'uv 的 Windows 兼容入口。',
    category: 'python',
    entry: '%USERPROFILE%\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\Scripts\\uvw.exe',
    usage: 'uvw --version',
    verify: ['--version'],
    order: 40,
  },
};

/**
 * 系统运行时：不在 ~/.dsh/bin，从 PATH 解析。
 * 只放用户日常会直接敲的入口，避免把系统目录塞满列表。
 */
export const SYSTEM = {
  dsh: {
    title: 'DeepSeek Harness',
    description: 'DSH 命令行入口：启动、导出配置、管理 profile。',
    category: 'runtime',
    usage: 'dsh --help',
    verify: ['--help'],
    order: 10,
  },
  node: {
    title: 'Node.js',
    description: '插件与 CLI 的 Node 运行时。',
    category: 'runtime',
    usage: 'node --version',
    verify: ['--version'],
    order: 20,
  },
};