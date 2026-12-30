# 发布指南

本插件同时面向两条分发渠道：**GitHub（可被 DSH 的插件检索发现）** 和 **npm（DSH 插件市场的安装源）**。

---

## 一、GitHub

仓库地址：<https://github.com/glentao-dev/dsh-capability-pack>

### 关键动作（已完成，供复现）

```bash
cd dsh-capability-pack
git init -b main
git add .
git commit -m "feat: DSH workbench v1.3.0"
gh repo create dsh-capability-pack --public --source=. --remote=origin --push

# 让 DSH 的插件检索（dsh-find-plugin 走 GitHub topic）能找到
gh repo edit glentao-dev/dsh-capability-pack \
  --add-topic dsh-plugin \
  --add-topic deepseek-harness \
  --add-topic cordis-plugin \
  --add-topic mcp --add-topic skills
```

### 发布新版本

```bash
npm version patch          # 或 minor / major，会同步改 package.json 并打 tag
node tools/pack.mjs        # 重新生成 dist/dsh-capability-pack-<ver>.zip
git push --follow-tags
gh release create v$(node -p "require('./package.json').version") \
  "dist/dsh-capability-pack-$(node -p "require('./package.json').version").zip" \
  --title "v$(node -p "require('./package.json').version")" --notes-file CHANGELOG.md
```

---

## 二、npm（DSH 插件市场的安装源）

DSH 插件市场里的「安装」实际执行 `pnpm add <包名>`，所以包必须以 `dsh-` 前缀发布到 npm。

### 一次性准备

```bash
npm login                 # 需要 npm 账号（或 npm token）
npm whoami                # 确认身份
npm publish --dry-run     # 先看将发布哪些文件
```

`package.json` 已就绪：`private: false`、`files` 白名单、`keywords` 含 `dsh-plugin`、
`repository` / `homepage` / `bugs` 指向 GitHub。

### 发布

```bash
npm publish --access public
# 发布后：
npm view dsh-capability-pack version
```

### 发布物里刻意不含的东西

| 文件 | 原因 |
|---|---|
| `data/workbuddy-catalog.json` | 来自厂商市场的专家文案，属于第三方内容；使用者在**自己机器**上运行 `node tools/import-workbuddy.mjs` 生成 |
| `dist/*.zip` | 构建产物，只作为 GitHub Release 附件 |
| `*.bak-*`、`.scratch/` | 本地备份与临时文件 |

装完之后 `tools/install.mjs` 会自动调用导入器，所以缺这个文件不影响功能。

---

## 三、DSH 侧的发现链路

1. **插件检索**：`find_dsh_plugin` 优先读本机缓存（`$DSH_HOME/cache/dsh-find-plugin/registry.json`），
   再按 GitHub topic `dsh-plugin` 实时搜。仓库打好 topic 就能被搜到。
2. **安装**：`plugin_manager` 的 `install_bundle` 支持
   - npm 源：`dsh-capability-pack@<dsh 版本>`（需要先 npm publish）
   - 本地目录：`link:<绝对路径>`（开发时用）
3. **本包的官方安装路径**：`node tools/install.mjs --profile <profile>`，
   它会复制包体、登记 `dsh.profile.bundles`、**更新 `pnpm-lock.yaml`**（DSH 只认 lockfile 里的模块映射）、
   重建索引并跑一次启动体检。

---

## 四、发布前检查清单

```bash
node tools/validate-tools.mjs      # 工具 schema 合规（错一条插件激活就失败）
node tools/doctor.mjs check        # profile 有没有会让启动崩的行
node tools/build-index.mjs         # 索引可生成
node tools/pack.mjs                # 包可打
node --check index.js && node --check client.js
```

版本号三处要一致：`package.json` / `manifest.json` / `index.js` 里的 `PKG_VERSION`。
