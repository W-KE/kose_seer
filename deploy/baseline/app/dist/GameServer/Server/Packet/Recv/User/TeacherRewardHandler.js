"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TeacherRewardHandler = void 0;
const decorators_1 = require("../../../../../shared/decorators");
const CommandID_1 = require("../../../../../shared/protocol/CommandID");
const PacketTeacherReward_1 = require("../../Send/User/PacketTeacherReward");
/**
 * [CMD: 3008 TEACHERREWARD_COMPLETE] 通过考核后，在总教官雷蒙处选“我是来领取奖励的”
 * 还没有收学员的功能，所以只回毕业学员数，不发奖励；客户端据此提示“你还没有培养出一个赛尔精英,加油”。
 */
let TeacherRewardHandler = class TeacherRewardHandler {
    async Handle(session, _head, _body) {
        const player = session.Player;
        if (!player)
            return;
        await player.SendPacket(new PacketTeacherReward_1.PacketTeacherReward(player.Data.graduationCount || 0, []));
    }
};
exports.TeacherRewardHandler = TeacherRewardHandler;
exports.TeacherRewardHandler = TeacherRewardHandler = __decorate([
    (0, decorators_1.Opcode)(CommandID_1.CommandID.TEACHERREWARD_COMPLETE, decorators_1.InjectType.NONE)
], TeacherRewardHandler);
//# sourceMappingURL=TeacherRewardHandler.js.map