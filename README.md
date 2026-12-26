<div align="center">

<img src="public/icons/icon-192.png" width="84" alt="楚汉棋社">

# 楚汉棋社

**今天，和谁下盘棋？**

发一个链接就能和朋友对弈，也能和九档电脑棋手过招、闯残局、复盘找错。<br>
不用注册，装到桌面后断网也能下。中文 · English · Tiếng Việt。

<a href="https://chuhanxiangqi.com"><img alt="在线试玩 chuhanxiangqi.com" src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-chuhanxiangqi.com-913b31?style=for-the-badge"></a>

<a href="https://github.com/XSGZLS711/chuhan-xiangqi/actions/workflows/deploy.yml"><img alt="Test and deploy" src="https://github.com/XSGZLS711/chuhan-xiangqi/actions/workflows/deploy.yml/badge.svg"></a>
<a href="LICENSE"><img alt="License: AGPL-3.0-or-later" src="https://img.shields.io/badge/license-AGPL--3.0--or--later-2f6f5e"></a>
<img alt="React 19" src="https://img.shields.io/badge/React-19-20232a?logo=react">
<img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1%20%C2%B7%20Durable%20Objects-f38020?logo=cloudflare&logoColor=white">
<img alt="Fairy-Stockfish WebAssembly" src="https://img.shields.io/badge/Fairy--Stockfish-WebAssembly-654ff0?logo=webassembly&logoColor=white">
<img alt="PWA" src="https://img.shields.io/badge/PWA-%E7%A6%BB%E7%BA%BF%E5%8F%AF%E7%8E%A9-5a0fc8?logo=pwa">

