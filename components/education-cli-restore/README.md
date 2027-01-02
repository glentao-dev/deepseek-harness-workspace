# education-cli-restore

为中学工作区的 `education-cli` 恢复 7 个历史模块与通用题库的组件快照（2027-01-02）。

## 内容

- `overlay/modules/teach-{quiz,review,graph,grade,solve,parse,exam}/`：7 个可执行模块
- `overlay/package/lib/modkit.mjs`：无依赖公共工具（支持 `EDU_CLI_LIBRARY` 隔离测试）
- `overlay/package/bin/edu.mjs`：统一入口补丁（在原 3 个模块基础上接入 7 个历史模块）
- `overlay/data/scripts/build-library.mjs`：GitHub 题库 → 本地标准格式
- `overlay/selftest-library.mjs`：9 项隔离回归；`overlay/docs/library-restore.md`：命令、许可与边界

## GitHub 数据源

- 仓库：<https://github.com/xiaoyang111222/cn-math-taxonomy>
- 固定 commit：`c75e3c78037fd1e80f5b5826d99d1c2a448aca86`
- 许可：**CC BY-NC 4.0**（个人学习/教学/研究免费并署名；商业用途需另行授权）
- 下载 `README.md`、`LICENSE`、`data/topics.json`、`data/dependencies.json`、`data/questions.json` 到 `education-cli/data/resources/cn-math-taxonomy/`，写 `SOURCE.json` 记录 commit 与 SHA-256；随后在 CLI 根目录执行 `node data/scripts/build-library.mjs`。
- 本组件**不包含**上游数据文件，避免把 CC BY-NC 数据集随源码再分发；也不包含 `teach-essay`、`teach-write`、`teach-vocab` 的原有实现。

## 验证（本次落地）

- `edu doctor`：10 个模块全部 `●`，题库 18,494 题 / 4,538 知识点 / 7,301 边 / 1,637 章。
- 原 `selftest.mjs`：20/20；`selftest-library.mjs`：9/9。
- 恢复模块中 5 个来自本机旧会话源码留存记录；`teach-solve`、`teach-exam` 为按既有接口补写。

## 必须保留的边界

- 题库是上游 AI 生成初稿，未经教师审核，教学前抽样核对。
- `teach-exam` 默认不内置任何试卷来源，未恢复海淀真题库；只允许公开 URL 或本地公开/自有试卷，不登录、不绕过验证码/付费墙。
- 未成年人数据不出本机；作文 score=null、机检只作线索等原有边界不变。
