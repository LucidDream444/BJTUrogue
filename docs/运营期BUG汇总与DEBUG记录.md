# 运营期BUG汇总与DEBUG记录

|项目|内容|
|---|---|
|文档用途|汇总公网运营阶段收集到的BUG，记录产生原因、DEBUG过程、修复提交与复现测试用例|
|数据快照|2026-12-03（服务器`82.157.132.139`生产库与日志，已清理僵尸账号）|
|代码基线|`origin/main`（2026-12-02 15:25，`dd68d04`）|
|本次修复提交|`17d438f`（D1/D4：账号档互通、封门卡出房间、图鉴返回键）、`4a60c9a`（D4/D5：游客登录统计与游客反馈命名）|
|文档DDL|2026-12-03 12:00|
|证据来源|生产SQLite库、`C:/bjtu/server/logs/`、服务器工单表、git提交与回归测试|
|Word版|`docs/运营期BUG记录与DEBUG过程.docx`|

> 说明：本文只统计**公网运营阶段**（2026-11-27开始有测试服反馈，2026-11-29公网上线）的真实反馈与线上日志；上线前的联调期BUG放在附录B，避免和运营期数据混在一起。工单里的手机号用户名已脱敏。

> **状态口径：**
> - **已修复（历史）**：最新`main`（`dd68d04`）里已有修复提交，本次未再改。
> - **本次修复**：最新`main`里没有对应修复，代码由本次提交`17d438f`新增。
> - **已发布**：修复已随2026-12-03构建发布到8090；旧客户端需刷新页面才会拿到新构建。

## 一、运营概况与客观证据

### 1.1部署与运营时间线

|日期|事件|证据|
|---|---|---|
|2026-11-27|测试服开始接收反馈，首批缠抱怪工单入库|工单`70d7d0b3`、`e12f7691`|
|2026-11-29|公网`8090`上线，账号注册、云存档、排行榜、反馈入口开放|`C:/bjtu/game_backup_before_deploy_20261129_164010`、`waitress-deploy.log`|
|2026-11-30|HUD与战斗UI重做，图鉴提示改版|提交`4b89a8e`|
|2026-12-02|移动端适配、1600×900画布、管理员看板，移动端天赋面板/节拍条修复，本次账号档与封门修复|提交`ef7ef7d`、`bb9e9bf`、`14742f2`、`8b8708c`、`b7cfe33`、`17d438f`|
|2026-12-03|清理4个从未登录的僵尸账号，上线游客按钮点击统计，发布8090|备份`db_backup_before_zombie_cleanup_20261203_000254.sqlite3`；提交`4a60c9a`|

服务器目录`C:/bjtu/`保留了从2026-11-28到2026-12-03的10余份游戏整包备份和5份数据库备份，说明期间发生过多次真实发布与回滚，不是一次性演示部署。

### 1.2用户与行为数据

数据来自生产库`C:/bjtu/server/db.sqlite3`，快照于2026-12-03（已清理4个从未登录的账号）。

|指标|数值|说明|
|---|---|---|
|注册账号|19|`auth_user`；清理前23个，删除4个从未登录的测试账号|
|有登录记录账号|19|`last_login`非空；清理后19个账号全部登录过|
|设备匿名档|31|`accounts_player`；同一账号允许多个设备匿名档|
|云存档|18|`cloudsave_cloudsave`；18个不同账号|
|排行榜成绩|145|BOSSRUSH136条、剧情9条|
|参与排行榜的玩家|10|按`player_id`去重；其中8个已绑定账号、2个未绑定|
|历史游客设备|2|未绑定账号的Player，各自提交过排行榜成绩|
|可识别玩家合计|21|19个账号+2个历史游客设备|
|反馈工单|8|5条真实玩家提交、3条修复补录|
|运营覆盖日期|2026-11-27—2026-12-03|工单与成绩均有跨日记录|

排行榜145条中：通关6条、失败20条、中途退出119条；BOSSRUSH是主要游玩模式。这个分布说明数据来自真实试玩，不是脚本刷出来的空记录。

### 1.3反馈工单数据

|分类|数量|严重度|状态|
|---|---|---|---|
|崩溃`crash`|2|高/中|1已关闭、1待处理|
|规则`rule`|3|高/中|2已关闭、1待处理|
|存档`save`|1|严重|已修复，已发布|
|其他`other`|2|中|2待处理|

8条工单中3条为`manual-fix-record`补录（BOSSRUSH二次进入、缠抱怪A/B各1条），其余5条来自玩家在游戏内反馈入口的真实提交。工单原文见附录A。工单时间按数据库UTC记录，与北京时间相差8小时。

### 1.4日志证据

`C:/bjtu/server/logs/waitress-deploy.log`（主）与`waitress-err.log`、`mobile-err.log`共记录到：

|日志特征|次数|判读|
|---|---|---|
|`Conflict: /api/auth/claim/`|26+|同一设备切换账号后旧`anon_id`仍被复用，是BUG-03的直接证据|
|`Not Found: /assets/ui/generated/ui-upgrade-flat.png`|24+|清单里声明了真实资源但文件从未交付，是BUG-09的直接证据|
|`Forbidden: /api/auth/admin-session/`|93+|普通账号登录后探测管理员会话，403是预期行为，不是BUG|
|`Not Found/Unauthorized: /api/profile/save/`|11+/若干|旧构建或过期token的请求；当前服务端路由存在，不是当前版本BUG|
|`Requested Range Not Satisfiable`|多条|浏览器对小静态文件的Range请求回退，不影响游戏|
|`guest_login_click`|0|2026-12-03统计上线后的新计数；历史点击无法回填|

结论：运营期确实收到了玩家反馈、产生了真实账号与成绩数据，并且日志能定位到具体缺陷，满足“客观证据证明实际运营”的要求。

## 二、BUG汇总表

截至拉取到的最新`main`（`dd68d04`），BUG-03、BUG-04、BUG-07、BUG-09当时仍未修复；**2026-12-03已随新构建发布到8090**。BUG-01、BUG-02、BUG-05、BUG-06已有历史修复；BUG-08已重构但未复验。

