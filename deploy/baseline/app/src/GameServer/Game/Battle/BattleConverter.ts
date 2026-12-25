import { IBattlePet, IAttackResult, BattleStatus } from '../../../shared/models/BattleModel';
import { SimplePetInfoProto } from '../../../shared/proto/common/SimplePetInfoProto';
import { FightPetInfoProto } from '../../../shared/proto/common/FightPetInfoProto';
import { AttackValueProto } from '../../../shared/proto/common/AttackValueProto';

/**
 * 战斗数据转换器
 * 负责将战斗数据模型转换为 Proto
 */
export class BattleConverter {
  /**
   * 将 IBattlePet 转换为 SimplePetInfoProto
   * 用于 NOTE_READY_TO_FIGHT (2503)
   */
  public static ToSimplePetInfo(pet: IBattlePet): SimplePetInfoProto {
    // 获取技能PP（从skillPP数组或默认20）
    const skillsWithPP = pet.skills.map((id, index) => ({
      id,
      pp: pet.skillPP && pet.skillPP[index] !== undefined ? pet.skillPP[index] : 20
    }));

    return new SimplePetInfoProto()
      .setPetId(pet.id)
      .setLevel(pet.level)
      .setHP(pet.hp, pet.maxHp)
      .setSkills(skillsWithPP)
      .setCatchTime(pet.catchTime)
      .setCatchMap(301)  // 默认地图301
      .setCatchLevel(pet.level)  // 捕获等级（简化为当前等级）
      .setSkinID(pet.skinID || 0);  // 使用实际皮肤ID
  }

  /**
   * 将 IBattlePet 转换为 FightPetInfoProto
   * 用于 NOTE_START_FIGHT (2504)
   */
  public static ToFightPetInfo(pet: IBattlePet, userId: number, catchable: number): FightPetInfoProto {
    return new FightPetInfoProto()
      .setUserID(userId)
      .setPetID(pet.id)
      .setPetName(pet.name)
      .setCatchTime(pet.catchTime)
      .setHP(pet.hp, pet.maxHp)
      .setLevel(pet.level)
      .setCatchable(catchable)
      .setBattleLv(pet.battleLv);
  }

  /**
   * 将 IAttackResult 转换为 AttackValueProto
   * 用于 NOTE_USE_SKILL (2505)
   */
  public static ToAttackValue(
    attack: IAttackResult | undefined,
    defaultUserId: number,
    defaultHp: number,
    defaultMaxHp: number,
    defaultStatus: BattleStatus | undefined,
    defaultBattleLv: number[],
    petType: number,
    attackerPet?: IBattlePet  // 新增：攻击者精灵信息（用于填充skillList）
  ): AttackValueProto {
    const proto = new AttackValueProto();
    // 回合结束时的真实等级；攻击结果里的是出招当时的快照
    const finalBattleLv = attackerPet?.battleLevels || attackerPet?.battleLv;

    if (attack) {
      // 构建技能列表（如果有攻击者信息）
      const skillList: Array<{ id: number; pp: number }> = [];
      if (attackerPet) {
        for (let i = 0; i < attackerPet.skills.length; i++) {
          skillList.push({
            id: attackerPet.skills[i],
            pp: attackerPet.skillPP && attackerPet.skillPP[i] !== undefined ? attackerPet.skillPP[i] : 20
          });
        }
      }
      
      proto
        .setUserId(attack.userId)
        .setSkillId(attack.skillId)
        .setAtkTimes(attack.atkTimes)
        .setDamage(attack.damage)
        .setGainHP(attack.gainHp)  // 攻击者获得的HP（吸血等）
        .setRemainHp(attack.attackerRemainHp)  // 攻击者的剩余HP（客户端用于更新攻击者HP条）
        .setMaxHp(attack.attackerMaxHp)        // 攻击者的最大HP
        .setState(attack.missed || attack.blocked ? 1 : 0)
        .setSkillList(skillList)  // 填充技能列表
        .setIsCrit(attack.isCrit ? 1 : 0)
        .setStatus(attack.attackerStatus)
        .setBattleLv(finalBattleLv || attack.attackerBattleLv)
        .setPetType(petType);
    } else {
      // 空攻击占位符
      // 将单个状态转换为状态数组
      const statusArray = new Array(20).fill(0);
      if (defaultStatus !== undefined && defaultStatus !== BattleStatus.NONE) {
        statusArray[defaultStatus] = 1;
      }
      
      proto
        .setUserId(defaultUserId)
        .setSkillId(0)
        .setAtkTimes(0)
        .setDamage(0)
        .setGainHP(0)
        .setRemainHp(defaultHp)
        .setMaxHp(defaultMaxHp)
        .setState(0)
        .setIsCrit(0)
        .setStatus(statusArray)
        .setBattleLv(finalBattleLv || defaultBattleLv)
        .setPetType(petType);
    }

    return proto;
  }

  /**
   * 批量转换精灵列表为 SimplePetInfoProto 数组
   */
  public static ToSimplePetInfoList(pets: IBattlePet[]): SimplePetInfoProto[] {
    return pets.map(pet => this.ToSimplePetInfo(pet));
  }
}