[看看界面](#界面一览) · [功能清单](#已实现) · [本地开发](#开发与验证) · [部署](#部署到-cloudflare) · [许可](#许可) · [English](#english)

<br>

<img src="docs/readme/hero.webp" width="860" alt="楚汉棋社首页：电脑与手机">

</div>

## 界面一览

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/readme/friend.webp" width="250" alt="好友对弈"><br><b>好友对弈</b><br><sub>发链接邀请，双方准备后开局，快捷短语和表情聊天</sub></td>
    <td align="center" width="33%"><img src="docs/readme/ai.webp" width="250" alt="人机对弈"><br><b>人机对弈</b><br><sub>小白到特级大师九档，引擎在本机运行，随时看局势</sub></td>
    <td align="center" width="33%"><img src="docs/readme/review.webp" width="250" alt="复盘分析"><br><b>复盘分析</b><br><sub>局势图、关键失误、推荐着法，错着回到局面再练</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/endgames.webp" width="250" alt="残局闯关"><br><b>残局闯关</b><br><sub>入门杀法与古谱名局两条路线，逐关解锁、按提示用量给星</sub></td>
    <td align="center"><img src="docs/readme/practice.webp" width="250" alt="练习"><br><b>练习</b><br><sub>杀法专练、错题本、经典棋形图鉴、棋局工坊</sub></td>
    <td align="center"><img src="docs/readme/jieqi.webp" width="250" alt="揭棋"><br><b>揭棋与翻翻棋</b><br><sub>娱乐玩法，可以和好友或电脑下，不计入战绩</sub></td>
  </tr>
</table>

### 会动的棋盘

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/readme/opening-brush.webp" width="400" alt="走出当头炮时，名称以毛笔字写在河界上"><br><sub>认得九种布局：走出「当头炮」，名字一笔写在河界上，电脑应以「列炮」</sub></td>
    <td align="center" width="50%"><img src="docs/readme/endgame-stars.webp" width="240" alt="残局一步绝杀，盖印后三颗星依次落下"><br><sub>残局一步绝杀：盖下「绝杀」印章，三颗星依次砸下来</sub></td>
  </tr>
</table>

### 电脑与平板

<p align="center">
  <img src="docs/readme/desktop-ai.webp" width="49%" alt="电脑上的人机对局：棋盘占满高度，局势、棋谱和操作在右栏">
  <img src="docs/readme/desktop-review.webp" width="49%" alt="电脑上的复盘分析：箭头标出推荐着法，右栏讲解问题在哪">
</p>

### 三种语言

<p align="center">
  <img src="docs/readme/languages.webp" width="640" alt="首页的中文、英文、越南文界面">
</p>

<p align="center"><sub>英文棋谱用 WXF 记法，越南文用本地记法；棋子字形和楚河汉界保持原样。</sub></p>

首页按浏览器语言打开，也可以直接用某种语言的网址：[中文](https://chuhanxiangqi.com/zh/) · [English](https://chuhanxiangqi.com/en/) · [Tiếng Việt](https://chuhanxiangqi.com/vi/)。

## 关于

可通过邀请链接进入的中国象棋好友对战网页。无需注册，匿名座位身份由 HttpOnly Cookie 保存，棋室在 Durable Object 里，账号与对局存档在 D1。两位玩家入座并准备后开始，后续访客以观战身份进入。

## 已实现

<details>
<summary>展开完整功能清单</summary>

- 首页的五格分别是好友对弈、人机对弈、残局闯关、每日挑战和娱乐。娱乐里的翻翻棋和揭棋均可与好友或电脑对弈，支持本局聊天和悔棋。好友局通过链接邀请，双方准备后发子，悔棋需对方同意。电脑局在本机运行，离线也能玩。两种娱乐玩法均不计入普通战绩、棋谱或练习记录。底部导航可切换棋社、练习和我的。
- 中国象棋合法走棋、将军、将死、困毙、超时判负。
- 好友房的悔棋规则建房时选：「需对方同意」（默认；悔棋发出请求，对方同意才撤回，只撤自己那一步，对方已应着就连应着一起撤，终局后也能请求）、「不许悔棋」、「随便悔」（任意一方直接撤回最近一步，终局后也行；规则出现前建的房间、还没更新的旧页面建的房间和人机对局都是这样）。撤回时恢复棋子、吃子、轮次和该步开始时的用时。对方的悔棋请求和提和都在屏幕中间弹出小窗，问你婉拒还是同意（刚弹出的半秒内按了不算，免得误点）；对方婉拒时会弹出提示。同一个局面里提和、悔棋各只能问一次，婉拒或撤回后要等走过棋才能再问。没答复前双方都不能走子，发出的一方可以撤回；翻翻棋和揭棋一样。
- 好友房可以让子：建房时点「让子」一行打开一块棋盘，点哪个子就拿掉哪个，再点放回，将帅除外，上面的是对方让，下面的是我让；这里也能换执红执黑，让的人不变。准备桌上双方都能改，改了要对方重新准备。再来一局换边后，让子跟着人走。让子的好友对局照常计入战绩。
- 提和、认输、双方同意重新开局并交换红黑。
- 不限时或每方 10 / 20 / 30 分钟局时；计时局可加步时（1 / 2 / 3 / 5 分钟），再选经典计时的读秒（10 / 20 / 30 / 60 秒）或每步加时（5 / 10 / 20 / 30 秒）。服务器裁决时钟。
- 逐步棋谱、历史回看、从任意局面独立推演、棋谱文本导出。
- 翻转棋盘、合法落点提示、落子音效、聊天、称呼修改（开局前在座位旁，游客也能在「我的」里改）、在线状态、刷新恢复。
- 朋友在聊天软件里点开链接入座后，换浏览器再打开会变成观战。第一局开始前，原来那页关掉 15 秒后，他的座位可以由打开链接的人坐下；房主的座位不让。
- 手机对局固定在一个可视屏幕内，键盘弹出时自动调整高度；对手的座位在顶部，自己的座位和菜单、聊天在底栏。
- 电脑与横屏 iPad：棋盘占满屏幕高度，双方信息、棋谱与聊天、全部操作集中在右侧一栏，整页无需滚动；竖屏 iPad 沿用手机的底栏与抽屉，棋盘随屏幕放大。人机棋室同样如此。
- 界面只保留必要文字：不再有页脚、口号、副标题和功能小注；翻转棋盘、音效在电脑的页头，手机上不显示。
- 手机上聊天从底部窗口打开：快捷短语（朗读出来）、表情，也可以打字；新消息在发送方头像旁显示 5 秒。
- 终局时棋盘略微缩小进入结算画面，四个按钮：「再蒸一下」「再来一局」「分享」「复盘分析」；收到重开邀请时显示「应邀出战」。
- 「再蒸一下」与菜单悔棋按房间的悔棋规则：随便悔时直接撤回并继续，需同意时发出请求（等待中显示「等待同意」，对方的结算画面上变成「同意悔棋」），不许悔棋时按不了。非己方回合点击棋盘静默忽略。
- 终局后点「复盘分析」打开与人机对局相同的完整复盘页（局势图、分析讲解、报告、练习），返回后回到原棋室，可继续再来一局。
- 棋子使用自托管的 Ma Shan Zheng 字体子集，車字统一。字体来源：Google Fonts，授权见 public/fonts/OFL-MaShanZheng.txt。子集另含印章字与经典着法名称所用的字，补字取自同一字体的 npm 包 `@fontsource/ma-shan-zheng`。
- 经典着法：棋盘认得当头炮、士角炮、过宫炮、仙人指路、飞相局、起马局、顺炮、列炮、屏风马九种布局，以及铁门栓、闷杀、重炮、马后炮、双车错、卧槽马、挂角马七种杀法。走出布局时，名称像毛笔字一样在河界上一笔写出、随即渗入木纹，不到一秒，不妨碍下一步；杀法的名称直接写进绝杀印章，图形同时画在棋盘上；棋谱里该步盖一枚小印。识别在 `lib/patterns.ts`；`lib/classics.ts` 为每一种留了一盘演示棋局，`tests/patterns.test.ts` 检查每个演示合法、最后一步才被认出。
- 落子声取自 Freesound 上 JJTaynos 的 CC0 录音，出处与处理方式见 public/sounds/SOURCE.md；吃子、将军、绝杀在它之外用 Web Audio 合成，吃子和将军时还会喊一声录好的「吃」「将军」。音效与手机上正在播放的音乐、有声书混在一起，不会让它们暂停。
- 走棋时棋子起落并按距离调整滑行时间，吃子时被吃棋子先被压住再碎裂消散，悔棋吃子会让棋子回到盘上；将军有刀光与棋盘微颤，绝杀有毛笔落字、涟漪、火星与印章。分开的落子、吃子与终局合成音效，可关闭。
- 计时局最后 30 秒的时钟会变红闪动；棋谱自动滚动到当前着法，聊天自动滚动到最新消息；提示条数秒后自动消失。
- 双方吃子栏按车、马、炮、象、士、兵归类计数，跟随悔棋、复盘、推演和重开更新。
- 自动跟随系统深浅色，适配手机安全区域，并尊重系统减少动态效果设置。
- 实时同步：每个棋室一个 Durable Object，通过 WebSocket 推送，服务器的闹钟判超时；连不上 WebSocket 时退回长轮询。配合服务器版本比较，避免并发操作覆盖；聊天和改名不算棋局变化，不会顶掉同时发出的着法。自己走的子先在本机显示，不等服务器答复；被拒绝就退回去。
- 三次重复局面时，按 2011 年《象棋竞赛规则》第 24 至 26 条的核心条款裁决：一方循环里每步都是将、捉或杀的判负（长将、长捉、长杀），双方都是或都不是则判和；60 回合未吃子判和；双方都没有车、马、炮、兵（卒）时立即判和。
- 可安装为应用（PWA，桌面与安卓 Chrome）：断网也能打开大厅与 `/ai/` 人机对局，引擎在第一次打开 `/ai/` 时存到设备上；好友房间需要联网，断网时提示打不开，不显示旧棋局。

</details>

## 棋力成长

游客也能使用练习和我的。「练习」提供杀法专练、错题本、经典棋形图鉴和棋局工坊。「我的」展示实战表现趋势和开局偏好。右上角的设置可选择棋盘与棋子、调整对局音效和动画、查看对局规则。

- 杀法专练按残局题库的终局杀法和步数选题。沿题解下时，黑方按题解应对。走出其他变化时，引擎从实际局面续下。限步内走出目标杀法，会在闯关地图上点亮这一关。可以用提示。看答案演示后要重新练习，亲自完成才能点亮。
- 闯关时页面被重新加载（刷新，或手机在切到别的应用时把页面收走、回来再载入），这一关接着原来的局面，已经走的棋、用过的提示和过关结果都在，同一次过关不重复计数。从链接或地图进入仍从头开始。这份记录只存在本机，只留最新的一关，退出登录时清除。
- 点亮的关卡可从地图重练。点亮和重练都不增加正式星数或过关次数，不改变「继续」位置。入门杀法和古谱名局各自按顺序闯关，走到点亮的关卡后，正式通过它才能继续。点亮题号与闯关进度一起同步到账号，退出时从本机清除。
- 首页火花在当天完成每日挑战后变红。跨日时保留截至昨天的连续天数，火花恢复灰色。

- 每日挑战（`/ai/?daily`）按设备当地日期轮换一至三步杀。独立完成得三星，使用提示最多两星，使用答案最多一星，悔棋不扣星。当天重试保留限制和最高成绩。每日题单独记录，不计入对局战绩，也不解锁章节或改变闯关的「继续」位置。
- 实战表现和错题本只看最近 20 局本人参与、从标准局面开始的对局。使用本机已完成的复盘，深度分析已算完的步骤优先。趋势展示其中最近 10 局本方的走子准确度，算法与复盘报告一致。该分数不用于排名。
- 错题本收本人被标为「差」「错」「漏杀」「送杀」的步，「中」只在复盘里标出。可直接回到走错前的局面。独立找出引擎首选后标记为已纠正，可以接着练另一盘的错题，也可回看原局。用过提示或答案的题需下次独立完成。
- 错题本和经典棋形图鉴都能进入开局专练。「开始练习」打开和首页一样的人机设置，并带上选好的布局。前几步先摆好，悔棋保留开局。这样的对局存进最近对局，可以复盘，不计入战绩。图鉴保留逐着演示，实战点亮仍只计算本人亲自走出的棋形。
- 棋局工坊有三种新建：走出开局（也能让子）、摆残局、导入棋谱。存下来的都在「我的棋局」，人机设置的自定义开局列的是其中的开局和让子。残局可以定目标（先走方胜或和），由特级大师防守，达成一次记一次练成；自由练的残局、开局和让子由练的人选执子和难度。只存本机，每类最多 50 个，不随账号同步。
- 发给朋友的是一条 `/ai/?share=…` 链接，名字、目标和局面都写在链接里，服务器不另存。朋友点开先看到是什么棋局，不用登录就能和 AI 练，也能存到自己的棋局。目标能不能达成没有用引擎验证。
- 摆残局时点一下棋子拿起，再点一下拿掉，点空位挪过去。导入支持粘贴、分享链接和纯文本文件（UTF-8、GBK、Big5）。读取后先核对局面，再载入摆棋或进入复盘。错着可回到原文定位修改。进入分析或对弈后返回时，本页保留草稿，刷新后清空。
- 每日记录、辅助记录和纠错标记保存在本机，退出登录时清除。棋盘主题保留在设备上。战报图片在本地生成，只包含终局棋盘、局次、结果和棋社名称。

## 账号（Google 登录）

不登录照样能下棋。底部的「我的」里可以用 Google 账号登录，只请求基本资料（openid、email、profile），在 Worker 内完成授权码 + PKCE 流程，不保存 Google 的令牌。登录后会换一个新的会话 Cookie（HttpOnly，180 天），最近 30 天内以匿名身份坐过的棋室座位转到账号名下，换设备登录同一账号也能认出你。「我的」展示战绩和最近对局，每页三局，点击任意一局可复盘；残局闯关有自己的星数和次数，不列在最近对局里。登录后可以在设置里退出登录（先把本机的对局和残局进度传到账号，再从这个浏览器里清掉，下一个在这台设备上登录的人看不到、也不会并进自己的账号；断网时退不出去；页面开着时登录已经失效的，传不上去，直接清掉退出）、删除账号（账号、登录方式与所有会话立即删除），[隐私说明](public/privacy.html)和反馈也在那里。服务器没有配置 Google 客户端时，登录按钮不显示。

赛事裁判细则的完整案例不在当前裁决范围内，页面规则中有明确说明。当前版本不包含排位或付费模块。

## 人机练习与局势分析

首页「人机对弈」进入独立的 `/ai/` 棋室。支持选择红黑方、从小白到特级大师九个档位（小白、菜鸟、入门、初级、中级、高级、精英、大师、特级大师，用滑块选择，下方显示本机对局里你对这一档的战绩；上次开局时选的档位和红黑方记在本机 `localStorage` 的 `chuhan-ai-setup`，下次打开设置时直接选好）、悔棋、认输、棋谱回看和独立推演。悔棋回到我方上一次落子前，包含 AI 已走的回复。练习局只保存在页面内，刷新会清空。首次设置时右上角退出返回首页；已有棋局时关闭设置会继续当前对局。

设置里的「开局」默认是标准开局，也可以选九种布局，或在「自定义」里替双方走出开局、贴棋谱、起名保存（只存本机，最多 50 个）。走第一步之前点左下角的「让子」，就在这块棋盘上点掉任意棋子，再点放回，将帅除外。这里能换执红执黑，让子跟着人走。选了开局或让子的对局不计入对这一档的战绩、实战表现和错题本。

人机对局与推演同样有落子音效、将军与绝杀动画（音效开关与好友对局共用，在电脑的页头）。局势分析可开关，展示红方视角评分、推荐着法、后续变化及搜索深度；评分不是胜率。分析适用于当前练习、复盘或推演局面。手机使用底部详情窗口，棋盘不随窗口开关缩小。

Fairy-Stockfish 以 WebAssembly 在独立 Worker 内计算，选择象棋规则；搜索线程比设备的逻辑核心少一个（1 到 4 个），哈希按设备内存取 32、64 或 128 MiB。象棋神经网络（NNUE，`public/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz`，压缩后约 4.9 MB）在引擎启动后再下载，不耽误开局：到了之后「精英」「大师」「特级大师」和分析改用它评估，「小白」到「高级」用经典评估器；除「特级大师」外都只用一个线程。引擎调到最弱也只到「入门」左右，所以「小白」「菜鸟」每步另有一定概率随手走一步合法棋（`slipMove`）；下载不了（第一次打开就断网，或浏览器没有 DecompressionStream）就一直用经典评估器。`npm run match:ai` 让两种设置自对弈，用来校准难度，九档的校准结果见下表。整局复盘每个局面至少算 1 秒，最佳线不到 12 层就接着算（最多 3 秒），走前局面同时找三条线（MultiPV 3），和最佳着差不到 5 个百分点的着法一并列为推荐；初评为差、错的一步（一步丢掉三成以上胜率的除外，那种错到哪一层都一样）和漏杀、送杀，再用两倍半时间、至少 16 层重算后才定级。复盘记下所用的评估器（网络或经典），换了评估器的半截分析会从头重算。难度是搜索预算与引擎技能档位，不对应已测定的等级分。对战和分析串行执行；悔棋、换局、复盘或页面转入后台会取消当前任务，旧结果不能落入新局面。裁决仍以本项目棋规为准，复杂赛事规则未完整覆盖。

九档的强弱是让相邻两档自对弈定的（2026-12，每对至少 112 盘，和棋算半分）：「入门」和「特级大师」固定，中间六阶调到一样陡，每一档基本必胜前一档。技能值低于 20 时，引擎在第「技能值 + 1」层（最少 1 层）就选定着法，再往下算不会改变这步棋，所以这些档位的层数都不超过它；层数先到、1.5 秒只是上限，手机快慢几乎不影响强弱，「特级大师」除外。

| 档位     | 技能值 | 层数        | 评估         | 随手走 | 对前一档的得分率 |
| -------- | ------ | ----------- | ------------ | ------ | ---------------- |
| 小白     | -20    | 1           | 经典         | 85%    | —                |
| 菜鸟     | -20    | 1           | 经典         | 24%    | 84%              |
| 入门     | -10    | 4           | 经典         | —      | 86%              |
| 初级     | -2     | 1           | 经典         | —      | 97%              |
| 中级     | 4      | 5           | 经典         | —      | 97%              |
| 高级     | 14     | 7           | 经典         | —      | 98%              |
| 精英     | 7      | 8           | 网络         | —      | 99%              |
| 大师     | 20     | 9           | 网络         | —      | 96%              |
| 特级大师 | 20     | 限时 1.5 秒 | 网络，多线程 | —      | 98%              |

`/ai/` 需要 SharedArrayBuffer，因此页面必须“跨源隔离”。Worker 通过 `public/_headers` 为 `/ai` 与 `/ai/*`（含引擎文件）下发 COOP/COEP，隔离不靠 Service Worker；开发服务器在 `vite.config.ts` 里用中间件下发相同的头。装成应用后的 Service Worker（`web/sw.js`）只在设备上存页面和引擎，存下的响应带着同样的头，所以断网时 `/ai/` 仍然隔离、引擎照常启动。需要支持 WebAssembly SIMD 与 SharedArrayBuffer 的现代浏览器，加载失败会提示重试；不支持的内置浏览器请改用系统浏览器。

引擎版本、对应源码、构建说明及 GPL-3.0 许可见 `public/ai/engine/SOURCE.md`、`Copying.txt` 与 `AUTHORS`。打包进页面的其他依赖及其许可由构建生成到 `dist/client/third-party-licenses.md`，随网站发布。

## 开发与验证

技术栈：Vite + React 前端；一个 Cloudflare Worker（Hono）同时提供静态页面与 `/api/*`；棋室用 Durable Object，账号与对局存档用 D1。页面是静态资源，只有 `/api/*` 会唤醒 Worker。

```bash
npm install
npm run dev          # 自动迁移本地 D1，然后启动 http://localhost:5173
npm run build        # 生成 dist/（dist/client 为页面，dist/chuhan_xiangqi 为 Worker）
npm run preview      # 本地预览构建结果
```

数据库定义在 `db/schema.ts`，用 `npm run db:generate` 生成迁移到 `drizzle/`；本地迁移是 `npm run db:migrate:local`，`npm run dev` 会自动执行。

- `npm test`：棋规与对局状态测试，包含标准开局三层走法总数 44 / 1920 / 79666。
- `npm run test:mobile`：再战邀请、终局悔棋、静默点击、聊天气泡与旧棋谱兼容。
- `npm run test:growth` 覆盖每日题轮换与连续天数、复盘缓存、错题直达、开局识别、三语界面渲染和战报绘图。`npm run test:analysis` 也会运行它。
- 启动本机开发服务后，`node tests/mistake-book.test.mjs http://127.0.0.1:5173` 用临时浏览器验证错题重练、跨局接续、回看与退出隔离。
- `node tests/mate-practice.test.mjs http://127.0.0.1:5173` 验证专练点亮、双标签逐关解锁、禁用存储时继续闯关和账号同步晚于题库载入的情况。
- `npm run test:ui`：吃子分组、走棋过渡、音效去重与终局提示判断。
- `npm run test:ai`：坐标/FEN、红黑悔棋、评分视角、串行取消及真实 WASM 六步合法走棋与分析。
- `npm run test:identity`：同源与 Cookie 身份规则、`/ai` 隔离响应头、Worker 只在 `/api/*` 运行的部署配置检查；Google 登录的 PKCE、回跳地址与令牌校验；在临时本地 D1 上验证建号、会话、座位转移、换号、过期（含每天的过期会话清理）、退出与删除账号，以及最近对局按游标增量同步。
- `npm run test:online -- http://localhost:5173`：通过两个独立身份及观战者验证 API 对局流程。
- `npm run test:offline`：构建后在 Chromium 里检查应用清单与图标；打开一次 `/ai/` 后断网重载，验证页面仍跨源隔离、引擎能启动并搜索、大厅能打开、好友房间提示打不开，任何 `/api/` 响应都不进缓存；最后验证 Service Worker 的关闭开关。
- `npm run typecheck`：类型检查。

棋局没有公开列表；持有棋室链接者可以进入或观战。保留原浏览器数据（Cookie）可恢复座位。重开前可导出棋谱；重开会替换当前棋谱。

## 部署到 Cloudflare

仓库不含任何账号信息，首次上线需要你自己完成：

1. `npx wrangler login`，然后创建两个数据库：`npx wrangler d1 create chuhan-xiangqi` 与 `npx wrangler d1 create chuhan-xiangqi-staging`，把输出的 `database_id` 分别填进 `wrangler.jsonc`（顶层与 `env.staging`）。
2. 先上预发：`npm run db:migrate:staging && npm run deploy:staging`，用 Cloudflare 给的 `*.workers.dev` 地址验证。
3. 再上线：`npm run db:migrate:production && npm run deploy`。正式环境在 https://chuhanxiangqi.com ，预发在 https://staging.chuhanxiangqi.com （见 `wrangler.jsonc` 的 `routes`）。
4. 自动部署：在 GitHub 仓库的 Settings → Secrets 中添加 `CLOUDFLARE_API_TOKEN`（建议基于 “Edit Cloudflare Workers” 模板，并确认含 D1 编辑权限）与 `CLOUDFLARE_ACCOUNT_ID`。之后推送到 `main` 会先跑测试，再自动更新预发；上线则在 Actions 里手动运行 “Test and deploy” 并选择 `production`。未配置密钥时只跑测试，不部署。

### 开启 Google 登录

1. 在 Google Cloud Console 的 Google Auth Platform 里配置应用信息（应用名、支持邮箱、授权域名 `chuhanxiangqi.com`、隐私政策 `https://chuhanxiangqi.com/privacy`），再创建一个「Web 应用」OAuth 客户端，已获授权的重定向 URI 填：`https://chuhanxiangqi.com/api/auth/google/callback`、`https://staging.chuhanxiangqi.com/api/auth/google/callback`、`http://localhost:5173/api/auth/google/callback`。
2. 把客户端 ID 与密钥写进 Worker：正式环境 `npx wrangler secret put GOOGLE_CLIENT_ID` 和 `npx wrangler secret put GOOGLE_CLIENT_SECRET`，预发环境同样两条命令再加 `--env staging`。本地开发写在项目根目录的 `.dev.vars`（已被 Git 忽略）：

   ```
   GOOGLE_CLIENT_ID=…
   GOOGLE_CLIENT_SECRET=…
   ```

3. 账号表由 `drizzle/0001_accounts.sql` 建立：GitHub Actions 部署前会自动迁移；手动部署时先运行对应的 `db:migrate:*`。迁移之前即使先部署了新代码，下棋也不受影响，只是不显示登录。

旧的 GitHub Pages 前端与旧后端互相独立：本版本不再向 Pages 发布，旧站停留在最后一次发布的状态；新旧站点使用各自的数据库，棋局不会迁移。

## English

Chuhan Xiangqi is a free Chinese chess (xiangqi) site at **[chuhanxiangqi.com](https://chuhanxiangqi.com)**. Send a link to play a friend, or play nine levels of Fairy-Stockfish running in your browser. It also has endgame levels, a daily puzzle, game review with an engine, mate drills and a mistake book, plus the jieqi and flip-chess variants. No sign-up needed. Signing in with Google keeps your games and progress across devices. It installs as an app and plays the computer offline. The interface is in Chinese, English (WXF notation) and Vietnamese.

It is a Vite + React app with one Cloudflare Worker (Hono). Durable Objects run friend rooms and D1 stores accounts. See [开发与验证](#开发与验证) for commands and [许可](#许可) for licences.

## 许可

- 娱乐入口插画和无字胡桃木棋背（`assets/leisure-back.svg`）为项目原创素材，随项目采用 AGPL-3.0-or-later。

- 棋社和练习的分层插画（`assets/club/`，由项目原创动效稿导出）、首页棋子、连续挑战图标及「楚河夜渡」插画（`public/art/`）为项目原创素材。

本项目的代码和我们自己画的美术（SVG、CSS）以 GNU Affero General Public License 第 3 版或（由你选择）任何更新的版本授权，全文见 `LICENSE`。简单说：可以用、改、自己架站；但把改过的版本提供给别人用，包括只是架成网站让人访问，就要按同一许可向这些用户提供完整源码。

下面这些各有自己的许可，不在上面的范围内：

- 象棋引擎 Fairy-Stockfish（`public/ai/engine/`）：GPL-3.0，见该目录的 `SOURCE.md`、`Copying.txt` 与 `AUTHORS`。
- 象棋神经网络 `public/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz`（Pikafish 开发者训练，随 Fairy-Stockfish-NNUE 发布）：GPL-3.0，来源与校验值见同目录 `SOURCE.md`。
- 棋子字体 `assets/chuhan-pieces.woff2` 是 Ma Shan Zheng 的子集（含经典着法名称的字）：SIL Open Font License 1.1，见 `public/fonts/OFL-MaShanZheng.txt`。
- 落子声 `public/sounds/move.mp3`：CC0，见 `public/sounds/SOURCE.md`。
- 残局闯关题库 `lib/endgames.json`：入门杀法的局面来自 [xiangqi-lan](https://github.com/QiXinia/xiangqi-lan)（MIT，© 2026 QiXinia）；古谱名局的局面（《适情雅趣》《梦入神机》《烂柯神机》等明清古谱，本身属公有领域）取自 [canju12](https://github.com/liudada1980/canju12) 整理的题库（GPL-3.0），书名对照参考了 [xiangqi-pwa-offline](https://github.com/dffge552/xiangqi-pwa-offline)（MIT）。解法和步数是我们用 Fairy-Stockfish 算出并逐题核对的。
- 好友房的表情图 `public/emotes/`：微软 Fluent Emoji，MIT，见该目录的 `SOURCE.md` 与 `LICENSE-fluentui-emoji.txt`。
- 快捷短语的语音 `public/sounds/phrases/`：我们用开源语音模型 Kokoro-82M（Apache-2.0）生成，随本项目许可，生成方法见该目录的 `SOURCE.md`。
- 吃子、将军时喊的「吃」「将军」`public/sounds/calls/`：我们用开源语音模型 CosyVoice 2（Apache-2.0）生成，声线提示音来自 Kokoro-82M，随本项目许可，生成方法见 `public/sounds/SOURCE.md`。
- 复盘的单步与整局准确度（`lib/review.ts`）按 [Lichess lila](https://github.com/lichess-org/lila) 公开的算法重写：AGPL-3.0-or-later，与本项目相同。
- 打包进页面的 npm 依赖：各自的许可，构建时汇总到 `dist/client/third-party-licenses.md`。

`docs/readme/` 里的截图和动图录自本项目界面，随项目采用 AGPL-3.0-or-later，但其中出现的名字和印章同样适用下面这条。

名字和标志不随代码授权（AGPL 第 7 条第 e 款）：「楚汉棋社」「Chuhan Xiangqi」两个名字、印章标志（`public/icon.svg`、由它导出的应用图标 `public/icons/` 与页头的「楚」字印章）和分享图（`assets/og-image.svg`、`public/og-image.png`）。发布改过的版本请换上自己的名字和标志；如实写明「基于楚汉棋社」不受限制。

**License (English).** The code and our own artwork are licensed under the GNU AGPL, version 3 or (at your option) any later version; see `LICENSE`. If you run a modified version for other people, including as a website, you must offer them its complete source under the same license. The engine and its xiangqi network (GPL-3.0), the piece font (OFL-1.1), the move sound (CC0), the emote pictures (Fluent Emoji, MIT) and the bundled npm packages keep their own licenses, listed above. The names 楚汉棋社 and Chuhan Xiangqi, the seal logo and the share card are not licensed (AGPL section 7(e)): a modified version must carry its own name and logo; saying that it is based on Chuhan Xiangqi is fine.
