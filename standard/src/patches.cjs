'use strict';
/** 发送时现改的客户端文件：地址 → 改法。补的场景图标归档里没有，用 ConfigFix.ALIASES 指定的图来改。归档里的原文件不动。 */
const MapFix = require('./map-fix.cjs'), EvolveFix = require('./evolve-fix.cjs'), NewcomerFix = require('./newcomer-fix.cjs'), ConfigFix = require('./config-fix.cjs'), RedoFix = require('./redo-fix.cjs'), IconFix = require('./icon-fix.cjs'), FightFix = require('./fight-fix.cjs'), GateFix = require('./gate-fix.cjs'), GearSources = require('./gear-sources.cjs');
const PATCHES = {
  [MapFix.FILE]: MapFix.fix,
  [EvolveFix.FILE]: raw => GearSources.library(GateFix.maps(GateFix.panels(NewcomerFix.fix(EvolveFix.fix(raw))))),
  '/dll/RobotAppDLL.swf': GateFix.scenes,
  [FightFix.FILE]: FightFix.fix,
  [GearSources.CONFIG]: GearSources.config,
  [ConfigFix.FILE]: raw => GateFix.times(ConfigFix.fix(raw)),
  ...Object.fromEntries([...RedoFix.FILES.map(f => [f, RedoFix.fix]), ...Object.keys(ConfigFix.ALIASES).map(f => [f, IconFix.fix])]),
};
/** 这个地址实际读归档里的哪个文件。 */
const source = f => ConfigFix.ALIASES[f] || f;
module.exports = { PATCHES, source };