|编号|来源|现象|严重度|状态|修复提交|测试用例|
|---|---|---|---|---|---|---|
|BUG-01|工单`bf37aa2b`|BOSSRUSH模式第二次进入卡死|高|已修复（历史）|`1ea989f`、`1c0e761`|TC-01|
|BUG-02|工单`70d7d0b3`、`e12f7691`|缠抱怪A死亡时B投技，A卡死亡动画，关卡无法清空|高|已修复（历史）|`9bef736`|TC-02|
|BUG-03|工单`59fc8b00`|同设备切换账号，金币等数据互通|严重|已修复，已发布|`17d438f`|TC-03|
|BUG-04|工单`a661303d`|怪没打完就从房间卡出来，靠墙有几率|中|已修复，已发布|`17d438f`|TC-04|
|BUG-05|git修复记录`8b8708c`|移动端剧情开局无天赋选择和按钮、结算HUD残留、天赋面板软锁|高|已修复（历史）|`8b8708c`|TC-05|
|BUG-06|工单`95a8670f`|移动端演奏家大鹅技能没有节拍条|中|已修复（历史）|`b7cfe33`、`7bd3814`|TC-06|
|BUG-07|工单`fafc66fb`|Tab查看敌人信息后，右上角返回继续战斗标识不明显|中|已修复，已发布|`17d438f`|TC-07|
|BUG-08|工单`fb8468a3`|左上角框框挡视野，看不见敌人|中|已重构，待复验|`4b89a8e`、`bb9e9bf`|TC-08|
|BUG-09|线上日志|`ui-upgrade-flat.png`每次启动404|低|已修复，已发布|`17d438f`|TC-09|

## 三、逐条BUG分析

### BUG-01：BOSSRUSH模式第二次进入卡死

**现象与影响**

第一次进入BOSSRUSH正常；退回主菜单或结算后再次进入，画面停在加载/黑屏，无法进入`playing`。工单严重度高，属于阻断型缺陷。

**证据**

- 工单`bf37aa2b0b72474db3e2270ea014b3fd`，创建于2026-11-29 08:27:56，提交者`argus`，分类`crash`，严重度`high`，状态`closed`。
- 连续两次进入BOSSRUSH的实机复现记录见提交`1c0e761`的提交说明。

**产生原因**

三个原因叠加，前两个都会让`BattleScene.create()`抛错中断：

1. **配置对象被上一局改写。**`parseCombatConfig()`直接返回Phaser`cache.json`里的同一个对象。BOSSRUSH会把`talents.maxOwned`改成16，弈川入场会把`go_stone`推进`weapons`。第二次解析读到的是被改过的缓存，`maxOwned`不再等于`1 + floorChoices`之和，校验抛“天赋规则无效”。
2. **上一局session被误判成局内换层。**`applyArena()`原来用`this.session !== undefined`判断“是不是局内换层”。场景实例复用，第二次进入时`session`仍指向上一局已销毁的对象，于是BOSSRUSH的7600×2400被拿来和新配置的1344×832比较并抛错。
3. **登录门DOM残留。**`MainMenuScene`没有监听Phaser的`SHUTDOWN`，第二次回主菜单会再挂一套登录门/徽章；`CloudSyncService`也没有释放订阅。

**DEBUG过程**

1. 按“第一次正常、第二次卡死”复现，打开控制台，看到`BattleScene.create`抛出的配置校验错误，确认不是资源加载失败。
2. 在`parseCombatConfig`前后打印`talents.maxOwned`与`weapons`，发现第二次读到的缓存值已经被第一局改写。用`structuredClone()`在解析前深拷贝配置，切断缓存引用。
3. 在`applyArena`打印`session`与竞技场尺寸，发现第二次进入时`session`非`undefined`但已销毁。新增`sessionStarted`标记：`init()`置false，`CombatSession`构造完成后置true；`applyArena`改读它。
4. 给`MainMenuScene`补`SHUTDOWN`监听，释放登录门、徽章、云同步订阅；`CloudSyncService`新增`dispose()`。
5. 增加配置隔离回归测试，并本地连续两次进入BOSSRUSH验证进入`playing`。

**修复**

- `1ea989f`（2026-11-29 15:48）：`parseCombatConfig`深拷贝；`MainMenuScene`监听`SHUTDOWN`；新增`combat.test.ts`回归测试。
- `1c0e761`（2026-11-29 16:27）：新增`sessionStarted`；`applyArena`改判据；管理员看板相关改动同批提交。

**回归测试**

自动化：`combat.test.ts`的“每次解析都返回独立配置：上一局的改动不会污染缓存”。手工：TC-01连续两次进入BOSSRUSH。

**结论**

已修复并关闭。根因不是BOSSRUSH本身，而是**跨局共享可变配置**与**场景复用时的旧对象引用**；同类问题以后优先用“每局独立副本+显式生命周期标记”防住。

### BUG-02：缠抱怪A死亡时B投技导致关卡卡住

**现象与影响**

缠抱怪A被甩飞/死亡的同时，缠抱怪B对玩家发动投技。A会停在死亡动画，但系统不认为它死亡，房间清不掉，门不开，关卡卡死。工单严重度高。

**证据**

- 工单`70d7d0b3`（`wwh`）与`e12f7691`（`武文浩`），均创建于2026-11-27 16:07:31，分类`rule`，严重度`high`，状态`closed`。两条描述一致，属于同一缺陷的两次补录。

**产生原因**

`EnemySystem`只有一个`flight`槽位记录“正在飞的被甩飞者”。A被甩出后还在飞行，B立刻抓人并再次触发甩飞，B把同一个`flight`槽覆盖掉；A永远停在`flung`状态，不落地、不爆炸、不死亡。另一个连带问题是`startGrab()`在已有抓取时直接`return`，B已经完成前摇的攻击被静默吞掉。

**DEBUG过程**

1. 用白箱测试场`grabber_double_fling`复现：两只缠抱怪，自动连点，A被甩出后B立刻接抓。
2. 在`stepFlight()`打印`flight.entry`，发现槽位从A变成B；A的`state`仍是`flung`，`alive`仍为true。
3. 把单槽改成`Map<number, FlightRun>`，按敌人id各记一份；落地结算遍历拷贝，避免边迭代边删。
4. 给“前摇完成但没抢到抓取”的攻击加`pendingGrabs`队列，当前抓取结束立刻接上；重置/清场时同时清空队列和飞行表。
5. 用`dieOnLanding()`保证落地必死，避免飞行免伤把1血怪永远留在空中。

