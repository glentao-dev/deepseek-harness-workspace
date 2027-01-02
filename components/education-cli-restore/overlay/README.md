# education-cli · 中学本地学习台

本机不连接外部模型、不上传作文；已下载资料与统计均为离线产物。2027-01-02 已从 GitHub 开源知识图谱 `xiaoyang111222/cn-math-taxonomy`（固定 commit，CC BY-NC 4.0）重建通用题库，并恢复 7 个历史模块；现行共 10 个可用模块，`edu doctor` 可核验。

## 2027-01-02 历史模块与题库恢复

- 从本机旧会话源码记录恢复：`teach-quiz`、`teach-review`、`teach-graph`、`teach-grade`、`teach-parse`；补写：`teach-solve`、`teach-exam`。
- 题库：18,494 题 / 4,538 知识点 / 7,301 条先修边 / 1,637 章节（以 `edu doctor` 的当前输出为准）。
- 建库：`node data\scripts\build-library.mjs`；来源台账：`data\resources\cn-math-taxonomy\SOURCE.json`。
- 详细命令、许可与限制：`docs\library-restore.md`。
- 回归：`node selftest.mjs`（作文/写作/词汇，20 项）与 `node selftest-library.mjs`（历史模块，9 项）。

## 教育工作台（按来源文件分版）

- `workbenches/01-omniedu-model/` — OmniEdu 教育模型工作台（源文件 `docs/articles/articles/a1.md`）：OmniEdu-Pro-9B Q6_K + mmproj 接入本机 PolyServe（`omniedu-pro-9b`，`127.0.0.1:8090`）。
- `workbenches/02-dsh-connections/` — DSH 三连接工作台（源文件 `a2.md`）：WorkBuddy 5.43.13 / TRAE 4.20.8 / Qoder 1.27.1（精确版本豁免）的 profile 清单、审计脚本与重启后验证步骤。
- `workbenches/03-deeptutor/` — DeepTutor v1.8.0 工作台（源文件 `a3.md`）：独立 Python 3.12 venv（`deeptutor[full]==1.8.0`），数据隔离在工作台 `data/`。
- 总索引：`workbenches/README.md`；三篇文章正文与官方 README 快照：`docs/articles/`。

## 三步上手

英语阅读彩色标注词汇翻译（一图一页 A4 PDF，音标 / 释义 / 语境）新增入口：

```powershell
node .\education-cli\package\bin\edu.mjs vocab build `
  --in .\education-cli\modules\teach-vocab\data\english_reading_spec.json `
  --out "$env:USERPROFILE\Desktop\英语阅读_彩色标注词汇翻译_A4.pdf"
```

模块说明见 `modules/teach-vocab/README.md`。

```powershell
# 1. 看能力状态
node .\education-cli\package\bin\edu.mjs doctor

# 2. 查资料 / 看规则
node .\education-cli\modules\teach-essay\bin\teach-essay.mjs search --q 苏轼 --stage 初中 --limit 5
node .\education-cli\modules\teach-essay\bin\teach-essay.mjs rules --scheme gaokao60
node .\education-cli\modules\teach-essay\bin\teach-essay.mjs rules --scheme juniorDescriptive

# 3. 证据化研判（默认 Markdown；加 --json 供程序调用）
node .\education-cli\modules\teach-essay\bin\teach-essay.mjs judge `
  --in .\education-cli\modules\teach-write\examples\示范_说理议论_在慢处守灯在急处立身.md `
  --grade 11 --genre argument --min 700 --prompt "在快与慢之间，如何安放自己的节奏？"
```

原有通用机检仍可单进程调用：

```powershell
node .\education-cli\package\bin\edu.mjs write check 作文.md --genre narrative-person
node .\education-cli\package\bin\edu.mjs write brief --genre argument-view --grade 10 --topic 材料核心词
```

## 本轮新增/恢复

| 能力 | 位置 | 说明 |
|---|---|---|
| 统一入口 | `package/bin/edu.mjs` | `doctor/list/essay/write/version`；作文模块单进程转发 |
| 作文研判 | `modules/teach-essay/bin/teach-essay.mjs` | `status/rules/list/search/judge/stats` |
| 特征抽取 | `modules/teach-essay/lib/features.mjs` | 字/段/句、首尾照应、具体证据、抽象/论证信号、套话词表、题目关键词覆盖、文种线索 |
| 教师人工清单输出 | `modules/teach-essay/lib/judge.mjs` | 硬约束→分维证据→优先修改 1–3 条→人工档位锚点 |
| 规则库 | `modules/teach-essay/rules/rubric.json` | 高考 60 分参考三维；初中四维 A–D；文体侧重、反馈规则、来源 |
| 通用写作机检 | `modules/teach-write/` | 从本机已安装技能复制；保留写作卡、21+ 文种数据、check 脚本 |
| 资料下载/校验 | `scripts/fetch-essay-sources.mjs` | 固化 13 个开源仓库快照、6 份官方文件、6 个公开页、5 篇公版文本；写 SHA-256/commit/许可 |
| 官方文本抽取 | `scripts/extract_official.py` | PDF→可检索文本；高中 zip 仅抽语文课标 |
| 语料规范化 | `scripts/build_essay_corpus.py` | 正文、元数据、点评分开；公开页的学生简介/姓名/学校/成绩剔除 |
| 规律统计 | `scripts/mine_essay_corpus.mjs` | 分学段/年级/文种、带分语料相关与不确定性、教师点评主题 |
| 端到端自测 | `selftest.mjs` | 20 项，覆盖台账哈希、脱敏、统计口径、量表、研判、隐私、CLI 转发 |

