# 历年活动清点

客户端里还留着哪些活动、能不能单人玩、给什么、先做哪几个。由 `tools/survey-events.cjs` 扫描归档得出，2026-12-27。

```powershell
npm run events             # 重新扫描，约 15 秒，明细写到 generated/events.tsv（可用表格软件打开）和 events.json
npm run events -- --doc    # 同时更新本文最后的清单表
```

## 结论

- **面板几乎都在**：15017 个面板全部能读，归成 3522 个活动。引用的文件有缺的只有 26 个活动。
- **先做模板，不要一个个做**：S 级精灵那套模板，一份服务端逻辑就能带出 199 只现在拿不到的精灵，对手、规则、次数、产出、兑换价都在客户端表里。
- **真正缺的是对手的数值**：活动对战的体力、特效、技能只在官方服务端。要查实录，查不到的自定。

| 分类 | 活动数 | 现在拿不到的精灵 | 说明 |
|---|---:|---:|---|
| 模板：S 级精灵 | 199 | 199 | 2021 年 7 月起。`SpetBase*` 面板，配置在 `NewSuperdesignXmlInfo_xmlClass1.xml` |
| 模板：S 级活动 | 100 | 101 | 2019 到 2022 年。`SActivity*` 面板，配置在 `SActivityMainAndUpPanelXMLInfo.xml` |
| 模板：包月精灵 | 83 | 82 | 原本要开 VIP。命令 42318，奖励在 `OpenBonusInfo.xml`。要不要免费给，还没定 |
| 可单人复原 | 2321 | 407 | 各写各的命令。易 1141、中 931、难 249 |
| 付费或抽奖 | 584 | | 售卖、礼包、奖池等，按名称和官方标记判断 |
| 没有服务端动作 | 111 | | 公告、跳转页 |
| 系统更新 | 64 | | 商店、图鉴等常驻系统的更新 |
| 要和真人对战 / 要战队 | 31 / 25 | | 单人玩不了 |
| 已经做了 | 4 | | 三主宠 |

各类的精灵有重复，去重后共 1161 只。主线剧情已经做过，没有算在内。官方目录里另有 23 条只能在微端或互通助手里玩。

## 复原之前要知道的

1. **客户端有两道拦截**，都只弹一句“活动已结束”。可单人复原的有 1037 个被拦，备注里标“拦截”。
   - 名单：核心库里的 `ModulesToRemoveXMLInfo`，有两份。
   - 时间：`activityTimeControl.xml`，面板按编号查是否在期。
   - 有的面板还自己比对日期，脚本查不出来。
2. **复用过的活动只剩最后一版。** 例如 `SangGuOfPracticeMainPanel` 在目录里是“桑谷的试炼”，打开已经是“卡莎的试炼”。目录里写的奖励可能是前几版的。
3. **入口多半不用自己做。** 右上角“推荐精灵”面板的“前往获得”能直接打开圣灵谱尼，圣霆·雷伊、阿克希亚也列在里面；另有“最新活动”“往期活动”两个图标。
4. **2022 年后的主题活动多在地图里玩**，备注标“在地图里”，工作量比分数显示的大。
5. **全屏动画没有铺满画面**，圣霆·雷伊的开场在 Ruffle 里只占中间一块，不影响往下走。

## 第一批

按这个顺序做。“已打开”是指在本机客户端里点开看过，没有服务端逻辑，所以没有打过对战。

| # | 任务 | 得到什么 | 已打开 |
|---:|---|---|---|
| 1 | S 级精灵关卡（模板） | 199 只精灵 | **已经做了**，见 README |
| 2 | 放行“活动已结束”的面板 | 解锁 1000 多个活动 | 机制已经做了，每做好一个活动就加进 `data/open-events.json` |
| 3 | 精灵王的试炼 | 18 只精灵王和专属刻印 | **已经做了**，见 README |
| 4 | 圣霆·雷伊 | 1 只，战神联盟 | 主面板、第一关 |
| 5 | 冰之契约·阿克希亚 | 1 只，经典 BOSS | 主面板、四个关卡入口 |
| 6 | 欢喜元旦节 | 4 只：梅诺西斯、亚梅迪丝、吉格尼斯、卡洛恩斯 | **已经做了**，见 README |
| 7 | S 级活动（模板）第一批关卡 | 36 个活动 | 查梅洛：主面板、第一关 |
| 8 | 圣灵谱尼 | 1 只 | 开场动画 |

**没有选的**：芽史莱姆育成记只有一条命令，但要活跃度达 80，目前每日最多 40，等每日任务计数做完再说。

### 1. [标准版] S 级精灵关卡：一套模板带出 199 只

**现状**：面板能打开，配置齐全，服务端没做。表里有 268 只，其中 199 只有自己的面板，其余 69 只（编号 204 到 272）没有。

**要做什么**
- 导出 `NewSuperdesignXmlInfo_xmlClass1.xml` 和 `SpiritFragmentXmlInfo.xml`
- 实现 41282 到 41284：领取、开始和放弃关卡、扫荡；第几条管什么要对着面板确认
- 实现 41413：用精灵因子换精灵、特性、第五技能
- 关卡规则 8 种：不可重复上阵、限回合、禁用精灵、必须 100 级、累计失败次数、连胜解锁扫荡、（第 7 种表里没写）、属性数量限制
- 对手特效：先制、固伤、封属性技能、消强化等，说明文字就在表里

**完成标准**：任选三只，能从简单打到地狱，拿因子换到精灵。

**数值**：婕克拉德地狱难度的 5 个对手与实录 bilibili BV1gu411s7rb（2023-05-26）完全一致。第一只彼尔德 100 级、体力 10000；第四只 10 万体力、受到 5 倍伤害；简介里写全了各场的特效。这个系列的实录很多，搜“精灵名 + 地狱难度”。难度分 1 到 6 档，没有实录的按同档套用，标自定。

### 2. [标准版] 放行“活动已结束”的面板

**要做什么**
- 发送核心库时，把做好的活动从 `ModulesToRemoveXMLInfo` 两份名单里去掉
- 发送 `activityTimeControl.xml`（在 `prexml.swf` 里也有一份）时，把做好的活动改成长期有效
- 只放行做好的，没做的继续拦，免得点进去卡住

**完成标准**：暑期签到（时间表 314 号）和天幕龙将签到（在名单里）都能打开。

### 3. [标准版] 精灵王的试炼（已完成）

做法和自定的数值见 README“精灵王的试炼”。兑换价以 `ExchangeCitXMLInfo.xml` 为准（面板读的是它）：精灵 900 晶石、刻印 400 精魄；`PveElvenKingTrialXmlInfo.xml` 里写的是 1000，面板不读，没有采用。

### 4. [标准版] 圣霆·雷伊

**要做什么**
- 四关：自我突破、雷电训练、圣灵考验、终极试炼，之后是能力提升
- 命令 42343，子编号 8 到 13；对战 587（借用精灵）、10090、10099 等；兑换 10351 到 10354
- 花钻石的一键通关不做，提示已下架

**完成标准**：四关打完得到圣霆·雷伊，能力提升能换专属刻印、第五技能和特性。

**数值**：规则印在各关面板上。实录 bilibili BV1fHASzwEUb，是新版客户端录的，关卡相同，对手强度可能调过。圣灵考验每次掉 1 到 3 个，三种各 10 个；能力提升每天 5 次。

### 5. [标准版] 冰之契约·阿克希亚

**要做什么**：四关混沌之袭、冰雪之殇、陨星之锋、天心之契；命令 42375，子编号 15 到 19；兑换 11769、11770；配置 `2018/0803/AkexiyaEvo.json`。

**完成标准**：四关打完得到精灵，能力提升可用。数值还没有查实录。

### 6. [标准版] 欢喜元旦节（已完成）

用的是 `NewYearsDayThemeMainS1Panel` 这一版（五个小活动），见 README“欢喜元旦节”。2018 年旧主面板里的新年寄语、神秘商人、欢乐文具店在后来的版本里已经去掉，没有做。

### 7. [标准版] S 级活动模板：第一批关卡

**现状**：100 个活动共用 60 种关卡（`MouldId`），做最常用的 20 种能让 36 个活动完整可玩，30 种能到 69 个。

**要做什么**：导出配置表，实现领取命令 45759、关卡进度、能力提升，再做最常用的 20 种关卡。其中 51 个活动被名单拦住，依赖第 2 条。

**完成标准**：查梅洛（S54）从第一关打到拿到精灵。

### 8. [标准版] 圣灵谱尼

**要做什么**：命令 46342、46343、46312，对战 10556 到 10566；配置 `2017/0804/HolyPunny.json`。这一批里最难的一个，放在最后。

**完成标准**：全部封印打完得到圣灵谱尼。数值还没有查实录。

## 分数怎么算

- **价值**：给一只现在拿不到的精灵 4 分，每多一只加 1（最多加 3）；有超进化材料 2 分；奖励里有刻印、特性、技能石、因子等 1 分；官方列为经典 2 分；出现过 3 次以上 1 分；不是付费活动 1 分。
- **难度**：没实现的命令每条 1，关卡和兑换每个 0.3，参数读不出来加 1 到 2，缺文件每个 3，在地图里加 5，再按面板数加一点。5 以内算易，12 以内算中。
- “现在拿不到”是按野生、BOSS 精元、进化、超进化、初始精灵和收集计划推的，没有算剧情和任务送的，可能多算几只。
- 都是从字节码和配置表推出来的，动手之前先在客户端里点一遍。