**修复**

`9bef736`（2026-11-28 00:07）：`EnemySystem`单槽改Map、增加`pendingGrabs`、清场重置、测试场`grabber_double_fling`。

**回归测试**

手工白箱：打开`test.html?arena=grabber_double_fling`，按G重摆，观察HUD里两只缠抱怪最终都消失、爆炸正常、房间可清。旧版会有一只长期停在`flung`，HUD计数不归零。详见TC-02。

**结论**

已修复并关闭。教训：**“同一时刻最多一个”是规则，不是数据结构**；只要规则允许两只同时处于飞行状态，就不能用一个槽位表达。

### BUG-03：同一设备切换账号，金币等数据互通

**现象与影响**

同一台设备退出账号A、登录账号B后，B能看到A的金币、解锁和升级进度；反之亦然。工单分类`save`，严重度`critical`，属于账号数据隔离缺陷。

**证据**

- 工单`59fc8b00e2fd4329b119da72988d5ccc`，创建于2026-11-29 10:39:19，提交者用户名已脱敏为`166****2245`，分类`save`，严重度`critical`，状态`submitted`。
- 描述：“同一台设备如果切换账号，账号数据会互通，如金币”；复现步骤：“切换账号就可看到”。
- `waitress-deploy.log`出现26次以上`Conflict: /api/auth/claim/`。服务端在`anon_id`已属于其他账号时返回409，说明同一设备的旧匿名身份在换账号后仍被复用。
- 生产库有31个设备匿名档；账号`localdemo11291545`有6个匿名档，说明同一账号/设备反复登录确实产生过多个身份。

**产生原因**

1. **本地档只有一个key。**`ProfileStore`始终读写`bjtu-rogue:profile`，与账号无关。退出登录只清token和账号名，没有换档；B登录后读到的还是A的`ProfileData`。
2. **云同步游标是按账号的，本地档却不是。**`CloudSyncMetaStore`的key带账号名，首次登录B时游标为空；如果B没有云存档，协调器会把本地（A的）进度当成B的进度上传，数据就此写进B的云端档。
3. **匿名身份也是设备级的。**`bjtu-rogue:anon-id`不随账号切换；B的`claim`拿到409后客户端直接忽略，排行榜提交仍可能落到A的`Player`上。

**DEBUG过程**

1. 在浏览器DevTools的Application面板对比A/B登录前后的`localStorage`：`bjtu-rogue:profile`内容不变，账号名和token变了，确认本地档没有隔离。
2. 查云端同步代码：`CloudSyncCoordinator.planCloudSync()`在`meta === null`且云端为空时会`upload(input.local)`；本地档是A的，于是B首次同步把A的档上传。
3. 设计修复：本地档按账号分key，访客档保留旧key；设备第一次登录时把旧访客档迁移给该账号并删除访客key，保证只迁移一次；退出回访客档。
4. 处理匿名身份：退出时清`anon-id`；`claim`遇409时轮换anon_id再绑一次，避免B继续使用A的身份。
5. 增加自动化测试：A/B/访客三份档互不串、首次迁移只发生一次、账号名特殊字符不撞key、CloudSyncService在B登录遇409时确实轮换anon_id。

**修复**

`17d438f`（2026-12-02）：

- `profile/types.ts`新增`profileStorageKeyForAccount()`与`profileBackupKeyForAccount()`；账号名经`encodeURIComponent`编码。
- `ProfileStore.switchAccount(accountKey,{migrateGuest})`：切换key并重新`load()`；首次登录迁移访客档；账号已有档时不覆盖。
- `CloudSyncService`在构建恢复、登录、注册、退出时调用`switchAccount()`；`MainMenuScene`在账号变化时`refresh()`。
- `anonId.ts`新增`clearAnonId()`/`rotateAnonId()`；`CloudSyncService.claimAnonId()`在409时轮换并重试。
- 新增`cloudSyncService.test.ts`，扩充`profile.test.ts`与`anonId.test.ts`。

**回归测试**

自动化：TC-03的`profile.test.ts`、`cloudSyncService.test.ts`、`anonId.test.ts`。手工：两个一次性账号A/B，A赚200金币，退出登录B，确认B为0；再登回A，确认200还在；检查`localStorage`里两份`bjtu-rogue:profile:account:*`互相独立。

**结论**

本次修复，待重新发布客户端后由反馈用户复验。注意：旧版本客户端仍会共用单key，**必须让玩家刷新到新构建**，否则问题依旧。

### BUG-04：怪没打完就从房间卡出来

**现象与影响**

第一关战斗中，玩家贴着墙/门移动时有概率被挤出房间。房间仍在战斗状态，门在身后封死，玩家回不去，房间清不掉，关卡卡住。

**证据**

- 工单没有附录屏或截图；下面按“靠墙才有几率”和几何关系复现，修复采用兜底，不依赖单一触发路径成立。
- 工单`a661303d78dd419bb663a4943643c29f`，创建于2026-11-29 09:17:55，提交者`习金瓶`，分类`other`，严重度`medium`。
- 描述：“在第一关，打着怪就从房间出来了”；复现步骤：“靠墙有几率卡出来”。

**产生原因**

进房判定`roomAt()`的`inset`只取玩家半径（约16px），而门洞挡板以墙中心为轴向房内伸出`wallThickness/2`（`rooms.json`里墙厚40px，即20px）。玩家中心刚过16px就被判“已进房”，身体仍压着挡板；`enterRoom()`随即把房间加入`combatRooms`并封门，Arcade沿穿透最浅的一侧把玩家推回走廊。房间留在战斗集合里，门却在他身后封死，形成软锁。高速位移或被怪击退也会造成同类“人在房外、房在战斗”。

**DEBUG过程**