## 数据在哪里

```text
data/essay-research/
├─ sources.json                     # 每条来源 URL / commit / 许可 / 字节 / SHA-256
├─ downloads/
│  ├─ github/<repo>/                # 13 个固定 commit 下载；涛涛仅选写作/评分/课标相关文件
│  ├─ official/                     # 课标与评分材料 6 份（PDF/zip）
│  ├─ web/                          # 6 个公开教育页原始 HTML（本地私有，含公开作者简介）
│  └─ public-domain/                # 5 篇古公版文论纯文本
├─ extracted/
│  ├─ official-extraction.json      # 页数/字符数/空页
│  └─ official/*.txt                # 官方 PDF 文本；义教课标扫描件无文字层
├─ corpus/
│  ├─ essays.jsonl                  # 344 篇规范语料（已剔除作者简介）
│  ├─ expert_commentary.jsonl       # 15 条公开教师点评
│  └─ manifest.json                 # 数量、来源、核验状态、采样警告
├─ analysis/
│  ├─ stats.json                    # 分学段/年级/文种统计、相关 CI、教师主题
│  └─ features.jsonl                # 逐篇可解释特征
├─ catalog/books.json|csv           # 公版已下载 + 正规馆藏书目线索
└─ reports/                         # 资料清单、规律分析、评判规则、验收
```

公开原始页含学生作者信息，仅留本机；下游应使用 `corpus/` 去标识版本。不要把该目录原始网页上传到网络或放入公开代码仓。

## 研判输出如何读

- `score` 恒为 `null`，`scoreStatus="teacher_only"`。高中输出给教师 60 分制档位锚点，不自动合成总分；初中只给 A–D 描述标准，数字口径按当地当年方案。
- `gates`：缺题、严重不足、重复段、过少分段、中文半角标点、套话、隐私线索等。`--strict` 遇到重点硬伤退出码为 1，适合批处理卡口。
- `observations`：每条带 `[observed/watch/todo/red_flag]` 状态；`red_flag` 是复核优先级，不是最终判分/作者鉴定。
- `reviewLane`：`P1 先修硬约束`、`P1 先清套话再评内容`、`P2 常规面批`、`P3 升格候选（教师复核）`。这是面批排序，不是奖状/等级。
- `evidence`：机器定位的动作/细节/论证/定义片段；必须回原文看语境，自动片段可能存在截断或误配。
- `checklists`：教师人工定档用的维度与档位；`priorityFixes` 最多 3 条，指向具体句段或可执行练习。
- `--prompt` 提取的关键词可能含切词噪声；重要任务请用 `--keywords 核心概念1,核心概念2` 显式给出。系统只做字面覆盖线索，语义扣题由教师读全文判断。

## 规则内核

1. 先锁学段、地区、当年评分方案、题目、字数、文体要求。
2. 先核对硬约束与风险，后看内容/结构/语言/发展亮点。
3. 初中四维：内容与立意、结构与条理、语言与表达、规范与任务完成。
4. 高中参考三维：内容 20、表达 20、发展等级 20；四项发展特质不求全，议论文辞藻不替代论证，记叙文辞藻不替代真实细节。
5. 所有词频/密度只作观察线索；“在当今、综上所述”等命中不证明 AI 作者，只提示检查空话或机械表达。
6. 每个学生问题只改最高杠杆 1–2 处；补写真实经历时标为学生核实，避免替学生编事件。

详见 `data/essay-research/reports/03_作文评判规则.md`。

## 自测与复现

```powershell
node .\education-cli\selftest.mjs
node .\education-cli\scripts\mine_essay_corpus.mjs
python -X utf8 .\education-cli\scripts\extract_official.py
python -X utf8 .\education-cli\scripts\build_essay_corpus.py
python -X utf8 .\education-cli\scripts\build_book_csv.py
```

下载重跑：`node .\education-cli\scripts\fetch-essay-sources.mjs`（需网络与 GitHub CLI；固定本机已知网络可用的 GitHub API 通道）。当前自测 **20/20 通过**，详见 `data/essay-research/reports/04_CLI完善与验收报告.md`。

## 已知边界

- 通用题库来自 GitHub `xiaoyang111222/cn-math-taxonomy`（CC BY-NC 4.0，AI 生成初稿，未经教师审核）；个人学习/教学/研究可用并需署名，商业使用需另行授权。
- `teach-exam` 已接入 7 个公开来源并下载 8 份海淀公开试卷 PDF（数学 4、物理 3、政治 1；2024/2025；**非完整题库、非官方发布**）；版权归原权利方，仅个人学习、不二次分发，不绕过登录/付费墙。来源见 `docs\exam-sources.md`。
- 没有官方核验的自动评分金标；现有规则是“教师可用的证据化参考”，不是可替代阅卷的模型。
- 初中样文只有若干年份地区（2010、2019、2023、2024、2025），覆盖不足做逐年年级规律。
- 现代商业教辅受版权保护，只列馆藏/购买书目；开放高分汇编的来源凭证有限，已在每条与报告中标注。
