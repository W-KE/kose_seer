'use strict';
// 先手刚加的能力等级被后手清掉时，回合包要同时带上「先手出招后」和「回合结束」两份等级，客户端才能按顺序播放。
// 用法: node scripts/test-battle-stages.cjs <带 dist/config/node_modules 的 app 目录>
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { parseSwf } = require('./lib/swf-compile.cjs');
const root = path.resolve(process.argv[2]);
process.chdir(root);
const load = file => require(path.join(root, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger, LogLevel } = load('shared/utils/Logger');
Logger.SetMinLevel(LogLevel.Error);
const { ConfigLoader } = load('shared/config/ConfigLoader');
const { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { ConfigKeys, ConfigPaths, ConfigType } = load('shared/config/ConfigDefinitions');
const { SkillEffectsConfig } = load('shared/config/game/SkillEffectsConfig');
const { GameConfig } = load('shared/config/game/GameConfig');
const { BattleInitService } = load('GameServer/Game/Battle/services/BattleInitService');
const { BattleTurnService } = load('GameServer/Game/Battle/services/BattleTurnService');
const { BattleTurnExecutor } = load('GameServer/Game/Battle/BattleTurnExecutor');
const { BattleManager } = load('GameServer/Game/Battle/BattleManager');
const { BattleEffectIntegration } = load('GameServer/Game/Battle/BattleEffectIntegration');
const { BattleType } = load('shared/models/BattleModel');
const { PacketNoteUseSkill } = load('GameServer/Server/Packet/Send/Battle/PacketNoteUseSkill');

const init = new BattleInitService({ Uid: 1 }), service = new BattleTurnService();
const results = [], ok = name => results.push(name);
const SCRATCH = 10006, GROWL = 20002, PLAYER = 10, FOE = 4;
const BOOST = 20010, CLEAR = 20300; // 剑舞（攻击 +2）、时空感应（清除对方的能力提升，必中）

function pet(id, moves, speed) {
  const cfg = GameConfig.GetPetById(id);
  return Object.assign(init.BuildBattlePet(id, cfg.DefName, 100, 1000, 1000, 300, 300, 300, 300, speed, cfg.Type || 0, moves, 1700000000 + id, 0), { hp: 1000, maxHp: 1000 });
}
async function round(mine, foe, { playerFast = true } = {}) {
  const b = { userId: 1, player: pet(PLAYER, [mine], playerFast ? 999 : 10), enemy: pet(FOE, [foe], playerFast ? 10 : 999), turn: 1, isOver: false, startTime: 0, roundCount: 0, battleType: BattleType.PVE, skills: new Map() };
  await init.TriggerPassiveAbilities(b.player, b.enemy);
  BattleEffectIntegration.OnBattleStart(b);
  for (const id of [mine, foe]) service.LoadSkillConfig(id, b.skills);
  const random = Math.random; Math.random = () => 0.5;
  let result; try { result = BattleTurnExecutor.ExecuteTurn(b, mine, foe, b.skills); } finally { Math.random = random; }
  const pair = BattleManager.prototype.BuildAttackValuePair.call({ _currentBattle: b }, result, 1, 0);
  return { b, result, pair };
}
const levels = p => [...(p.battleLevels || p.battleLv)];
const packet = ({ pair, result }, protocol) => new PacketNoteUseSkill(pair.firstAttack, pair.secondAttack, protocol, result.firstActionBattleLv).serialize();

(async () => {
  ConfigLoader.Instance._configDir = path.join(root, 'config');
  ConfigLoader.Instance.Reload();
  for (const key of [ConfigKeys.PET_CONFIG, ConfigKeys.SKILL_CONFIG]) ConfigRegistry.Instance.Register(key, ConfigPaths[key], ConfigType.XML);
  for (const key of [ConfigKeys.NATURES_CONFIG, ConfigKeys.BOSS_ABILITIES, ConfigKeys.PET_ABILITIES, ConfigKeys.ELEMENTS_CONFIG, ConfigKeys.SKILL_EFFECTS_V2]) if (key) ConfigRegistry.Instance.Register(key, ConfigPaths[key], ConfigType.JSON);
  await ConfigRegistry.Instance.Initialize();
  await SkillEffectsConfig.Instance.Load();

  for (const playerFast of [true, false]) {
    const r = await round(playerFast ? BOOST : CLEAR, playerFast ? CLEAR : BOOST, { playerFast });
    const [first, second] = r.result.firstActionBattleLv, booster = playerFast ? r.b.player : r.b.enemy;
    assert.ok(first.some(v => v > 0), '先手出招后有强化');
    assert.deepEqual(second, [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(levels(booster), [0, 0, 0, 0, 0, 0], '回合结束时已被清掉');
    const bytes = packet(r, 'kose'), plain = new PacketNoteUseSkill(r.pair.firstAttack, r.pair.secondAttack, 'kose').serialize();
    assert.equal(bytes.length, plain.length + 13);
    assert.ok(bytes.subarray(0, plain.length).equals(plain), '原有字段不变');
    const tail = bytes.subarray(-13);
    assert.equal(tail[0], 1);
    assert.deepEqual(Array.from({ length: 12 }, (_, i) => tail.readInt8(1 + i)), [...first, ...second]);
  }
  ok('A boost cleared by the slower side is kept for playback, whoever moves first');

  {
    const r = await round(BOOST, GROWL);
    const [mine] = r.result.firstActionBattleLv, end = levels(r.b.player);
    assert.equal(end[0], mine[0] - 1, '后手降一级攻击');
    const finalLevels = r.pair.firstAttack.battleLv ?? r.pair.firstAttack._battleLv;
    assert.deepEqual([...finalLevels], end, '先手条目里是回合结束后的等级');
  }
  ok('The attack entry carries the levels at the end of the round');

  {
    const r = await round(SCRATCH, GROWL);
    assert.deepEqual(r.result.firstActionBattleLv, [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]]);
    const other = packet(r, 'xin-20261013');
    assert.ok(other.equals(new PacketNoteUseSkill(r.pair.firstAttack, r.pair.secondAttack, 'xin-20261013').serialize()));
  }
  ok('Other client protocols get the old packet');

  {
    const overlay = path.join(root, '../client/overlay');
    const has = (file, tag, text) => {
      const found = parseSwf(fs.readFileSync(path.join(overlay, file))).tags.filter(t => t.name === tag);
      assert.equal(found.length, 1, tag);
      assert.ok(found[0].payload.includes(Buffer.from(text)), `${tag} 缺少 ${text}`);
    };
    has('dll/NieoCore.swf', 'com/robot/core/info/fightInfo/attack/AttackValue', 'actionBattleLv');
    has('dll/NieoCore.swf', 'com/robot/core/info/fightInfo/attack/UseSkillInfo', 'readBattleLv');
    has('dll/NieoCore.swf', 'com/robot/core/cmd/nono/FollowCmdListener', 'showNono');
    has('dll/NieoCore.swf', 'com/robot/app/petbag/ui/PetDataPanel', '种族值');
    has('resource/module/PetFightDLL.swf', 'com/robot/petFightModule/PetFightMsgManager', 'actionBattleLv');
    has('resource/module/PetFightDLL.swf', 'com/robot/petFightModule/view/BaseFighterPropView', 'removeTraitEffects');
  }
  ok('The client files carry the matching code');
  console.log(`PASS ${results.length}\n${results.map(r => '  - ' + r).join('\n')}`);
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