1. 用几何算例复现：房间上边界y=0，玩家半径16，旧`inset=16`。玩家中心y=16时身体覆盖0—32，挡板覆盖-20—20，重叠20px；封门后物理沿外侧分离。
2. 对比`rooms.json`的`wallThickness=40`与`roomAt()`的`inset`，确认判定余量少了一个“挡板半厚”。
3. 没有直接把`roomAt()`的inset全局加大：那会让贴墙走的人迟迟不算进房，甚至进不了战斗房。改为“进房判定保持半径级，封门后加兜底”。
4. 新增`roomEnterInset(radius,wallThickness)=radius+wallThickness/2+1`，夹取时再加2px余量；`clampPointInsideRoom()`把点夹回房间内；`recontainPlayerInCombatRoom()`在每帧`trackPlayerRoom()`之后执行，只对非首领战斗房、玩家存活时生效。
5. 用单测验证：旧inset会把身体压在挡板上；新边距放回后身体与挡板不重叠；极小房间夹到中心不会翻到墙外。

**修复**

`17d438f`：

- `DungeonStages.ts`新增`roomEnterInset()`与`clampPointInsideRoom()`。
- `BattleScene.ts`新增`recontainPlayerInCombatRoom()`，并在`update()`里紧跟`trackPlayerRoom()`调用；夹回时通知栏提示“门已封死，战斗中不能离开房间”。
- 首领房不在此处理，继续走`bossArenaBounds`。

**回归测试**

自动化：TC-04的`DungeonStages.test.ts`几何用例。手工：固定种子进入第一关战斗房，沿门框/墙角反复挤压20次，确认玩家始终在房内；若被击退到门外，下一帧被夹回挡板内侧，房间可正常清空。

**结论**

本次修复。根因是**判定余量与物理挡板厚度不一致**；同类“门槛/墙角”问题都应把物理厚度算进判定，而不是只看角色半径。

### BUG-05：移动端剧情开局无天赋选择和按钮、结算HUD残留、天赋面板软锁

**现象与影响**

移动端剧情模式开局，天赋选择面板不出现或只有空白；玩家看不到按钮，游戏却处于`reward`暂停，无法继续。结算时触摸按钮仍压在结算画面上。任意一次天赋选择都可能触发同样的软锁。

**证据**

- 提交`8b8708c`（2026-12-02 12:13）的提交说明与改动。
- 相关代码：`fitPanel.ts`、`RewardPanel.ts`、`BattleScene.ts`、`CombatSession.ts`。

**产生原因**

1. **视口过渡帧按0测量。**移动端进入战斗会紧接着触发全屏/横竖屏变化；`fitPanelToViewport()`在`window.innerWidth/innerHeight`还是0或极小时测量，`scale`被算成0，面板被`transform:scale(0)`缩成看不见的一个点。
2. **面板不可用时没有兜底。**`reward`暂停已经生效，但没有任何逻辑检查“面板是否真的可见可点”，于是永久停在暂停态。
3. **结算分支没有收起触摸HUD。**`BattleScene.update()`在`settlement`阶段提前`return`，跳过了`updateTouchUi()`，按钮留在画面上。

**DEBUG过程**

1. 用Chrome DevTools手机视口（390×844）复现，开局瞬间切全屏/转屏；Elements面板看到`.tr-sheet`的transform是`scale(0)`，`getBoundingClientRect()`宽高接近0。
2. 在`fitPanelToViewport()`加视口下限判断与120ms重试；`scale < 0.2`时改为允许滚动并重试，不再写0。
3. 增加240ms/800ms两次延迟测量，覆盖浏览器在fullscreen/orientation后不派发resize的情况。
4. `RewardPanel`增加`isUsable`读数；`BattleScene`每帧检查`reward`暂停是否超过2秒且面板不可用，超时调用`abortReward()`跳过本次天赋并恢复游戏。
5. 结算分支补`updateTouchUi()`，触摸按钮随结算收起。
6. 移动端开局天赋面板延迟180ms打开，避开视口未稳定的窗口。

**修复**

`8b8708c`（2026-12-02 12:13）。

**回归测试**

手工：TC-05在390×844与844×390两种视口下开局、转屏、切全屏，天赋面板必须在2秒内出现；即使不出现，游戏也应自动跳过并恢复，不能永久暂停；结算画面不出现触摸按钮。自动化环境没有DOM，`fitPanel`属于表现层，故本项以移动端手工用例为准。

**结论**

已修复。教训：**“面板已创建”不等于“面板可见可点”**；任何会暂停游戏的面板都必须有超时兜底。

### BUG-06：移动端演奏家大鹅技能没有节拍条

**现象与影响**

PC端演奏家大鹅释放技能时有音游式节拍条；移动端没有，玩家看不到节拍位置、红蓝叠层和剩余时间，技能几乎不可用。

**证据**

- 工单`95a8670f01fb438388190d65410dd8c3`，创建于2026-12-02 06:15:22，提交者`argus`，分类`rule`，严重度`medium`，状态`submitted`。
- 标题：“演奏家大鹅技能没有音游那个条”；描述：“战斗页面”；复现步骤：“点技能就行”。
- 客户端平台为`Mozilla/5.0 (Linux; Android 10; K)`，确认是移动端。

**产生原因**

演奏节拍面板原本只在`SkillHud`里绘制，而`SkillHud`是PC画布HUD；移动端走`TouchControls`的DOM HUD，后者根本没有节拍条，`BattleScene`也没有把`skillStatus.performance`快照喂给触摸HUD。

**DEBUG过程**

1. 手机视口选择演奏家大鹅，释放技能，确认PC有面板、移动端没有。
2. 查`SkillHud`与`TouchControls`的职责边界，确认是“移动端缺少对应控件”，不是数据没算。
3. 在`TouchControls`增加底部居中的演奏面板：光点、右侧命中目标、红/蓝叠层、剩余秒数、魔力/每首消耗；按`beatProgress`移动光点，命中时改变颜色和边框。
4. `BattleScene.updateTouchUi()`读取`session.skillStatus()`，把`performance`与`performanceMana`传给`setPerformanceSnapshot()`；非演奏状态隐藏面板。

**修复**

`b7cfe33`/`7bd3814`（2026-12-02 14:36）。