## 清单

只列可单人复原、能确定给一只现在拿不到的精灵的，按价值从高到低，同分的难度低的在前。其余的和三套模板的明细在 `generated/events.tsv`。

<!-- 清单开始 -->
共 365 个。

| # | 活动 | 年份 | 现在拿不到的精灵 | 价值 | 难度 | 备注 | 入口面板 |
|---:|---|---|---|---:|---|---|---|
| 1 | 元旦新年寄语 | 2018 | 亚梅迪丝、吉格尼斯、卡洛恩斯、梅诺西斯 | 10 | 易 4 | 拦截：名单；复用过 | `NewYearsBlessingMainPanel` |
| 2 | 艾欧丽娅 | 2017 | 艾欧丽娅 | 10 | 难 14.1 | 复用过 | `AYaCompMainPanel` |
| 3 | 元宵节主题精灵输出 | 2019 | 跳跳狮、甜蜜宵宵、团·圆、阿谜 等 5 只 | 10 | 难 18 | 拦截：名单；复用过 | `LanternFestivalThemeSpiritMainPanel` |
| 4 | 欢喜元旦节 | 2018 | 梅诺西斯、亚梅迪丝、吉格尼斯、卡洛恩斯 | 9 | 易 2.1 | 拦截：名单；复用过 | `NewYearsDayThemeMainS1Panel` |
| 5 | 精灵王试炼 | 2020 | 茉蕊儿、沧岚、艾恩斯、斯嘉丽 等 18 只 | 9 | 易 2.9 |  | `PveElvenKingTrialMainPanel` |
| 6 | 天幕龙将签到送 | 2019 | 冠绝冰龙、冠绝岩龙、冠绝神龙 | 9 | 易 3.1 | 拦截：名单；复用过 | `TianmulongWillSigninMainPanel` |
| 7 | 元旦节精灵庆典 | 2018 | 卡洛恩斯、亚梅迪丝、吉格尼斯、梅诺西斯 | 9 | 易 3.6 | 拦截：名单；复用过 | `NewYearsDaySpiritPageantMainPanel` |
| 8 | 圣灵谱尼 | 2017 | 圣灵谱尼 | 9 | 难 31.9 |  | `HolyPunnyMainPanel` |
| 9 | 寒假签到精灵 | 2020 | 欣欣、瑞德、娅 | 8 | 易 2.8 | 拦截：名单、时间 283；复用过 | `WinterVacationSignIn2019Panel` |
| 10 | 春节汇总 | 2020 | 咔莫莫、糯米米 | 8 | 易 3.4 | 拦截：名单；复用过 | `SpringFes2020CollectionMainPanel` |
| 11 | 儿童节主题精灵输出 | 2018 | 蒙琪、箩比、拉米 | 8 | 易 3.9 | 复用过 | `GetMengqiMainPanel` |
| 12 | 桑谷的试炼 | 2021 | 土土、田田 | 8 | 易 4.4 | 复用过 | `SangGuOfPracticeMainPanel` |
| 13 | 宇宙裂缝中的黑影 | 2020 | 邪影梦魇 | 8 | 易 4.7 | 拦截：名单；复用过 | `BlackShadowInTheCracksMainPanel` |
| 14 | 仲夏节主题精灵输出 | 2020 | 沙拉曼德、串串子、酱丸号 | 8 | 中 5.4 | 拦截：名单；复用过 | `MidsummerFestivalThemeSpriteMainPanel` |
| 15 | 时空幻境双王进化 | 2017 | 幻境界皇、时空界皇 | 8 | 中 5.6 |  | `JiewangGetPanel` |
| 16 | 开学精灵输出 | 2019 | 佰世桐、学神 | 8 | 中 8.1 | 复用过 | `SchoolThemeWizardOutput2019MainPanel` |
| 17 | 清明节主题精灵输出 | 2019 | 花清酒、芳馥·清酒、弗莱特 | 8 | 中 10.7 | 缺 1 个文件；复用过 | `QingMingThemeSpiritMainPanel` |
| 18 | 【复用】开学福利活动 | 2020 | 小规、小卷 | 8 | 难 12.7 | 拦截：名单；复用过 | `OpenSchool2020MainPanel` |
| 19 | 春游主题精灵 | 2019 | 瓜瓜、喔喔 | 8 | 难 14.4 | 复用过 | `SpringTourThemeMainPanel` |
| 20 | 风殇影翼飞镰 | 2018 | 风殇影翼·飞镰、恐魇·逆势麒麟 | 8 | 难 20.8 |  | `FeiLiangCompleteMainPanel` |
| 21 | 精灵捕猎场开启 | 2018 | 无间巨兽 | 7 | 易 2.1 | 拦截：名单；复用过 | `TrackRareSpiritsGuideMainPanel` |
| 22 | SPT优化 | 2020 | 克莱芬斯 | 7 | 易 2.3 |  | `SptRewardOrderPanel` |
| 23 | 【主题活动】周边勘探 | 2020 | 妮克 | 7 | 易 2.4 | 拦截：名单；复用过 | `ComeToTheNewUniverseMainPanel` |
| 24 | S2余罪魔女 | 2019 | 余罪魔女 | 7 | 易 2.8 | 拦截：名单 | `YuZuiSorceressMainPanel` |
| 25 | 鲁斯王完全体 | 2015 | 利刃之主·鲁斯王 | 7 | 易 4 |  | `LuciusCompleteBodyMainPanel` |
| 26 | [复用]圣诞节主题活动 | 2018 | 朵特 | 7 | 易 4.2 | 拦截：名单；复用过 | `ChristmasThemeMainPanel` |
| 27 | 情侣精灵输出 | 2020 | 毛毛理、毛毛比 | 7 | 易 5 | 拦截：名单；复用过 | `CPSpirit` |
| 28 | 幽冥帝尊修罗 | 2018 | 幽冥帝尊·修罗 | 7 | 中 6 |  | `MingDiShuraCompletelyBodyMainPanel` |
| 29 | 噬梦之灵超进化 | 2019 | 噬梦魔灵 | 7 | 中 6.5 |  | `EatDreamSpriteEvoMainPanel` |
| 30 | 堕落泰坦 | 2017 | 堕落泰坦 | 7 | 中 6.7 | 有排名 | `DoluotaitanMainPanel` |
| 31 | 森隐迷踪主题活动 | 2023 | 玛奇、梅伊 | 7 | 中 6.8 | 拦截：名单；复用过；在地图里 | `SenYinMiZhongGoToMapPanel` |
| 32 | 鲜血女王蔻缇雅 | 2019 | 鲜血女王·蔻缇雅 | 7 | 中 7.3 | 拦截：名单 | `QueenofbloodMainPanel` |
| 33 | 千夜死神混沌化 | 2018 | 混沌·千夜死神 | 7 | 中 7.4 |  | `HundunQyssMainPanel` |
| 34 | 哈肯萨混沌化 | 2018 | 混沌·哈肯萨 | 7 | 中 7.5 | 拦截：名单 | `HakensaEvoMainPanel` |
| 35 | 异天霸君 | 2017 | 异天霸君 | 7 | 中 7.8 |  | `YinengwangCompleteBodySignInMianPanel` |
| 36 | 凡尔斯混沌化 | 2018 | 混沌飞王凡尔斯 | 7 | 中 8.4 |  | `HundunFanersiMainPanel` |
| 37 | 闪光猛虎王 | 2022 | 闪光猛虎王、厄塔沃姆 | 7 | 中 8.4 | 拦截：名单；复用过 | `DarkSparkDiceMainPanel` |
| 38 | 伽玛星魂 | 2019 | 伽玛星魂 | 7 | 中 8.5 | 拦截：名单 | `GammaStarSpiritMainPanel` |
| 39 | 天道魂帝超进化 | 2019 | 魂帝·天循道 | 7 | 中 8.7 |  | `HeavenlySoulSuperEvolutionMainPanel` |
| 40 | 玛洛恩完全体 | 2018 | 玛洛迪斯 | 7 | 中 9 |  | `MaluoenCompleteMainPanel` |
| 41 | B-混沌暗王霍德尔 | 2019 | 混沌暗王霍德尔 | 7 | 中 9.1 |  | `ChaosShadowSpiritKingMainPanel` |
| 42 | 冰之契约·阿克希亚 | 2018 | 冰之契约·阿克希亚 | 7 | 中 9.3 |  | `AkexiyaEvoMainPanel` |
| 43 | 遨天之煞 | 2018 | 遨天之煞 | 7 | 中 9.3 |  | `AotianzhishaMainPanel` |
| 44 | 圣瞳缪斯 | 2017 | 圣瞳缪斯 | 7 | 中 9.4 |  | `ShengtongmiusiMainPanel` |
| 45 | 灵天圣君萨尔蒙 | 2018 | 灵天圣君·萨尔蒙 | 7 | 中 9.5 | 拦截：名单 | `LTSJSaermengMainPanel` |
| 46 | 诅咒之神狄修 | 2018 | 诅咒之神·狄修 | 7 | 中 9.5 | 拦截：名单 | `DixiuEvoMainPanel` |
| 47 | 不灭焱神艾恩斯 | 2017 | 不灭·艾恩斯 | 7 | 中 9.7 |  | `AiensiMainPanel` |
| 48 | 混沌布莱克 | 2017 | 混沌布莱克 | 7 | 中 9.7 |  | `ChaosBlackEvolvedMianPanel` |
| 49 | 遨天之煞超进化 | 2019 | 遨天魔煞 | 7 | 中 9.7 |  | `AoTianZhiShaEvoMainPanel` |
| 50 | 扫荡之锋 | 2018 | 扫荡之锋 | 7 | 中 9.8 |  | `SweepRoadFrontMainPanel` |
| 51 | [复用]冰雪节主题精灵A输出 | 2017 | 帕拉莫、鱿里子 | 7 | 中 9.9 | 拦截：名单；复用过 | `IceSnowFestivalPetAMainPanel` |
| 52 | 非凡欧德内里 | 2019 | 非凡·欧德内里 | 7 | 中 10.3 |  | `OudelineiMainPanel` |
| 53 | 圣地卡修斯 | 2018 | 圣地卡修斯 | 7 | 中 10.4 |  | `HolyLandCajasMainPanel` |
| 54 | 陨星议会-噬梦之灵 | 2018 | 噬梦之灵 | 7 | 中 10.5 |  | `BiteDreamMagicMainPanel` |
| 55 | 圣战瑞尔斯 | 2017 | 圣战瑞尔斯 | 7 | 中 11 |  | `ShengzhanRuiersiMainPanel` |
| 56 | 自然王圣灵化 | 2018 | 圣光莫妮卡 | 7 | 中 11 |  | `NaturalKingHolySpriteMainPanel` |
| 57 | （非模板）万魔天尊完全体 | 2020 | 无上·万魔天尊 | 7 | 中 11.1 |  | `TheCompleteEvoOfWanMoTianZunMainPanel` |
| 58 | 战之狂热英卡洛斯 | 2018 | 战之狂热·英卡洛斯 | 7 | 中 11.2 |  | `CrazeYinCarlosMainPanel` |
| 59 | 月照星魂 | 2019 | 月照星魂 | 7 | 中 11.6 |  | `YueZhaoXinghunMainPanel` |
| 60 | 哈莫雷特龙神形态 | 2019 | 龙神哈莫 | 7 | 中 11.8 |  | `HamoretDragonFormMainPanel` |
| 61 | 沧岚强化 | 2018 | 怒涛·沧岚 | 7 | 中 11.9 |  | `ChangLanCompleteMainPanel` |
| 62 | 圣战盖亚 | 2017 | 圣战盖亚 | 7 | 难 12.3 |  | `ShengzhanGaiyaMainPanel` |
| 63 | 英卡洛斯光之惩戒形态 | 2018 | 光之惩戒·英卡洛斯 | 7 | 难 12.5 |  | `PunishFormYinCarlosMainPanel` |
| 64 | 终末之灭天邪龙王 | 2018 | 终末之灭·天邪龙王 | 7 | 难 12.8 |  | `GodEvilDragonKingMainPanel` |
| 65 | 圣霆雷伊 | 2017 | 圣霆雷伊 | 7 | 难 13.2 |  | `ShengtingleiyiMainPanel` |
| 66 | 邪灵主宰摩哥斯 | 2018 | 邪灵主宰·摩哥斯 | 7 | 难 13.5 |  | `EvilKingMorganMainPanel` |
| 67 | 不羁弗里德 | 2018 | 不羁·弗里德 | 7 | 难 14.1 |  | `CiYuanWangStrengthensMainPanel` |
| 68 | 圣世之光奥尔德 | 2017 | 圣世之光·奥尔德 | 7 | 难 14.3 |  | `ShengGuangAoErDeCompMainPanel` |
| 69 | 兰蒂斯强化 | 2018 | 妖族元皇·兰蒂斯 | 7 | 难 14.3 |  | `LandisStrongMainPanel` |
| 70 | 哀伤公爵阿洛希尔 | 2019 | 哀伤公爵·阿洛希尔 | 7 | 难 14.6 | 拦截：名单 | `SadDukeAloHillMainPanel` |
| 71 | 葬生之莲 | 2018 | 葬生之莲 | 7 | 难 14.7 |  | `BurialLotusMainPanel` |
| 72 | 地葬界王超进化 | 2017 | 地葬界皇 | 7 | 难 14.7 |  | `TheBurialOfTheKingChaoEvolutionMainPanel` |
| 73 | 魔灵王斯摩亚蒂 | 2017 | 魔灵王·斯摩亚蒂 | 7 | 难 14.9 |  | `DemonKingCompleteMainPanel` |
| 74 | 万古邪皇威斯克 | 2016 | 万古邪皇·威斯克 | 7 | 难 14.9 | 有排名 | `WeisikeMainpanel` |
| 75 | 阿娅完全体 | 2017 | 艾欧丽娅 | 7 | 难 14.9 | 拦截：时间 21；有排名 | `AYaCompChoosePanel` |
| 76 | 墨影星魂 | 2019 | 墨影星魂 | 7 | 难 15.4 |  | `InkShadowStarSoul190906MainPanel` |
| 77 | 厉魇魔王咤克斯 | 2018 | 厉魇魔王·咤克斯 | 7 | 难 15.5 |  | `ZakesCompleteMainPanel` |
| 78 | 斯蒂亚完全体 | 2018 | 风暴女神·斯蒂亚 | 7 | 难 15.8 |  | `StiaCompleteMainPanel` |
| 79 | 飞王凡尔斯强化 | 2018 | 擎空·凡尔斯 | 7 | 难 17.1 |  | `FlyingKingVansStrongMainPanel` |
| 80 | 元宵节舞狮大会 | 2019 | 甜蜜宵宵 | 7 | 难 17.5 | 复用过 | `LanternLionDanceConferenceMainPanel` |
| 81 | 元宵节猜灯谜 | 2019 | 甜蜜宵宵 | 7 | 难 17.5 | 复用过 | `LanternFestivalRiddlesMainPanel` |
| 82 | 常长老输出 | 2018 | 艾夏拉 | 7 | 难 17.7 |  | `ChangLeaderMainPanel` |
| 83 | 邪冥兽皇 | 2016 | 邪冥·兽皇 | 7 | 难 17.7 | 有排名 | `EvilHadesMainPanel` |
| 84 | 【复用】春游节福利活动 | 2019 | 阿兜、喔喔 | 7 | 难 18.2 | 拦截：名单；缺 1 个文件；复用过 | `SpringTourWelfareMainPanel` |
| 85 | 真命龙王王之哈莫 | 2016 | 王之哈莫 | 7 | 难 20.3 |  | `DragonFatePanel` |
| 86 | S16喵咗完全体 | 2020 | 飒雷孤影·喵佐 | 7 | 难 20.3 | 拦截：名单 | `S16MiaoZuoCompletelyStateMainPanel` |
| 87 | 圣王萨格罗斯 | 2017 | 圣王·萨格罗斯 | 7 | 难 22.9 |  | `WangSaCompleteMainPanel` |
| 88 | 混沌魔君索伦森 | 2017 | 混沌魔君索伦森 | 7 | 难 26 |  | `SorensonCompleteMainPanel` |
| 89 | 卡诺 | 2022 | 卡诺 | 6 | 易 2.1 | 拦截：名单；复用过 | `KaKaTuoSiOfLegendBMainPanel` |
| 90 | 暑期签到送萌宠 | 2021 | 塔洛洛 | 6 | 易 3.1 | 拦截：时间 314；复用过 | `SummerVacationSignIn2021MainPanel` |
| 91 | 圣诞节专属精灵 | 2018 | 圣诞哈姆 | 6 | 易 4.1 | 复用过 | `ChristmasLimitPetMainPanel` |
| 92 | 时钟秘境活动A | 2021 | 沃奇 | 6 | 易 4.1 | 拦截：名单；复用过 | `ClockRecordsOfAdventureS1Panel` |
| 93 | 汀汀 | 2021 | 汀汀 | 6 | 易 4.7 | 拦截：名单；复用过 | `TheEndOfTheBurningMineMainPanel` |
| 94 | 千变万化的对决 | 2023 | 孙悟空 | 6 | 中 5.4 | 拦截：名单；复用过 | `EverChangeDuelPanel` |
| 95 | 闪光皮神 | 2025 | 闪光皮神、皮神 | 6 | 中 5.6 | 复用过 | `PiGodLevelMainPanel` |
| 96 | 环•源 | 2021 | 环·源 | 6 | 中 5.6 | 拦截：名单；复用过 | `NewFormOfRingZeroMainPanel` |
| 97 | 奇镰嬉戏 | 2023 | 罗萨尔 | 6 | 中 6.1 | 拦截：名单；复用过；在地图里 | `QiLianXiXiGoToMapPanel` |
| 98 | 召唤龙族先祖 | 2019 | 摩尔卡洛 | 6 | 中 6.3 | 拦截：名单；有排名 | `CallDragonAncestorMainPanel` |
| 99 | 消失的侦察兵 | 2020 | 斯考特 | 6 | 中 6.3 | 拦截：名单；复用过 | `LostScoutMainPanel` |
| 100 | 阿浣的坚果转移计划 | 2023 | 阿浣 | 6 | 中 6.8 | 拦截：名单；复用过；在地图里 | `ChuXiaOfJianGuoGoToMapMainPanel` |
| 101 | 夏日美食派对主题活动集合面板 | 2023 | 豹豹大师 | 6 | 中 6.8 | 拦截：名单；复用过；在地图里 | `SummerArtPartyGoToMapPanel` |
| 102 | 伽玛夜煞 千裳 | 2019 | 千裳、伽玛·夜煞 | 6 | 中 7 | 复用过 | `GammaNightShattersThousandsOfClothesMainPanel` |
| 103 | 泰坦之灵狂欢节主题活动 | 2018 | 食晶怪 | 6 | 中 7.3 | 拦截：名单、时间 97；复用过 | `TaitanActivityMainPanel` |
| 104 | 植树节主题精灵输出 | 2019 | 三叶草 | 6 | 中 7.8 | 复用过 | `ArborDayThemeSpriteOutput2019MainPanel` |
| 105 | 劳动节主题精灵 | 2019 | 果果、狸狸 | 6 | 中 7.9 | 复用过 | `LaborDayThemeSpiritMainPanel` |
| 106 | 獭獭先生 | 2020 | 獭獭先生 | 6 | 中 8 | 复用过 | `AmusementParkThemeS1Panel` |
| 107 | 翡翠棘球 | 2021 | 翡翠棘球 | 6 | 中 8.4 | 拦截：名单；复用过 | `RescueGreenBallMainPanel` |
| 108 | [魔花仙子完全体]植树节精灵 | 2021 | 魔花仙灵 | 6 | 中 8.7 | 拦截：名单；复用过 | `MoHuaXianZiEvoMainPanel` |
| 109 | 仲夏夜的美食家 | 2023 | 华夫家族 | 6 | 中 8.9 | 拦截：名单；复用过；在地图里 | `MidsummerFestivalGoToMapPanel` |
| 110 | 群星的复调·上篇 | 2024 | 西塔伦 | 6 | 中 9 | 拦截：名单；复用过 | `Anniversary15thActivityMainPanel` |
| 111 | 冰雪奇缘 | 2022 | 薇尔拉 | 6 | 中 9.8 | 拦截：名单；复用过；在地图里 | `IceSnowFestivalGoToMapMap` |
| 112 | 魔界精兵修炼场 | 2019 | 狇伐 | 6 | 中 10.8 | 拦截：名单；复用过 | `DevildomSoldierTrainMainPanel` |
| 113 | 精灵觉醒 | 2024 | 浩瀚昆仑 | 6 | 难 12.5 | 复用过 | `ElfAwakeningNewMainPanel` |
| 114 | 吉罗德完全体 | 2016 | 狂热之诚·吉罗德、妖王·吉罗德 | 6 | 难 13.8 | 拦截：名单 | `JiluodeEvoMainPanel` |
| 115 | 巡逻者T1 | 2019 | 巡逻者T1、护卫者P2 | 6 | 难 17.3 | 拦截：时间 165；缺 3 个文件；复用过 | `PatrollerMainPanel` |
| 116 | 炽寒妖兽 | 2019 | 炽寒妖兽、暗夜·诺伊尔顿 | 6 | 难 18.6 | 拦截：名单；复用过 | `BlackAndMonsterMainPanel` |
| 117 | 魔界凶兽1+1 | 2019 | 极寒魔兽、极炎魔兽 | 6 | 难 22.2 | 拦截：名单；复用过 | `MoJieMonster1Add1MainPanel` |
| 118 | 芽史莱姆育成记 | 2022 | 芽史莱姆 | 5 | 易 1.3 | 复用过 | `YaShiLaiMuGrowUpMainPanel` |
| 119 | 鲨鱼娘 | 2022 | 鲨鱼娘 | 5 | 易 1.3 |  | `PromotionofTaoleFestivalSpecialStationManPanel` |
| 120 | 大电影兑换功能 | 2018 | 板凳毛 | 5 | 易 1.4 | 拦截：名单 | `MovieGiftVoucherMainPanel` |
| 121 | 帕图 | 2022 | 帕图 | 5 | 易 1.6 | 复用过 | `MiYanRuShaWuMainPanel` |
| 122 | 希瓦 | 2019 | 希瓦 | 5 | 易 1.8 | 拦截：名单 | `DestroyerOfTheVoidMainPanel` |
| 123 | 煞 | 2021 | 煞 | 5 | 易 1.8 | 拦截：名单 | `SpecialSpiritShaMainPanel` |
| 124 | 尘沙随风 | 2022 | 呼叶叶 | 5 | 易 1.8 | 拦截：名单；复用过 | `SCSFJHPanel` |
| 125 | 蒂朵 | 2022 | 蒂朵 | 5 | 易 1.8 | 拦截：名单 | `AnniversaryBingoMainPanel` |
| 126 | 游宇仙凤 | 2022 | 赤虹凤灵 | 5 | 易 1.8 | 拦截：名单；复用过 | `Aggregate20220819MianPanel` |
| 127 | 始皇帝·嬴政震撼降临 | 2023 | 始皇帝·嬴政 | 5 | 易 1.8 | 拦截：名单 | `GetYingZhenPanel` |
| 128 | 萌兔贺岁 时尽福至 | 2023 | 兔兔警探 | 5 | 易 1.8 | 拦截：名单；复用过 | `SpringFestivalActivityGoToMainPanel` |
| 129 | 忙碌的冬日 | 2024 | 古拉库 | 5 | 易 1.8 | 拦截：名单；复用过 | `MangLuOfDongRiGoToMainPanel` |
| 130 | 金蛋拜年大作战 | 2025 | 巳璟 | 5 | 易 2.1 | 拦截：名单；复用过 | `GoldenEggsNewYearsGreetingsMainPanel` |
| 131 | 淘乐节主题精灵桃桃 | 2018 | 桃桃 | 5 | 易 2.1 | 拦截：名单 | `TaoLeFestivalThemeSpiritTaoTaoMainPanel` |
| 132 | 龙仪•机械塔克林 | 2021 | 龙仪·机械塔克林 | 5 | 易 2.1 | 拦截：名单 | `GetLongYiJiTaMainPanel` |
| 133 | 圣谕邪魇 | 2023 | 圣谕邪魇 | 5 | 易 2.1 | 拦截：名单 | `GetShengYuXieMoMainPanel` |
| 134 | 暴躁的迪尔克 | 2025 | 驭火·迪尔克 | 5 | 易 2.2 | 复用过 | `GrumpyDiKeErMainPanel` |
| 135 | K•计划的新造物 | 2021 | K·疾羽 | 5 | 易 2.2 | 复用过 | `PlanKNewSpiritMainPanel` |
| 136 | 【支线】尘封的记忆 | 2020 | 科艾 | 5 | 易 2.3 |  | `DustLadenMemoryMainPanel` |
| 137 | 溯洄•拉伯克 | 2021 | 溯洄·拉伯克 | 5 | 易 2.3 |  | `SuhuiLaBoKeMainPanel` |
| 138 | 8月月签到精灵 | 2018 | 素咔 | 5 | 易 2.3 |  | `AugustSignPet2018Panel` |
| 139 | 8月月签精灵 | 2019 | 露希安 | 5 | 易 2.3 |  | `SignInToElvesInAugustMainPanel` |
| 140 | 限时活动莫塔里安 | 2023 | 莫塔里安 | 5 | 易 2.4 | 拦截：名单；复用过 | `MoTaLiAnChallengeEnter` |
| 141 | 倪克斯 | 2022 | 倪克斯 | 5 | 易 2.4 | 拦截：名单 | `DaAnTiaoNiKeSiMainPanel` |
| 142 | 凛锋剑心 | 2022 | 凛锋剑心 | 5 | 易 2.4 | 拦截：名单 | `DaantiaoLinFengJianhaoMainPanel` |
| 143 | 混沌大天使完全体 | 2022 | 终末大天使 | 5 | 易 2.4 | 拦截：名单 | `DaantiaoHunDunDaTianShiMainPanel` |
| 144 | 幻魅灵狐·苏璃 | 2022 | 幻魅灵狐·苏璃 | 5 | 易 2.4 | 拦截：名单 | `DaantiaoSuLiMainPanel` |
| 145 | 夏日美食派对 | 2023 | 菠萝霸王 | 5 | 易 2.4 | 拦截：名单 | `HamburgMasterMainPanel` |
| 146 | 冰下之虫 | 2019 | 力蒲 | 5 | 易 2.5 |  | `SubglacialWormMainPanel` |
| 147 | 炽焰金刚完全体 | 2015 | 烈焰之主·炽焰金刚 | 5 | 易 2.5 |  | `KingKongMainPanel` |
| 148 | 莫伊莱 | 2021 | 莫伊莱 | 5 | 易 2.6 |  | `SPetMoeraeMainPanel` |
| 149 | 露琪的礼物对决 | 2024 | 露琪 | 5 | 易 2.7 | 拦截：名单、时间 405；复用过 | `GiftShowdownEnterPanel` |
| 150 | 7月月签到精灵 | 2018 | 雅莉斯 | 5 | 易 2.8 | 拦截：名单 | `JulySignPet2018Panel` |
| 151 | 兌钻送精灵春节版 | 2019 | 妮莎 | 5 | 易 2.8 | 拦截：名单、时间 139 | `NewExchangeDiamondMainPanel` |
| 152 | 寒假签到精灵 | 2019 | 愔愔 | 5 | 易 2.8 | 拦截：名单 | `WinterVacationMainPanel` |
| 153 | 米欧 | 2020 | 米欧 | 5 | 易 2.8 | 拦截：名单 | `PeripheralExplorationMainPanel` |
| 154 | S3噬雷狂兽 | 2019 | 噬雷狂兽 | 5 | 易 2.8 | 拦截：名单 | `PhagocyticBeastMainPanel` |
| 155 | 夜语者输出 | 2021 | 夜语者 | 5 | 易 3.1 | 拦截：名单 | `YeYuZheOfRiChuangMainPanel` |
| 156 | S-霍瑞洛吉 | 2021 | 霍瑞洛吉 | 5 | 易 3.1 | 拦截：名单 | `HuoRuiRuoJiMainPanel` |
| 157 | 黯魂·索比拉特 | 2025 | 黯魂·索比拉特 | 5 | 易 3.2 |  | `AnHunSuoBiLaTeMainPanel` |
| 158 | 冠绝神龙进化输出 | 2020 | 天幕神龙 | 5 | 易 3.4 | 拦截：名单 | `GjslMainPanel` |
| 159 | S-环•零 | 2021 | 环·零 | 5 | 易 3.4 | 拦截：名单 | `SpetHuanLingPanel` |
| 160 | 全民助力-帕菲菲 | 2019 | 帕菲菲 | 5 | 易 3.6 | 有排名 | `HelpingGodPaFeiFeiMianPanel` |
| 161 | 全民助力-卞玉儿 | 2021 | 卞玉儿 | 5 | 易 3.6 | 有排名 | `HelpingGodPetBianYuErMianPanel` |
| 162 | 南瓜小鬼 | 2020 | 南瓜小鬼 | 5 | 易 3.8 | 复用过 | `PumpkinGhostKidMainPanel` |
| 163 | 枫曳镇-集合面板擂台决斗 | 2020 | 阿枫 | 5 | 易 3.9 | 复用过 | `FengtuoTownChallengeArenaDuelMainPanel` |
| 164 | 全民助力——魅音 | 2018 | 魅音 | 5 | 易 4.1 | 拦截：名单；有排名 | `MeiyinMianPanel` |
| 165 | 全民助力卟祈酱 | 2018 | 卟祈酱 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetPuQiJiangMianPanel` |
| 166 | 全民助力——皇室战狮 | 2019 | 皇室战狮 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodHuangShiMianPanel` |
| 167 | 全民助力精灵 | 2019 | 诺薇娅 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodNuoweiyaMianPanel` |
| 168 | 追击者M3 | 2019 | 追击者M3 | 5 | 易 4.1 | 拦截：时间 171 | `PatrollerMain0726Panel` |
| 169 | 变形者C4 | 2019 | 变形者C4 | 5 | 易 4.1 | 拦截：时间 171 | `PatrollerMain0802Panel` |
| 170 | 【复用】全民助力-超时空暴龙超进化 | 2019 | 超维暴龙 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodBaoLongMianPanel` |
| 171 | 全民助力-梵清兽灵 | 2020 | 梵清兽灵 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetFanQingShouLingMianPanel` |
| 172 | 全民助力--葱葱子 | 2020 | 葱葱子 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetCongCongziMianPanel` |
| 173 | 全民助力精灵 | 2020 | RT20 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetRT20MianPanel` |
| 174 | 全民助力 | 2021 | 吕蒙 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetLvMengMianPanel` |
| 175 | 本原·泰勒斯 | 2022 | 本原·泰勒斯 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetTailesiMianPanel` |
| 176 | 全民助力精灵-特雷弗 | 2022 | 特雷弗 | 5 | 易 4.1 | 拦截：名单；有排名 | `HelpingGodPetTeleifuMianPanel` |
| 177 | 神秘战斗精灵王 | 2017 | 阿尔蒂克 | 5 | 易 4.1 |  | `MysteriousFightSpritePanel` |
| 178 | 7月3日平民神宠超进化 | 2015 | 乌尔萨 | 5 | 易 4.1 |  | `UlfsaarSignPanel` |
| 179 | 【支线】异域的重逢 | 2020 | 科恩 | 5 | 易 4.4 | 拦截：时间 228 | `DifferentPlacesOfMeetAgainMainPanel` |
| 180 | A-赛米星作战演练 | 2019 | 沐沐 | 5 | 易 4.4 | 拦截：名单；复用过 | `WorldFightDrillMainPanel` |
| 181 | 异空战骑 | 2021 | 异空战骑 | 5 | 易 4.4 | 拦截：名单 | `FourWarRidingCombinationMainPanel` |
| 182 | 邪影灌注 | 2020 | K·棱镜 | 5 | 易 4.5 | 拦截：名单 | `XiYingGuanZhuMainPanel` |
| 183 | 拂晓兔输出 | 2020 | 拂晓兔 | 5 | 易 4.6 | 拦截：名单 | `DawnRabbitOutputMainPanel` |
| 184 | 御秽神觉 | 2024 | 神觉·米斯蒂克 | 5 | 易 4.8 |  | `MisticSuperevolutionOutputMainPanel` |
| 185 | 春节主题精灵 | 2021 | 阿哞 | 5 | 易 5 | 复用过 | `SpringFestivaThemeSpiritMainPanel` |
| 186 | 罡 | 2021 | 罡 | 5 | 易 5 | 拦截：名单 | `ThemeWizardGangMainPanel` |
| 187 | 伽玛·悍刀 | 2019 | 伽玛·悍刀 | 5 | 易 5 | 拦截：名单 | `GammaKnivesMainPanel` |
| 188 | 鲁迪诺斯完全体 | 2019 | 鲁迪诺加斯 | 5 | 易 5 | 拦截：名单 | `RudinosCompleteBodyMainPanel` |
| 189 | 迪迦奥特曼输出 | 2024 | 迪迦奥特曼 | 5 | 中 5.1 | 拦截：名单；复用过 | `GetDiJiaAoTeManMainPanel` |
| 190 | 仲夏节主题活动 | 2020 | 飘香小锅 | 5 | 中 5.1 | 拦截：名单 | `MidsummerFestivalThemeSpriteNewMainPanel` |
| 191 | 奥兰完全体 | 2017 | 玄冥魂者·奥斯兰 | 5 | 中 5.1 |  | `OranCompletelyBodyMianPanel` |
| 192 | 帕罗狄亚完全体 | 2019 | 念力灵尊·帕罗狄亚 | 5 | 中 5.2 | 拦截：名单 | `PaluodiyaEvoMainPanel` |
| 193 | 苏醒的逃亡者 | 2019 | 卡迪 | 5 | 中 5.3 | 拦截：名单 | `AwakenedFugitiveMainPanel` |
| 194 | 银雷天龙 | 2019 | 银雷天龙 | 5 | 中 5.3 | 拦截：名单 | `SilverThunderDragonMainPanel` |
| 195 | 冰魄·柯尔德 | 2019 | 冰魄·柯尔德 | 5 | 中 5.4 |  | `ColderEvolutionMainPanel` |
| 196 | 风暴之神完全体 | 2017 | 疾·阿洛纳斯 | 5 | 中 5.4 | 拦截：时间 3 | `AluonasiCompleteMainPanel` |
| 197 | 蓝露超进化 | 2018 | 蓝露 | 5 | 中 5.5 |  | `LanLuEvoMainPanel` |
| 198 | 纳多雷超进化 | 2015 | 纳瓦雷多 | 5 | 中 5.5 |  | `NadoreyMainPanel` |
| 199 | 卡迪完全体 | 2019 | 圣念·卡迪亚 | 5 | 中 5.6 | 拦截：名单 | `CadyCompleteBodyMainPanel` |
| 200 | 月照·流云 | 2019 | 月照·流云 | 5 | 中 5.6 | 拦截：名单 | `MoonlightStreamMainPanel` |
| 201 | 扫荡之锋超进化 | 2019 | 扫荡魔锋 | 5 | 中 5.7 |  | `SaodangzhifengEvoMainPanel` |
| 202 | 情人节布姆超进化 | 2020 | 布姆殿下 | 5 | 中 5.7 | 拦截：名单 | `ValentineDayBoomSuperEvoMainPanel` |
| 203 | 疯狂的史莱姆王 | 2017 | 暴君史莱姆 | 5 | 中 5.7 |  | `CrazyKingOfSlimeMianPanel` |
| 204 | 圣皇完全体 | 2017 | 煊耀圣皇 | 5 | 中 5.7 | 有排名 | `ShengHuangCompletelyBodyMianPanel` |
| 205 | 邪影灌注主题精灵 | 2021 | K·锁魂 | 5 | 中 5.9 |  | `XieYingGuanZhuSpiritMainPanel` |
| 206 | 誓约刺客奇克斯 | 2018 | 奇克斯 | 5 | 中 5.9 | 拦截：名单 | `GetQikesiMainPanel` |
| 207 | 暗黑缪斯强化 | 2019 | 暗瞳·魔眼凯兮 | 5 | 中 5.9 | 拦截：名单 | `DarkMuseReinforcementMainPanel` |
| 208 | 毁灭之神完全体 | 2017 | 秘·莫迪西斯 | 5 | 中 6 | 拦截：时间 23 | `MoDiXiSiCompMainPanel` |
| 209 | 恐惧之神完全体 | 2017 | 恐·阿瑞波斯 | 5 | 中 6.1 | 拦截：时间 13 | `GodOffearMainPanel` |
| 210 | 黄金圣光天马全民放送 | 2018 | 黄金圣光天马 | 5 | 中 6.3 |  | `GoldShiningPegasusNationalBroadcastingMainPanel` |
| 211 | 周年庆精灵输出 | 2018 | 莉莎 | 5 | 中 6.3 | 拦截：名单 | `AnniversarySpiritMainPanel` |
| 212 | 卡迪超进化 | 2019 | 卡迪亚 | 5 | 中 6.3 | 拦截：名单 | `KadiEvoMainPanel` |
| 213 | 沉睡的满月女神 | 2021 | 塞勒涅 | 5 | 中 6.4 | 拦截：名单 | `AwakenGoddessMainPanel` |
| 214 | 铁牙超进化钢翼巨龙 | 2018 | 钢翼巨龙 | 5 | 中 6.4 | 拦截：名单 | `IronToothSuperEvoMainPanel` |
| 215 | 哈莫雷特战龙形态 | 2016 | 战龙哈莫 | 5 | 中 6.4 |  | `HammerLongLingAwakeMainPanel` |
| 216 | 神宠超进化雷奥纳 | 2015 | 奥忍·雷纳 | 5 | 中 6.5 |  | `LeonardMainPanel` |
| 217 | 加列韦 | 2018 | 加列韦 | 5 | 中 6.6 | 拦截：名单 | `JiaweilieMainPanel` |
| 218 | 影皇完全体 | 2017 | 黯穹影皇 | 5 | 中 6.6 |  | `YingHuangCompleteBodyMianPanel` |
| 219 | 混沌 伊洛维奇 | 2018 | 混沌伊洛维奇 | 5 | 中 6.8 |  | `GetHundunYiluoweiqiMainPanel` |
| 220 | 码头奇遇 | 2023 | 多菲 | 5 | 中 6.8 | 拦截：名单；复用过；在地图里 | `MaTouQiYueGoToMapPanel` |
| 221 | 圣焰·菲格罗亚 | 2018 | 圣焰·菲格罗亚 | 5 | 中 6.9 | 拦截：名单 | `ShengyanFeigeluoyaMainPanel` |
| 222 | 冥之死水马瑞娜 | 2019 | 马瑞娜 | 5 | 中 6.9 | 拦截：名单 | `HadesStagnantWaterMainPanel` |
| 223 | 索格迪亚超进化 | 2019 | 索格瑞亚 | 5 | 中 6.9 | 拦截：名单 | `SogdiaSuperEvolutionMainPanel` |
| 224 | 艾莫莉萨输出 | 2018 | 艾莫莉萨 | 5 | 中 7 |  | `EmilisaOutputMianPanel` |
| 225 | 圣甲狂战完全体 | 2016 | 圣甲·盖亚 | 5 | 中 7 |  | `HolyWarCompleteBodyMainPanel` |
| 226 | 黑天马完全体 | 2018 | 黑翼天马·克萨雷恩 | 5 | 中 7.1 | 拦截：名单 | `BlackTianmaCompleteBodyMainPanel` |
| 227 | 大审判官霍兰德 | 2018 | 霍兰德 | 5 | 中 7.2 | 拦截：名单 | `GetHuolabdeMainPanel` |
| 228 | 恶灵魅影超进化 | 2019 | 幽冥魅影 | 5 | 中 7.3 | 拦截：名单 | `YoumingmeiyingMainPanel` |
| 229 | 圣光之子超进化 | 2018 | 明翼 | 5 | 中 7.4 |  | `HolylightEvoMainPanel` |
| 230 | 伊芙莉超进化 | 2019 | 伊芙莉莎 | 5 | 中 7.4 |  | `EvelySuperEvolutionMainPanel` |
| 231 | 虫族女王的阴谋 | 2018 | 奥佩娅 | 5 | 中 7.5 |  | `GetAopeiyaMainPanel` |
| 232 | 四灵蛇合体形态 | 2020 | 潜隐灵蛇 | 5 | 中 7.6 | 拦截：名单 | `SiLingSheSyncytiumMainPanel` |
| 233 | 时空之零完全体 | 2019 | 时空幻零 | 5 | 中 7.6 | 拦截：名单 | `ShikongzhilingCompleteMainPanel` |
| 234 | 炼神魔影强化 | 2019 | 缚影·炼狱魔神 | 5 | 中 7.7 | 拦截：名单 | `SpiritualShadowEnhancementMainPanel` |
| 235 | 撼地巨龙 | 2019 | 撼地巨龙 | 5 | 中 7.9 | 拦截：名单 | `ShakingGroundDragonMainPanel` |
| 236 | 云晔 | 2019 | 云晔 | 5 | 中 7.9 | 拦截：名单 | `YunYe20190912MainPanel` |
| 237 | 战争恐魔超进化 | 2019 | 战争猎魔 | 5 | 中 7.9 | 拦截：名单 | `ZhanzhenkongmoEvoMainPanel` |
| 238 | 冥王苍月影 | 2017 | 冥王·苍月影 | 5 | 中 7.9 |  | `CangyueCompleteMainPanel` |
| 239 | 庚辰 | 2019 | 庚辰 | 5 | 中 8 | 拦截：名单 | `GengChenMainPanel` |
| 240 | 6月26日全民神宠魔花仙子超进化 | 2015 | 魔灵仙女 | 5 | 中 8 |  | `MagicSpiritFairyMainPanel` |
| 241 | 圣甲地裂完全体 | 2016 | 圣甲·卡修斯 | 5 | 中 8 |  | `StACrackFullBodyMainPanel` |
| 242 | 怨恚魂王 | 2018 | 怨恚魂王 | 5 | 中 8.1 | 拦截：名单 | `HunHuiHunWangMainPanel` |
| 243 | 里奥斯完全体 | 2018 | 火炎巨鹿·里奥斯 | 5 | 中 8.1 | 拦截：名单 | `RiosCompleteBodyMainPanel` |
| 244 | 混沌之沙德莱斯顿 | 2018 | 德莱斯顿 | 5 | 中 8.3 | 拦截：名单 | `HundunSDLSDMainPanel` |
| 245 | 光火将军伊兰尼斯 | 2018 | 伊兰尼斯 | 5 | 中 8.3 | 拦截：名单 | `GetyilannisiMainPanel` |
| 246 | 弗洛娅 | 2018 | 弗洛娅 | 5 | 中 8.4 | 拦截：名单 | `FroyaMainPanel` |
| 247 | 岗岩巨兽 | 2019 | 岗岩巨兽 | 5 | 中 8.4 | 拦截：名单 | `GraniteBehemothMainPanel` |
| 248 | 朱雀完全体 | 2017 | 炽羽炎凰·朱雀 | 5 | 中 8.4 | 有排名 | `YanhuangZhuqueCompleteBodyMainPanel` |
| 249 | 冰雪节主题精灵 | 2018 | 雪绒 | 5 | 中 8.5 | 拦截：名单 | `SnowFestivalThemeSpriteOutputMainPanel` |
| 250 | 魔化庚辰 | 2019 | 魔化庚辰 | 5 | 中 8.5 | 拦截：名单 | `EnchantedGengchenMainPanel` |
| 251 | 鬼灵丸 | 2018 | 鬼灵丸 | 5 | 中 8.5 | 拦截：名单 | `GhostSpiritWanMainPanel` |
| 252 | 萨奥森混沌化 | 2018 | 萨里奥森 | 5 | 中 8.6 | 拦截：名单 | `HundunSaaosenMainPanel` |
| 253 | 海盗精灵巴斯蒂安 | 2018 | 巴斯蒂安 | 5 | 中 8.6 | 拦截：名单 | `GetbasidianMainPanel` |
| 254 | 卡罗特利超进化 | 2019 | 卡莱特斯 | 5 | 中 8.6 | 拦截：名单 | `KaluoteliEvoMainPanel` |
| 255 | 斯内普完全体 | 2018 | 寒光之哀·斯内普 | 5 | 中 8.6 | 拦截：名单 | `PuneisiEvoMainPanel` |
| 256 | 伽玛千花 | 2019 | 伽玛·千花 | 5 | 中 8.6 | 拦截：名单 | `GamaQianhuaMainPanel` |
| 257 | 幻世海瑟薇 | 2017 | 幻世·海瑟薇 | 5 | 中 8.7 | 有排名 | `HaiseweiEvoMainPanel` |
| 258 | 春节精灵输出 | 2019 | 咲居儿 | 5 | 中 8.8 |  | `SpringFestivalThemeSpriteOutput2019MainPanel` |
| 259 | 尤米娜完全体 | 2018 | 冰幽仙子·尤米娜 | 5 | 中 8.8 | 拦截：名单 | `UminaCompleteBodyMainPanel` |
| 260 | 爆裂·杰西卡 | 2018 | 爆裂·杰西卡 | 5 | 中 8.9 | 拦截：名单 | `BaolieJiexikaMainPanel` |
| 261 | 无治奇 | 2018 | 无治奇 | 5 | 中 8.9 | 拦截：名单 | `WuZhiQiMainPanel` |
| 262 | 阿米尔完全体 | 2018 | 至善之心·阿米尔 | 5 | 中 8.9 | 拦截：名单 | `AmierCompleteMainPanel` |
| 263 | 奥德迪尔超进化 | 2019 | 奥德迪斯 | 5 | 中 9 | 拦截：名单 | `AodedierSuperEvoMainPanel` |
| 264 | 辛西娅超进化 | 2019 | 辛西娅娜 | 5 | 中 9 | 拦截：名单 | `XinxiyaSuperEvolutionMainPanel` |
| 265 | 混沌之音安布罗妮 | 2018 | 安布罗妮 | 5 | 中 9.1 | 拦截：名单 | `ChaosVoiceAmbroniMainPanel` |
| 266 | 重盾杰西卡 | 2018 | 重盾·杰西卡 | 5 | 中 9.3 | 拦截：名单 | `GetjiexikaMainPanel` |
| 267 | 月照·雪芙 | 2019 | 月照·雪芙 | 5 | 中 9.3 | 拦截：名单 | `MoonShineEvoPanel` |
| 268 | 洛拉菲德混沌化 | 2019 | 混沌·洛拉菲德 | 5 | 中 9.3 | 拦截：名单 | `LolafidChaoticMainPanel` |
| 269 | 鬼灵丸超进化 | 2019 | 踏花鬼灵 | 5 | 中 9.3 | 拦截：名单 | `GuilingwanEvoMainPanel` |
| 270 | 前任世长老 | 2018 | 鬼蚀豹尊 | 5 | 中 9.5 | 拦截：名单 | `FormerEldersMainPanel` |
| 271 | 空元行者 | 2023 | 空元行者 | 5 | 中 9.6 | 拦截：名单 | `Yearvip2024MainPanel` |
| 272 | 11周年庆主题精灵输出 | 2017 | 愿 | 5 | 中 9.6 | 拦截：名单 | `SixStarAwnArrayMainPanel` |
| 273 | 混沌耶里梅斯强化 | 2019 | 混沌魔眼耶里梅斯 | 5 | 中 9.7 |  | `ChaosMagicEyeJerezMainPanel` |
| 274 | 开学精灵输出 | 2018 | 优等笙 | 5 | 中 9.7 | 拦截：名单 | `SchoolWizardOutputMainPanel` |
| 275 | 坚壁机甲 | 2017 | 坚壁机甲 | 5 | 中 9.7 |  | `JianbijijiaMainpanel` |
| 276 | 鲁伊斯完全体 | 2018 | 无上剑神·鲁伊斯 | 5 | 中 9.8 | 拦截：名单 | `RuizCompleteMainPanel` |
| 277 | 厄尔塞拉完全体 | 2018 | 厄尔泰拉格 | 5 | 中 9.9 | 拦截：名单 | `ElseraMainPanel` |
| 278 | 虚空怪兽库塔莫西 | 2019 | 库塔莫西 | 5 | 中 9.9 | 拦截：名单 | `KutamoxiMainPanel` |
| 279 | 混沌之火奥斯特里斯 | 2018 | 奥斯特里斯 | 5 | 中 9.9 | 拦截：名单 | `ChaosFireOstressMainPanel` |
| 280 | 魔灵王超进化 | 2017 | 斯摩亚蒂斯 | 5 | 中 9.9 |  | `MolingwangEvoMainPanel` |
| 281 | 牧魂祭司超进化 | 2018 | 邪魂大祭司 | 5 | 中 10 | 拦截：名单 | `PastoralPriestSuperEvolutionMainPanel` |
| 282 | 黎凡特 | 2017 | 黎凡特 | 5 | 中 10 |  | `LifanteMainPanel` |
| 283 | 海盗精灵奎因 | 2018 | 奎因 | 5 | 中 10.1 | 拦截：名单 | `GetKuiyinMainPanel` |
| 284 | 不灭地威萨瑞卡 | 2018 | 不灭地威·萨瑞卡 | 5 | 中 10.1 |  | `SarikaSuperEvoMainPanel` |
| 285 | 黄金圣光天马超进化 | 2018 | 圣耀之光·黄金天马 | 5 | 中 10.2 | 拦截：时间 88 | `GoldenLightPegasusSuperEvolutionMainPanel` |
| 286 | 暗黑雷伊进化 | 2019 | 暗霆·伊修兰迪 | 5 | 中 10.2 | 拦截：名单 | `DarkLeiYiMainPanel` |
| 287 | 埃妍纳 | 2019 | 埃妍纳 | 5 | 中 10.3 | 拦截：名单 | `AiYanNaMainPanel` |
| 288 | 暗黑卡修斯超进化 | 2019 | 暗岩·格莱奥丹 | 5 | 中 10.3 | 拦截：名单 | `DarkKaxiusiEvoMainPanel` |
| 289 | 暗翼魂王超进化 | 2019 | 魂王·暗翼影 | 5 | 中 10.3 | 拦截：名单 | `AnyihunwangEvoMainPanel` |
| 290 | 凯普特完全体 | 2018 | 正义圣盾·凯普特 | 5 | 中 10.5 |  | `CaptCompleteMainPanel` |
| 291 | 洛英冰姬超进化 | 2019 | 蚀骨冰姬 | 5 | 中 10.7 | 拦截：名单 | `LuoYingBingJiEvoMainPanel` |
| 292 | 葬生之莲超进化 | 2019 | 葬生魔莲 | 5 | 中 10.8 |  | `BurialLotusSuperMainPanel` |
| 293 | 赫里斯超进化 | 2019 | 圣骑·赫里斯 | 5 | 中 11 | 拦截：名单 | `HelisiSuperEvolutionMainPanel` |
| 294 | 圣甲雷鸣完全体 | 2016 | 圣甲·雷伊 | 5 | 中 11 |  | `StAThunderousFullBodyMainPanel` |
| 295 | 伽玛鬼雀 | 2019 | 伽玛·鬼雀 | 5 | 中 11.1 | 拦截：名单 | `GamaGuiqueMainPanel` |
| 296 | 圣甲幻瞳完全体 | 2016 | 圣甲·缪斯 | 5 | 中 11.2 |  | `StAMagicHitomiFullBodyMainPanel` |
| 297 | 寂灭魔神超进化 | 2019 | 凛戾·寂灭魔神 | 5 | 中 11.3 | 拦截：名单 | `JiMieMoShenSuperMainPanel` |
| 298 | 波西利亚超进化 | 2018 | 麒麟天女·波西利亚 | 5 | 中 11.3 | 拦截：名单 | `PosillaEvoMainPanel` |
| 299 | 破天完全体 | 2017 | 冥王·破天殇 | 5 | 中 11.4 |  | `MingwangpotianCompleteMainPanel` |
| 300 | 风暴巨兽戈塔特 | 2018 | 戈塔特 | 5 | 中 11.6 | 拦截：名单 | `StormBehemothGortatMainPanel` |
| 301 | 无烬魂王超进化 | 2019 | 魂王·无烬梦 | 5 | 中 11.7 | 拦截：名单 | `NoAshesSoulKingMainPanel` |
| 302 | 远古龙系精灵王 | 2017 | 乔列尼德 | 5 | 中 11.7 |  | `GetAncientdragonkingMainPanel` |
| 303 | 尤尼卡完全体 | 2018 | 暗裔战狂·尤尼卡 | 5 | 中 11.8 | 拦截：名单 | `RonnieCompleteMainPanel` |
| 304 | 神宠超进化 | 2015 | 冰凰兽 | 5 | 中 11.8 |  | `FrozenMonsterMainPanel` |
| 305 | 混沌地王 | 2017 | 混沌地王莱茵哈特 | 5 | 难 12.1 |  | `HunDunDiWangMainPanel` |
| 306 | 侍卫长加梵迪 | 2018 | 加梵迪 | 5 | 难 12.3 | 拦截：名单 | `WatiterLeaderGavindiMainPanel` |
| 307 | 圣光麒麟 | 2017 | 圣光麒麟 | 5 | 难 12.3 |  | `KylinOfLightMainPanel` |
| 308 | 魔君使者昔兰尼加 | 2017 | 昔兰尼加 | 5 | 难 12.3 |  | `Villain1MainPanel` |
| 309 | 亚伦德 | 2019 | 亚伦德 | 5 | 难 12.4 | 拦截：名单 | `YaLunSiSuperEvolutionMainPanel` |
| 310 | 缪斯精灵王输出 | 2016 | 王·缪斯 | 5 | 难 12.4 |  | `MiusiBecomeAKingMainPanel` |
| 311 | 辰坤·苍焱 | 2019 | 辰坤·苍焱 | 5 | 难 12.5 | 拦截：名单 | `ChenKunCangYanMainPanel` |
| 312 | 欧维恩 | 2019 | 欧维恩 | 5 | 难 12.6 | 拦截：名单 | `NewLeaderOfTheDevilWorldMainPanel` |
| 313 | 战皇完全体 | 2017 | 破军战皇 | 5 | 难 12.6 |  | `ZhanHuangCompMainPanel` |
| 314 | 毁灭机甲 | 2017 | 毁灭机甲 | 5 | 难 12.7 |  | `HuimiejijiaMainPanel` |
| 315 | 尼尔尼奥兄弟合体 | 2019 | 艾斯德诺 | 5 | 难 12.8 | 拦截：名单 | `NiErNiAoBrotherMainPanel` |
| 316 | 弑神猎皇 | 2017 | 弑神猎皇 | 5 | 难 12.8 |  | `ShiShenLieHuangMainPanel` |
| 317 | 茉蕊儿强化 | 2018 | 芳馨·茉蕊儿 | 5 | 难 12.9 |  | `MoleculeIntensificationMainPanel` |
| 318 | 虚空之眼苏利文 | 2018 | 苏利文 | 5 | 难 13 | 拦截：名单 | `VoidEyeSullivanMainPanel` |
| 319 | 艾里克超进化 | 2018 | 守护者·艾里克 | 5 | 难 13.3 | 拦截：名单 | `EricSuperEvoMainPanel` |
| 320 | 玄武完全体 | 2017 | 万世北溟·玄武 | 5 | 难 13.3 | 有排名 | `BeiMingXuanwuCompleteMainPanel` |
| 321 | 机甲布莱克完全体 | 2016 | 圣甲·布莱克 | 5 | 难 13.3 |  | `HolyArmorBlackCompleteMainPanel` |
| 322 | 极鳞魔兽 | 2019 | 极鳞魔兽 | 5 | 难 13.4 | 拦截：名单 | `JILinDevilWorldMonsterMainPanel` |
| 323 | 断空完全体 | 2017 | 冥王·断空烈 | 5 | 难 13.4 |  | `DuankongMainPanel` |
| 324 | 赛伯斯特完全体 | 2018 | 异星装甲·赛伯斯特 | 5 | 难 13.5 |  | `CyberstallCompleteMainPanel` |
| 325 | 圣羽天翔·英普瑞斯 | 2018 | 圣羽天翔·英普瑞斯 | 5 | 难 13.7 |  | `ShengYuTianXiangYingPriusMainPanel` |
| 326 | 该隐混沌化 | 2018 | 该洛西斯 | 5 | 难 13.9 | 拦截：名单 | `GaiYinHunDunMainPanel` |
| 327 | 圣灵守护奥斯卡 | 2017 | 圣灵守护奥斯卡 | 5 | 难 14 |  | `ShenglingAosikaMainPanel` |
| 328 | 混沌蒂亚斯 | 2017 | 混沌蒂亚斯 | 5 | 难 14.2 |  | `ChaosTiasMainPanel` |
| 329 | 圣钢·拉乌托 | 2018 | 圣钢·拉乌托 | 5 | 难 14.3 | 拦截：名单 | `SanSteelLaUtoMainPanel` |
| 330 | 蜜雪儿 | 2019 | 蜜雪儿 | 5 | 难 14.4 |  | `MiXueErMainPanel` |
| 331 | 春游节福利活动 | 2019 | 喔喔 | 5 | 难 14.4 |  | `SpringTourWelfareS1Panel` |
| 332 | 春游节福利活动 | 2019 | 喔喔 | 5 | 难 14.4 |  | `SpringTourWelfareS4Panel` |
| 333 | 玛法里奥超进化 | 2017 | 玛洛恩 | 5 | 难 14.4 |  | `MalfurionSuperMainPanel` |
| 334 | 梦境之神完全体 | 2017 | 梦·赫尔墨斯 | 5 | 难 14.4 |  | `TheGodOfDreamsMainPanel` |
| 335 | 杰洛恩超进化 | 2019 | 光天使·杰洛恩 | 5 | 难 14.5 | 拦截：名单 | `AngelOfLightJieEnLuoMainPanel` |
| 336 | 圣光斯嘉丽 | 2017 | 圣光斯嘉丽 | 5 | 难 14.5 |  | `HolyLightScarlettMainPanel` |
| 337 | 巨石灵王完全体 | 2019 | 天石灵皇·阿洛比斯 | 5 | 难 14.6 | 拦截：名单 | `GiantStoneSpiritKingMainPanel` |
| 338 | 麒麟之女波西利亚 | 2018 | 波西利亚 | 5 | 难 14.8 | 拦截：名单 | `KirinDaughterPosillaMainPanel` |
| 339 | 混沌 天蛇太祖 | 2018 | 混沌天蛇太祖 | 5 | 难 14.9 |  | `ChaosTianSheTiaZhuMainPanel` |
| 340 | 艾辛格斯超进化 | 2019 | 暗战·艾辛格斯 | 5 | 难 15.3 | 拦截：名单 | `AiXinGeSiEvoMainPanel` |
| 341 | 盖亚封王 | 2016 | 王·盖亚 | 5 | 难 15.6 | 有排名 | `GaiyaBeKingMainPanel` |
| 342 | 逆势麒麟超进化 | 2018 | 恐魇·逆势麒麟 | 5 | 难 15.8 |  | `ContrarianKirinEvoMainPanel` |
| 343 | 夜刃完全体 | 2017 | 冥王·夜刃绝 | 5 | 难 15.9 |  | `YeRenCompleteMainPanel` |
| 344 | 圣魂迈尔斯超进化 | 2017 | 圣灵之魂迈尔斯 | 5 | 难 16 |  | `ShenghunMaiersiEvoMainPanel` |
| 345 | 毁灭魔神超进化 | 2019 | 屠戮·毁灭魔神 | 5 | 难 16.6 | 拦截：名单 | `DevilOfDestructionSuperEvolutionMainPanel` |
| 346 | 混沌埃兰 | 2017 | 混沌埃兰 | 5 | 难 16.6 |  | `HunDunAiLanMainPanel` |
| 347 | 卡修斯封王 | 2016 | 王·卡修斯 | 5 | 难 17.4 |  | `BeKingofCassiusPanel` |
| 348 | 机械精灵王 | 2017 | 马尔修斯 | 5 | 难 17.6 |  | `MachineELFKINGMainPanel` |
| 349 | 咤克斯超进化放送 | 2016 | 魔王·咤克斯 | 5 | 难 17.6 | 有排名 | `ZhakesiSuperEvoMainPanel` |
| 350 | 墨影星魂 | 2019 | 墨影星魂 | 5 | 难 18.4 | 拦截：名单 | `InkShadowStarSoulMainPanel` |
| 351 | 混沌魔使超进化 | 2017 | 混沌魔尊 | 5 | 难 18.8 |  | `HundunmoshiEvoMainPanel` |
| 352 | 精灵王雷伊 | 2016 | 王·雷伊 | 5 | 难 19.2 | 有排名 | `ElectricalKingPanel` |
| 353 | 伊诺美丽 | 2017 | 伊诺美丽 | 5 | 难 19.5 | 拦截：名单 | `YinuomeiEvoMainPanel` |
| 354 | 公主节活动A | 2019 | 时分公主 | 5 | 难 21.1 | 拦截：名单 | `PrincessFestivalWelfareActivityCollectPanel` |
| 355 | 镇世龙威！龙系精灵王乔特鲁德 | 2016 | 王之哈莫 | 5 | 难 21.3 | 拦截：名单 | `DragonKingGertrudePanel` |
| 356 | 斗皇完全体 | 2017 | 雷焰斗皇 | 5 | 难 21.4 |  | `FightingEmperorCompleteMainPanel` |
| 357 | 白虎完全体 | 2017 | 圣尊啸傲·白虎 | 5 | 难 21.6 | 有排名 | `WhiteTigerCompMainPanel` |
| 358 | 冰暗影精灵王 | 2017 | 柯尔霍德 | 5 | 难 25.9 | 拦截：时间 10 | `IceShadowKingMainPanel` |
| 359 | 精灵王合体电火 | 2017 | 格劳恩斯 | 5 | 难 42.5 |  | `FireAndElectricityPetMainPanel` |
| 360 | 墨染余香 霞姿月韵 | 2024 | 墨韵 | 4 | 易 1.8 | 拦截：名单；复用过 | `VIPDiscountByArticle20241108MainPanel` |
| 361 | 轮盘星启 光耀天魂 | 2024 | 星辰万象·天启星魂 | 4 | 易 2.1 | 拦截：名单；复用过 | `TianQiXingHunEvoMainPanel` |
| 362 | 贝利亚奥特曼输出 | 2024 | 贝利亚奥特曼 | 4 | 易 3.1 | 拦截：名单；复用过 | `AoTeMan_BeiLiYaMainPanel` |
| 363 | 全民助力精灵-招财 | 2024 | 招财 | 4 | 易 4.1 | 拦截：名单；复用过；有排名 | `HelpingGodPetZhaoCaiMianPanel` |
| 364 | 全民助力精灵 | 2025 | 紫幽 | 4 | 易 4.1 | 拦截：名单；复用过；有排名 | `HelpingGodPetZiYouMianPanel` |
| 365 | 拉斯塔特 | 2019 | 拉斯塔特 | 4 | 中 8.5 | 拦截：时间 151；复用过 | `LaSiTaYaMainPanel` |
<!-- 清单结束 -->
