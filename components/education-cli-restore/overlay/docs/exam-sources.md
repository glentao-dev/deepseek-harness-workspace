# 海淀公开试卷样本库（2027-01-02）

`teach-exam` 在本机接入了 7 个公开来源，下载并索引 8 份 PDF。它们来自公开教育网站与公开 CDN，**不是教育局官方发布，也不是完整海淀试卷库**。

## 已接入来源

| 来源 id | 名称 | URL | 类型 |
|---|---|---|---|
| 海淀-2025-初二上期末-数学 | 海淀区2025年初二(上)期末数学试卷（附答案） | https://www.xscxx.com/sjb/qmzt/202501208452.html | 文章页，1 份 PDF |
| 海淀-2025-初三上期末-数学 | 海淀区2025年初三(上)期末数学试卷及答案 | https://www.xscxx.com/xiaoshengchu/hdqxsc/2025052608511.html | 文章页，2 份 PDF（试卷+答案） |
| 海淀-2024-高二上期末-数学 | 2024北京海淀高二(上)期末数学 | https://cdn.gaokzx.com/zixunzhan/202403/b67ffbbe-abee-4c7c-8630-5f73d5cde19d.pdf | PDF 直链 |
| 海淀-2024-高三二模-物理 | 2024年北京海淀高三二模物理试题 | https://cdn.gaokzx.com/17152336804952024%E5%8C%97%E4%BA%AC%E6%B5%B7%E6%B7%80%E4%BA%8C%E6%A8%A1%E7%89%A9%E7%90%86%E8%AF%95%E9%A2%98.pdf | PDF 直链 |
| 海淀-2024-高三上期末-物理 | 海淀区2023-2024学年第一学期高三期末练习物理 | https://cdn.gaokzx.com/zixunzhan/202403/f9963bb2-1001-4586-9bed-36120c17c1e3.pdf | PDF 直链 |
| 海淀-2025-高三上期末-政治 | 海淀区2024-2025学年第一学期高三期末练习思想政治 | https://img.gaokaozhitongche.com/resource/pdf/paper/202501/20250121030840_ITNyXs.pdf | PDF 直链 |
| 海淀-2025-高三下期末-物理 | 海淀区2024-2025学年第二学期高三期末练习物理 | https://img.gaokaozhitongche.com/resource/pdf/paper/202505/20250509120146_ENekoF.pdf | PDF 直链 |

机器可读台账：`data/library/exams/sources.json`；索引：`data/library/exams/index.json`。

## 当前覆盖

- 共 8 个 PDF：数学 4（含 1 份答案页）、物理 3、政治 1。
- 年级：初二 1、初三 2（试卷+答案）、高二 1、高三 4。
- 年份：2024 年 3 份、2025 年 5 份；类型：期末 7、二模 1。
- 所有 PDF 已用 PyMuPDF/pdf 信息核对可读；部分为扫描件，文本提取需 OCR。

## 边界

- 版权归原权利方；仅限本机个人学习使用，不二次分发，不放入公开代码仓。
- 来源为第三方公开网页/公开 CDN，可能变动或撤下；本机已保存索引与文件用于离线使用。
- 不绕过任何登录、验证码或付费墙；不声称这份样本等于完整海淀真题库。
- 新增来源：`edu exam sources --add <id> --url <公开URL> --name <名称> [--subject math --grade 9 --year 2025 --type 期末]`，再 `crawl` → `download` → `reindex`。