**回归测试**

手工：TC-06在390×844移动端选择演奏家大鹅，释放技能，确认底部节拍条出现、光点移动、红/蓝叠层与剩余时间更新、命中时颜色变化；暂停/结算隐藏。PC端`SkillHud`行为不变。

**结论**

已修复。教训：**同一套战斗状态如果有两套HUD实现，新增状态必须同时接两条渲染路径**，否则PC正常、移动端静默缺失。

### BUG-07：Tab图鉴返回继续战斗标识不明显

**现象与影响**

战斗中按Tab打开怪物图鉴后，右上角“返回继续战斗”的按钮是纸色次级按钮，颜色和字号都不突出；玩家找不到出口，以为图鉴卡住。

**证据**

- 工单`fafc66fb1a934d20a47fd586195f1b2e`，创建于2026-11-30 07:25:34，提交者`2-Knight`，分类`other`，严重度`medium`。
- 描述：“tab点击查看敌人信息之后，右上角返回继续战斗的标识不明显，建议加颜色以及放大”。

**产生原因**

图鉴复用`ArchiveUI`的通用关闭按钮：`button(1415,58,218,42,closeLabel,onClose)`没有传`primary`，所以始终是纸色底+小字号。虽然文案已经是“继续战斗 ×”，视觉权重仍和普通次级按钮一样。

**DEBUG过程**

1. 战斗中按Tab打开图鉴，对比右上角按钮与其他主按钮，确认是样式问题，不是点击区域问题。
2. 查`ArchiveUI.button()`：`primary=true`时使用钴蓝底和`A.size.heading`字号；图鉴调用没有传。
3. 把`/继续战斗/`文案识别为主按钮；其他弹层的“返回校园”等次级关闭键保持原样，避免全站按钮权重一起变大。

**修复**

`17d438f`：`ArchiveUI`构造时按`closeLabel`是否包含“继续战斗”决定`primary`。

**回归测试**

手工：TC-07在战斗中按Tab，确认右上角“继续战斗 ×”为钴蓝底、字号明显大于次级按钮，点击可返回战斗；其他弹层关闭键样式不变。

**结论**

本次修复。UI类问题用“颜色+字号”两个维度一起提权重，比只改文案更可靠。

### BUG-08：左上角HUD框挡视野

**现象与影响**

战斗画面左上角的武器/技能HUD是一块不透明的大框，挡住敌人和弹幕，玩家看不见贴左上角的威胁。

**证据**

- 工单`fb8468a3f2c84702b24504beb2325da6`，创建于2026-11-29 09:22:22，提交者`牢伟`，分类`crash`，严重度`medium`。
- 描述：“左上角的框框儿挡视野了看不见敌人”。

**产生原因**

2026-11-29的HUD布局把武器组和技能条都贴在左上：武器组宽`192×2+10=394px`、高84px，技能条宽354px，再叠加顶部状态条，形成大面积不透明遮挡；小屏还会按屏宽40%缩放，仍然挡住战斗区域。

**DEBUG过程**

1. 用1280×720与320×568截图对比，确认遮挡来自武器/技能组，不是状态条或通知栏。
2. 2026-11-30提交`4b89a8e`重做战斗UI：当前武器改为“无底板”HUD，只保留图标、名称和X切换环；武器组缩到286×84，技能改为104px圆形键。
3. 2026-12-02提交`bb9e9bf`固定1600×900画布、取消整组HUD缩放，避免小屏把HUD放大回大块；保留`output/ui-hud-1280x720.png`与`output/ui-hud-320x568.png`作为对比截图。
4. 复核时重点看左上角敌人、弹幕和门框是否被遮住；当前HUD仍有图标和文字，但不再有394px宽的底板。

**修复**

`4b89a8e`（2026-11-30 18:03）与`bb9e9bf`（2026-12-02 00:50）。

**回归测试**

手工：TC-08在1280×720与1920×1080下进入战斗房，把敌人引到左上角，确认敌人和弹幕可见；HUD不出现大面积不透明底框。工单尚未由提交者复验，文档标记为“已重构待复验”，不写成已关闭。

**结论**

代码已重构，待实机复验。UI遮挡类问题没有自动化判据，保留截图和人工用例，避免“代码改了就算修好”。

### BUG-09：升级页底图缺失导致启动404

**现象与影响**

每次启动/进入相关页面都会请求`/assets/ui/generated/ui-upgrade-flat.png`并得到404；控制台与服务器日志持续报错，升级页缺少底图。

**证据**

- `waitress-deploy.log`中`Not Found: /assets/ui/generated/ui-upgrade-flat.png`出现24次以上；`waitress-err.log`6次；`mobile-err.log`4次。
- `assetManifest.ts`里该条目为`placeholder:false`，但`client/public/assets/ui/generated/`没有这个文件，代码里也没有任何地方引用`GENERATED_UI_ART.upgradeFlat`。

**产生原因**

资源清单声明为真实资源，实际文件从未交付；加载器按`placeholder:false`发起网络请求，404后回退，但日志和网络请求一直存在。

**DEBUG过程**

1. 在服务器日志里按路径聚合404，确认不是偶发。
2. 在仓库搜索`ui-upgrade-flat`，只命中清单，没有业务代码引用；确认这张图当前不影响玩法，是“清单多了一条”。
3. 把该条目标成`placeholder:true`：加载器跳过文件请求，需要纹理时由`Graphics.generateTexture()`生成白块；将来美术交付后把该字段改回`false`即可。
4. 增加清单测试，防止有人再把未交付资源标成`false`。

**修复**

`17d438f`：`assetManifest.ts`按key把`upgradeFlat`标为占位；`assetManifest.test.ts`新增断言。

**回归测试**

自动化：TC-09运行`assetManifest.test.ts`。发布后检查`waitress-deploy.log`不再出现该路径的404。

**结论**

本次修复。资源清单的`placeholder`字段必须和实际交付状态一致；否则“能跑”会掩盖持续的404。

## 四、测试用例与复现步骤

BUG-01、BUG-02、BUG-05、BUG-06在git历史里已有调试记录或白箱场子；BUG-03、BUG-04、BUG-07、BUG-09没有既有debug记录，以下测试用例为本次补写。

