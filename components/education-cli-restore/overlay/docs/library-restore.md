# 教育 CLI 历史模块与题库恢复（2027-01-02）

## 数据来源

- GitHub：`xiaoyang111222/cn-math-taxonomy`（https://github.com/xiaoyang111222/cn-math-taxonomy）
- 固定 commit：`c75e3c78037fd1e80f5b5826d99d1c2a448aca86`
- 许可：**CC BY-NC 4.0**。个人学习、教学、研究可免费使用并需署名；商业使用需另行授权。
- 本地来源台账：`data/resources/cn-math-taxonomy/SOURCE.json`（含每个文件的 SHA-256）。
- 下载文件：`data/topics.json`、`data/dependencies.json`、`data/questions.json`、`README.md`、`LICENSE`。

## 恢复内容

- 建库脚本：`data/scripts/build-library.mjs`，相对 CLI 根目录解析路径。
- 生成数据：`data/library/items.jsonl`、`graph.json`、`outline.json`、`stats.json`、`meta.json`。
- 恢复模块：`teach-quiz`、`teach-review`、`teach-graph`、`teach-grade`、`teach-solve`、`teach-parse`、`teach-exam`。
- 其中 5 个旧模块的来源是本机旧会话中留存的原始源码记录，已做路径可迁移改造；`teach-solve` 与 `teach-exam` 为按既有接口补写。
- 现有 `teach-essay`、`teach-write`、`teach-vocab` 保持不变。

## 常用命令（统一 `edu`）

```powershell
edu doctor
edu quiz practice --subject math --grade 8 --count 6 --json
edu quiz paper --subject physics --grade 8 --json
edu quiz search --q 勾股 --json
edu quiz outline --subject math --grade 8 --json
edu review schedule --grade 8 --by kp --json
edu review due --limit 50 --json
edu review rate --in ratings.json --json
edu graph stats --json
edu graph deps --id cnm_221 --depth 2 --json
edu grade grade --in answers.json --json
edu solve solve --text "3x+5=20" --json
edu solve formulas --json
edu parse parse --in 教材.md --json
edu parse import-taxonomy --json
edu exam selfcheck --json
edu exam stats --json
edu exam sources --json
edu exam crawl --source <来源id> --json
edu exam download --source <来源id> --json
edu exam search --subject math --grade 9 --json
```

## 边界（必须如实说明）

- 上游题库是 **AI 生成初稿，未经教师审核**；用于教学前需抽样核对题干、答案、解析与年级匹配。
- 数据许可为 CC BY-NC 4.0，不可用于商业收费课程/App/机构服务；公开分发也需遵守署名与非商业条款。
- `teach-exam` 已支持文章页抓取和 PDF 直链；本机 2027-01-02 已接入 7 个公开来源并下载 8 份海淀公开试卷 PDF（数学 4、物理 3、政治 1；年级 8/9/11/12；2024/2025）。这是公开样本库，**不是完整海淀题库**，不代表教育局官方发布。
- 试卷来自第三方公开教育网站/公开 CDN，版权归原权利方，仅限个人学习使用，不二次分发、不绕过登录/验证码/付费墙；部分 PDF 为扫描件、无文字层，提取题目需走 OCR。来源与文件清单见 `docs/exam-sources.md`。
- `teach-review` 用 SM-2 近似算法；复习卡与评分只写本地。
- `teach-solve` 是确定性解析求解器，不支持全部初高中题型；无法识别时返回明确错误。
- 未成年人数据不出本机；不向外部上传题目、成绩、作文或学生信息。

## 验证

- `edu doctor`：10 个模块均可用，题库数量与来源显示正常。
- 每个模块的 `selfcheck` / 代表性命令退出码 0。
- 包含历史模块的端到端自测：见 `selftest-library.mjs` 与主 `selftest.mjs`。
