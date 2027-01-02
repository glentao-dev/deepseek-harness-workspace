# education-cli-restore

为中学工作区的 `education-cli` 恢复 7 个历史模块、GitHub 题库，并增强 `teach-exam` 公开试卷接入能力的组件快照（2027-01-02 更新）。

## 内容

- `overlay/modules/teach-{quiz,review,graph,grade,solve,parse,exam}/`：7 个可执行模块
- `teach-exam` 当前支持：来源台账、文章页抓取、PDF/文档直链、按标题命名保存、重复下载跳过、索引重建、按科目/年级/年份/类型检索
- `overlay/package/lib/modkit.mjs`：无依赖公共工具（支持 `EDU_CLI_LIBRARY` 隔离测试）
- `overlay/package/bin/edu.mjs`：统一入口补丁（在原 3 个模块基础上接入 7 个历史模块）
- `overlay/data/scripts/build-library.mjs`：GitHub 题库 → 本地标准格式
- `overlay/selftest-library.mjs`：9 项隔离回归；`overlay/docs/library-restore.md`、`overlay/docs/exam-sources.md`：命令、来源与边界

## GitHub 数据源

- 仓库：<https://github.com/xiaoyang111222/cn-math-taxonomy>
- 固定 commit：`c75e3c78037fd1e80f5b5826d99d1c2a448aca86`
- 许可：**CC BY-NC 4.0**（个人学习/教学/研究免费并署名；商业用途需另行授权）
- 本地已有题库：18,494 题 / 4,538 知识点 / 7,301 边 / 1,637 章。本组件**不含**上游数据文件，避免随源码再分发 CC BY-NC 数据集；也不含原有 `teach-essay`、`teach-write`、`teach-vocab` 实现。

## 公开试卷样本库（仅本机）

- 2027-01-02 已接入 7 个公开来源并下载 8 份海淀公开试卷 PDF：数学 4、物理 3、政治 1；年级 8/9/11/12；2024/2025。
- 来源为公开教育文章页和公开 CDN，**非教育局官方发布、非完整题库**；`overlay/docs/exam-sources.md` 列出全部来源 URL。
- **不随组件分发试卷 PDF**：版权归原权利方，仅限个人学习、不二次分发；不绕过登录、验证码或付费墙。
- 使用：`edu exam stats --json`、`edu exam search --subject math --grade 9 --json`、`edu exam sources --json`、`edu exam crawl --source <id> --json`、`edu exam download --source <id> --json`。

## 验证（本次落地）

- `edu doctor`：10 个模块全部 `●`；题库 18,494 题。
- 原 `selftest.mjs`：20/20；`selftest-library.mjs`：9/9。
- 试卷索引：8 项，`math=4, physics=3, politics=1`；PDF 均用 PyMuPDF 核对可读；重复下载 `downloaded=0, skippedExisting=1`。

## 必须保留的边界

- 题库是上游 AI 生成初稿，未经教师审核，教学前抽样核对。
- 试卷公开样本库有覆盖限制且可能因来源撤下而变化；不得宣称为完整海淀真题库。
- 未成年人数据不出本机；作文 score=null、机检只作线索等原有边界不变。