### 4.1自动化与白箱测试

|用例|命令|覆盖|期望|
|---|---|---|---|
|TC-01|`cd client && npm run test:run -- src/domains/combat/combat.test.ts`|BOSSRUSH配置隔离|“每次解析都返回独立配置”通过|
|TC-02|`cd client && npm run dev`，打开`http://localhost:5173/test.html?arena=grabber_double_fling`|缠抱怪双甩飞|两只都落地爆炸并消失，HUD计数归零|
|TC-03|`npm run test:run -- src/domains/meta/profile/profile.test.ts src/domains/meta/cloud/cloudSyncService.test.ts src/domains/meta/net/anonId.test.ts`|账号档隔离、409轮换|A/B/访客金币不串；B登录遇409后anon_id变化|
|TC-04|`npm run test:run -- src/domains/combat/DungeonStages.test.ts`|封门夹取几何|旧inset会压挡板；新边距放回后不重叠；极小房间夹到中心|
|TC-09|`npm run test:run -- src/core/assetManifest.test.ts`|缺失资源占位|`upgradeFlat.placeholder === true`|

全量回归命令：

```bash
cd client
npm run typecheck
npm run lint
npm run test:run
npm run build
```

本次修复后的结果：`typecheck`、`lint`、`build`通过；全量**102个测试文件/1234条测试**通过。

### 4.2手工测试

#### TC-01 BOSSRUSH连续两次进入

前置：最新构建，已登录账号。

1. 主菜单→开始闯关→BOSSRUSH→进入第一层，确认HUD与战斗正常。
2. 退出/结算回主菜单，再次选择BOSSRUSH。
3. 期望：第二次正常进入`playing`，不黑屏、不卡加载；控制台没有“天赋规则无效”；主菜单只有一套登录门/徽章。
4. 记录：控制台截图、两次进入的层数与HUD。

#### TC-02缠抱怪双甩飞

前置：`npm run dev`，打开`test.html?arena=grabber_double_fling`。

1. 场子自动连点，A被甩出后B立刻接抓。
2. 观察HUD里两只缠抱怪的`state`与存活数；等待爆炸与落地。
3. 期望：两只都落地爆炸并消失；没有长期停在`flung`的个体；按G重摆后可重复。
4. 记录：HUD截图、控制台无异常。

#### TC-03同设备切换账号

前置：本地客户端+本地Django，准备两个一次性账号A/B。

1. 登录A，玩一局或用测试入口把金币改到200，等待本地写盘。
2. 退出A，登录B；打开主菜单查看金币/解锁。
3. 期望：B为全新档（金币0，A的解锁不出现）。
4. 退出B，重新登录A；期望A的200金币与解锁恢复。
5. 打开DevTools→Application→LocalStorage，确认存在`bjtu-rogue:profile:account:A`与`bjtu-rogue:profile:account:B`两份key，内容不同；访客key在首次登录后为空。
6. 记录：切换前后截图、LocalStorage键值。

#### TC-04第一关卡门挤压

前置：最新构建，剧情模式，固定种子`?seed=20261129`。

1. 进入第一关战斗房，故意贴着门框/墙角移动，被怪击退时继续往门的方向挤。
2. 重复20次，覆盖左右门框与上下墙角。
3. 期望：玩家始终留在房内；若因击退短暂到门外，下一帧被夹回挡板内侧，通知栏提示“门已封死，战斗中不能离开房间”；房间可正常清空。
4. 记录：视频/截图、清房后的门状态。

#### TC-05移动端天赋面板与结算

前置：Chrome DevTools设备模拟390×844与844×390；或Android实机。

1. 剧情模式开局，在加载/进入战斗瞬间切换全屏或旋转屏幕。
2. 期望：天赋面板在2秒内出现且按钮可点；若仍未出现，游戏自动跳过本次天赋并恢复，不能永久暂停。
3. 打完一局进入结算，检查触摸摇杆/攻击/技能按钮全部收起。
4. 重复3次，覆盖开局天赋、房间天赋、BOSSRUSH天赋。
5. 记录：录屏、面板可点截图、结算画面。

#### TC-06移动端演奏节拍条

前置：移动端视口，选择演奏家大鹅。

1. 进入战斗，释放技能进入演奏。
2. 期望：屏幕底部出现节拍条；光点按节拍移动；右侧目标圈可见；红/蓝叠层、剩余秒数、魔力/每首消耗更新；命中时颜色变化。
3. 暂停、结算、退出演奏后节拍条隐藏。
4. 记录：录屏/截图，与PC端`SkillHud`对照。

#### TC-07图鉴返回键

前置：PC，进入战斗。

1. 按Tab打开怪物图鉴。
2. 观察右上角“继续战斗 ×”按钮。
3. 期望：钴蓝底、标题字号、明显高于次级按钮；点击返回战斗；其他弹层关闭键样式不变。
4. 记录：图鉴截图。

#### TC-08左上HUD遮挡

前置：PC1280×720与1920×1080。

1. 进入战斗房，把敌人引到左上角。
2. 观察敌人、弹幕、门框是否被HUD遮住。
3. 期望：HUD只保留图标/名称/X环与技能圆键，没有394px宽的不透明底板；左上角敌人可见。
4. 记录：两种分辨率截图，与`output/ui-hud-1280x720.png`、`output/ui-hud-320x568.png`对照。

## 五、Git提交与文件清单

