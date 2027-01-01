# oh-story 创作工作台渲染修复（@oh-story/dsh 0.2.1 × DSH 0.4.1-alpha.1）

## 现象

- 打开 Oh Story 的「创作工作台」（小说 / 短剧 / 互动游戏 / 视频解说工作台）时，整块面板变成错误边界：
  - 标题：`创作工作台 渲染遇到问题`
  - 正文：`Cannot read properties of undefined (reading filter)`
- 侧边栏与对话本身正常，只有工作台区域白屏。

## 根因

DSH 0.4.1-alpha.1 把会话快照里的待提交队列从 `pendingSubmissions` 搬进了新的 Inbox 投影：

- 旧：`snapshot.pendingSubmissions`（`PendingSubmission[]`，字段 `requestId` / `placement`）
- 新：`snapshot.inbox` → `{ queue, admitting, steering, steeringId, ... }`，行类型是 `PendingSubmission | UserMessage`
- 宿主源码 `dsh-api-session-controller/src/client/contract/snapshot.ts` 里已经没有 `pendingSubmissions` 字段。

`@oh-story/dsh@0.2.1` 的客户端 bundle（`lib/client.js`）渲染工作台时直接
`H = n(M => M.pendingSubmissions)` 然后 `H.filter(...)`：字段为 `undefined`，抛
`Cannot read properties of undefined (reading filter)`，被插件自带的 ErrorBoundary 捕获成「创作工作台 渲染遇到问题」。

插件 `engines` 声明为 `>=0.4.0-alpha.1 <0.4.1-0`，本机 0.4.1-alpha.1 是靠 `dsh plugin allow-version` 放行的，
所以插件能加载，但用的仍是旧快照契约。

## 修复

把 `lib/client.js` 里取「本地待提交请求」的那段换成兼容两种宿主形状的写法：

```js
H=n(M=>{if(Array.isArray(M.pendingSubmissions))return M.pendingSubmissions;
        let $=M.inbox;if(!$)return [];
        return [...($.queue??[]),...($.admitting??[]),...($.steering??[])]
          .filter(x=>x&&typeof x.requestId==="string")}),
ee=(0,I.useMemo)(()=>Ls(_,new Set(H.map(M=>M.requestId))),[_,H]),
```

语义核对：原实现把本地 echo 的 `requestId` 收集成集合交给 `Ls()`，由 `Ls()` 用消息的 `source.rpcId` 去重；
新 Inbox 投影已经把本地 echo 与宿主消息合并到 `queue / admitting / steering` 三行里，
所以只需挑出所有带字符串 `requestId` 的行即可（宿主消息行没有 `requestId`，会被过滤掉）。
`PendingSubmission.requestId` 的契约注释写明「the durable user/message source echoes it as rpcId」，与 `Ls()` 的比较口径一致。

## 应用与复现

```powershell
cd "$env:USERPROFILE\Documents\deepseek-harness\default-workspace"
python .\components\oh-story-workbench-compat\patch_oh_story_client.py            # 干跑，只报告
python .\components\oh-story-workbench-compat\patch_oh_story_client.py --apply    # 备份 + 打补丁 + node --check
```

- 脚本会自动定位 `~/.dsh/profiles/*/node_modules/@oh-story/dsh/lib/client.js`，先备份成
  `client.js.bak-dsh-compat-<时间>` 再替换，然后跑 `node --check`。
- 已经打过补丁会直接报 `[already]`，可重复执行；插件升级覆盖 `lib/client.js` 后重跑一次即可。
- 若上游改了这段压缩代码，脚本会报 `[no-anchor]`，需按新版代码刷新 `anchors/old.txt` 与 `anchors/new.txt`。

## 本机验证（2026-12-30）

- 宿主：DSH 0.4.1-alpha.1（`E:\DeepSeek Harness\resources\app.asar`）。DSH 于 10:25:22 完整重启，
  加载的就是打好补丁的 `client.js`；浏览器拿到的插件 bundle 里已无 `pendingSubmissions` 旧锚点。
- 复现与验证都在真实 Chromium 里做（DSH Web GUI `http://127.0.0.1:5459`）：
  - Oh Story 用文件名判定工作台，临时在工作区放一个 `正文.md` 就会自动展开「小说工作台」；
  - 补丁前：工作台一渲染就抛 `Cannot read properties of undefined (reading filter)`，整块变成错误边界；
  - 补丁后：`.oh-story-split-surface[data-open="true"]`，模式标签 `story` / 「小说」，
    内容区正常显示「文稿 对话 小说 目录 正文 预览 源码 …」，无 `.oh-story-error-boundary`，
    页面也没有未捕获异常；
  - 验证完删除临时 `正文.md`，工作台不再自动展开，界面无报错。
- 补丁脚本回归：拿 `dsh-ui-patch/oh-story-client.js.bak-20261230`（原始文件）跑 `--apply`，
  产出文件 SHA-256 = `FD7EAC0C3AD8294404751EB194586B2C3081DBF921C801772E45486F2798A26C`，
  与线上正在使用的 `client.js` 完全一致，`node --check` 通过。

## 本机文件

- 原始备份：`dsh-ui-patch/oh-story-client.js.bak-20261230`
- 补丁后：`dsh-ui-patch/oh-story-client.patched.js`（与 profile 内文件同哈希）
- 可复现脚本：`dsh-ui-patch/patch_oh_story_client.py`（本目录同一份，含 `anchors/`）

## 给上游的建议

- zenstory-ai/oh-story-dsh：把 `engines` 放宽到 `>=0.4.1-alpha.1 <0.4.2-0`，并把取待提交队列的代码改成读 `snapshot.inbox`；
  DSH 里同类读取（`pendingSubmissions`）在本机其它 40+ 插件里没有第二处，属于单点不兼容。
- DeepSeek Harness：移除快照字段时给出弃用期或版本标记，第三方插件就能少踩这类坑。

## 适用范围

- 只改本地 profile 里的插件 bundle，不改 DSH 本体，不动插件服务端代码与技能包。
- 不覆盖短剧 / 游戏 / 视频工作台的媒体生成链路（需各自 Key 与 Python/ffmpeg），本次只验证了渲染层。

## 功能截图 / Screenshot

![oh-story-workbench-compat screenshot](../../docs/images/plugins/oh-story-workbench-compat.png)

修复前后对比：`pendingSubmissions` → `inbox`，恢复 oh-story 工作台渲染（**修复示意图**，非真实界面截图）。

Before/after: `pendingSubmissions` → `inbox` restores the oh-story workbench render (**fix illustration**, not a real UI capture).

> 截图已去除本机敏感信息。 / Screenshot sanitized — no local sensitive information.