|提交|日期|内容|关键文件|
|---|---|---|---|
|`9bef736`|2026-11-28|缠抱怪双甩飞卡关|`client/src/domains/enemies/EnemySystem.ts`、`client/src/test/arenas/D3/grabber_double_fling.ts`|
|`1ea989f`|2026-11-29|BOSSRUSH配置隔离、SHUTDOWN清理|`client/src/domains/combat/config.ts`、`client/src/domains/combat/combat.test.ts`、`client/src/domains/meta/scenes/MainMenuScene.ts`|
|`1c0e761`|2026-11-29|BOSSRUSH`sessionStarted`、管理员看板|`client/src/domains/combat/BattleScene.ts`|
|`4b89a8e`|2026-11-30|战斗UI重做、图鉴提示|`client/src/domains/combat/LoadoutHud.ts`、`SkillHud.ts`、`bottomHudLayout.ts`、`client/src/domains/meta/codex/EncounterCodexOverlay.ts`|
|`bb9e9bf`|2026-12-02|固定1600×900、HUD定尺|`client/src/domains/combat/StatusHud.ts`、`bottomHudLayout.ts`、`client/src/main.ts`|
|`8b8708c`|2026-12-02|移动端天赋面板/结算HUD/软锁|`client/src/domains/combat/fitPanel.ts`、`RewardPanel.ts`、`BattleScene.ts`、`CombatSession.ts`|
|`b7cfe33`|2026-12-02|移动端演奏节拍条|`client/src/domains/combat/TouchControls.ts`、`BattleScene.ts`|
|`17d438f`|2026-12-02|账号档隔离、封门兜底、图鉴返回键、缺失资源|`ProfileStore.ts`、`profile/types.ts`、`cloudSyncService.ts`、`anonId.ts`、`DungeonStages.ts`、`BattleScene.ts`、`ArchiveUI.ts`、`assetManifest.ts`|
|`4a60c9a`|2026-12-03|游客登录点击统计、游客反馈命名、历史游客设备口径|`client/src/domains/meta/cloud/guestLoginTelemetry.ts`、`server/apps/telemetry/services.py`、`server/apps/feedback/models.py`、`server/apps/feedback/views.py`、`server/apps/feedback/templates/feedback/dashboard.html`|

本次提交新增/扩充的测试：

|文件|覆盖|
|---|---|
|`client/src/domains/combat/combat.test.ts`|配置对象跨局隔离|
|`client/src/test/arenas/D3/grabber_double_fling.ts`|缠抱怪双甩飞白箱|
|`client/src/domains/meta/profile/profile.test.ts`|账号A/B/访客档隔离、首次迁移、特殊字符key|
|`client/src/domains/meta/cloud/cloudSyncService.test.ts`|登录切换账号、409轮换anon_id|
|`client/src/domains/meta/net/anonId.test.ts`|清空/轮换匿名身份|
|`client/src/domains/combat/DungeonStages.test.ts`|进房余量、封门夹取、极小房间|
|`client/src/core/assetManifest.test.ts`|未交付资源占位|
|`client/src/domains/meta/cloud/guestLoginTelemetry.test.ts`|游客点击事件名/载荷/上报|

## 六、遗留问题与后续动作

|事项|现状|后续|
|---|---|---|
|BUG-03/04/07/09|代码已修复，2026-12-03已随新构建发布到8090|通知反馈用户强制刷新复验；旧客户端仍可能复现|
|BUG-08|HUD已重构，工单仍为`submitted`|提交者/测试同学按TC-08复验后关闭工单|
|`claim`409语义|客户端已轮换anon_id，但旧anon仍留在服务端|不删除旧数据；同一设备多账号会产生多个`Player`，排行榜显示同名是预期|
|`/api/profile/save/`404/401|当前服务端路由存在；404来自旧构建，401来自过期token|发布后观察日志；若仍出现，按构建版本排查|
|`admin-session`403|普通账号登录会探测管理员会话，403是预期|可在客户端缓存staff标记减少请求，非必须|
|旧客户端|仍使用单`bjtu-rogue:profile`key|必须让玩家刷新到新构建；旧缓存不删除，首次登录会迁移|
|游客点击统计|2026-12-03上线，当前0次/0台|历史点击无法回填；后续看板自动累计|

## 七、结论

1. 运营期共收集并分析9个BUG：2个此前已关闭，2个已由移动端修复提交解决，4个在本次`17d438f`修复，1个HUD遮挡已重构待复验。
2. 每个BUG都有明确证据：工单、服务器日志、git提交、自动化测试或白箱测试场；没有“凭感觉修”的条目。
3. 复现测试分两层：纯逻辑用Vitest（node环境），表现层/移动端用手工用例；这与项目“单测只测纯逻辑”的约定一致。
4. 关键教训：**账号数据必须按账号隔离**；**判定余量必须包含物理厚度**；**跨局共享可变对象必须深拷贝**；**单槽状态要确认规则是否允许并发**；**暂停面板必须有可见性兜底**。
5. 人数口径：清理4个从未登录的僵尸账号后19个账号；另有2个未绑定账号的历史游客设备，合计21个可识别玩家。新游客按钮点击从2026-12-03开始累计，历史点击无法回填。

## 八、用户人数口径与游客统计（2026-12-03）

### 8.1清理僵尸账号

生产库原有23个账号，其中4个`last_login`为空、且`accounts_player`为0：`testuser123`、`flowcheck01`、`u_1795869095`、`simple1795869730`。删除前已把整库备份到`C:/bjtu/db_backup_before_zombie_cleanup_20261203_000254.sqlite3`，确认4个账号没有云存档、成绩或工单后删除。删除后账号数23→19，19个账号全部有登录记录。

### 8.2游客按钮点击统计

- 客户端`本地游玩（不登录）`按钮点击时上报`guest_login_click`遥测事件；`fire-and-forget`，网络失败不影响进入游戏。
- 服务端复用`TelemetryEvent`，不新增表；看板显示`guest_login_clicks`（点击次数）与`guest_login_devices`（按`anon_id`去重）。
- 统计从2026-12-03部署后开始。上线前的点击没有网络请求，**无法回填**；当前新统计为0次/0台。
- 2026-12-03部署后用测试事件验证`POST /api/telemetry/events/`返回202，验证后已清理测试事件与测试匿名档。

### 8.3历史游客与人数口径

- 生产库另有2个未绑定账号的`Player`（`user_id`为空），分别提交过1条和3条排行榜成绩；这是游客游玩时留下的可识别设备。
- 人数口径：**19个账号+2个历史游客设备=21个可识别玩家**；后续游客按钮点击还会继续累加。
- 注意：19个账号包含管理员/测试账号；2个游客设备是游客提交排行榜时留下的记录，不等于“游客按钮点击次数”。两个口径分开列，不混成一个数。

### 8.4游客反馈命名

- `FeedbackTicket`新增`guest_submitted`字段；未登录提交时置`True`，登录用户提交置`False`。
- 管理看板提交者列：`guest_submitted=True`显示“游客”，否则显示用户名；游客后来登录绑定账号也不会改写历史工单的“游客”标记。
- 迁移`feedback.0002_feedbackticket_guest_submitted`已在生产执行；历史8条工单均为登录用户提交，显示不变。

## 九、2026-12-03部署记录

|项|内容|
|---|---|
|部署时间|2026-12-03 00:03—00:07（服务器本地）|
|数据库备份|`C:/bjtu/db_backup_before_zombie_cleanup_20261203_000254.sqlite3`|
|服务端代码备份|`C:/bjtu/server_backup_before_guest_stats_20261203_000303`|
|游戏文件备份|`C:/bjtu/game_backup_before_guest_stats_20261203_000343`|
|数据库迁移|`feedback.0002_feedbackticket_guest_submitted`执行成功|
|客户端构建|`main-CaYfGVhV.js`、`MainMenuScene-BQkYp64o.js`、`test-1JbanStJ.js`|
|服务状态|8090重启后HTTP200；新`index.html`引用上述hash|
|接口验证|遥测接口返回202；游客工单`guest_submitted=1`；测试数据已清理|
|清理后数据|19个账号、31个设备匿名档、8条工单、145条成绩、0次新游客点击、2个历史游客设备|
|服务端测试|`apps.feedback`+`apps.telemetry`共13条通过|
|客户端测试|103个文件/1236条通过；`typecheck`、`lint`、`build`通过|
|Git|`4a60c9a`游客统计与游客反馈命名；`17d438f`账号档/封门/图鉴等修复|
|未做|未push远端；旧客户端需强制刷新到新构建|

## 附录A工单原文（已解码，手机号脱敏）

> 生产库中的中文曾按GBK被错误解码；以下内容已按“GBK字节→UTF-8”还原。

|工单ID|时间|提交者|分类/严重度|状态|标题|描述|复现步骤|
|---|---|---|---|---|---|---|---|
|`95a8670f01fb438388190d65410dd8c3`|2026-12-02 06:15:22|argus|rule/medium|submitted|演奏家大鹅技能没有音游那个条|战斗页面|点技能就行|
|`fafc66fb1a934d20a47fd586195f1b2e`|2026-11-30 07:25:34|2-Knight|other/medium|submitted|tab点击查看敌人信息之后，右上角返回继续战斗的标识不明显，建议加颜色以及放大|同上|—|
|`59fc8b00e2fd4329b119da72988d5ccc`|2026-11-29 10:39:19|166****2245|save/critical|submitted|账号数据异常|同一台设备如果切换账号，账号数据会互通，如金币|切换账号就可看到|
|`fb8468a3f2c84702b24504beb2325da6`|2026-11-29 09:22:22|牢伟|crash/medium|submitted|卡视野|左上角的框框儿挡视野了看不见敌人|—|
|`a661303d78dd419bb663a4943643c29f`|2026-11-29 09:17:55|习金瓶|other/medium|submitted|怪还没打完就从房间卡出来了|在第一关，打着怪就从房间出来了|靠墙有几率卡出来|
|`bf37aa2b0b72474db3e2270ea014b3fd`|2026-11-29 08:27:56|argus|crash/high|closed|BOSSRUSH模式二次进入卡死|BOSSRUSH模式二次进入会卡死|—|
|`70d7d0b33d9a43858fc07ba88cd3e1bb`|2026-11-27 16:07:31|wwh|rule/high|closed|缠抱怪A死亡时B立刻投技导致关卡卡住|若缠抱怪A死亡时，缠抱怪B立刻对玩家进行投技，结果缠抱怪A会无法被销毁，卡在死亡动画，但不算做死亡，导致关卡卡住|—|
|`e12f7691b0d9400e8ec1f39f70bf2bc8`|2026-11-27 16:07:31|武文浩|rule/high|closed|缠抱怪A死亡时B立刻投技导致关卡卡住|同上|—|

## 附录B开发/联调期已修复的关联BUG

以下BUG发生在公网上线前，不计入运营期统计，但它们是同一批git修BUG记录的一部分，列出来便于追溯同类问题：

|提交|日期|问题|修复要点|测试|
|---|---|---|---|---|
|`175abf5`|2026-11-20|首领施法音频路径重复扩展名，全部静音|音频基名不带扩展名，URL只补一次|`assetManifest.test.ts`|
|`61d3edf`|2026-11-27|持续攻击时释放技能会打断攻击|`CombatSession`输入状态一行修正|现有战斗回归|
|`5ca1ca9`|2026-11-27|随机数问题、地图生成逻辑、电梯文字不统一|`floors.json`、`floorPlan.ts`、电梯文案|`floors.test.ts`|
|`2487c88`|2026-11-27|沾液快速穿过纸团漏伤、接触帧伤翻倍|首次接触当步结算，持续重叠按100ms|D3战斗回归|
|`8c34bd6`|2026-11-27|角色移动卡顿、楼梯间布局、第八层机制|移动时钟与地图布局|浏览器实测|
|`ef51746`|2026-11-29|退出插画预加载与成就配置路径|资源路径修正|启动回归|

## 附录C复现环境

|项|值|
|---|---|
|客户端|Phaser3.90.0、TypeScript5.9.3、Vite5.4.21、Vitest2.1.9|
|Node|20 LTS|
|服务端|Django5+DRF、SQLite（生产）、waitress、Windows Server2022|
|公网|`http://82.157.132.139:8090/`|
|生产库|`C:/bjtu/server/db.sqlite3`|
|日志|`C:/bjtu/server/logs/waitress-deploy.log`、`waitress-err.log`、`mobile-err.log`|
|测试场|`http://localhost:5173/test.html?arena=grabber_double_fling`|
|移动端视口|390×844、844×390；Android10 UA来自工单|
|固定种子|`?seed=20261129`（用于TC-04复现）|

---

文档维护：D1/D4；如后续新增运营期BUG，按“工单→原因→DEBUG→修复提交→测试用例”同一格式追加，并同步更新`持续更新MM.DD.md`。
