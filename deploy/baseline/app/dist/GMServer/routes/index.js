"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.apiRouter = void 0;
const express_1 = require("express");
const auth_1 = __importDefault(require("./auth"));
const player_1 = require("./player");
const item_1 = require("./item");
const pet_1 = require("./pet");
const currency_1 = require("./currency");
const server_1 = require("./server");
const log_1 = require("./log");
const config_1 = require("./config");
const reload_1 = require("./reload");
const ability_1 = require("./ability");
const auth_2 = require("../middleware/auth");
exports.apiRouter = (0, express_1.Router)();
// 认证路由（无需认证）
exports.apiRouter.use('/auth', auth_1.default);
// 以下路由都要登录，并且在管理员白名单里（gm 或 * 权限）
exports.apiRouter.use(auth_2.authMiddleware);
exports.apiRouter.use((0, auth_2.whitelistMiddleware)('gm'));
// 玩家管理
exports.apiRouter.use('/players', player_1.playerRouter);
// 物品管理
exports.apiRouter.use('/items', item_1.itemRouter);
// 精灵管理
exports.apiRouter.use('/pets', pet_1.petRouter);
// 精灵特性管理
exports.apiRouter.use('/abilities', ability_1.abilityRouter);
// 货币管理
exports.apiRouter.use('/currency', currency_1.currencyRouter);
// 服务器管理
exports.apiRouter.use('/server', server_1.serverRouter);
// 日志管理
exports.apiRouter.use('/logs', log_1.logRouter);
// 配置管理（需要白名单）
exports.apiRouter.use('/config', (0, auth_2.whitelistMiddleware)('config'), config_1.configRouter);
// 配置重载（需要白名单）
exports.apiRouter.use('/reload', (0, auth_2.whitelistMiddleware)('config'), reload_1.reloadRouter);
// API 文档
exports.apiRouter.get('/docs', (req, res) => {
    res.json({
        name: 'KOSE GM Server API',
        version: '2.0.0',
        description: '模块化 GM 管理 API',
        modules: {
            players: {
                description: '玩家管理',
                endpoints: {
                    'GET /api/players': '获取玩家列表',
                    'GET /api/players/:uid': '获取玩家详情',
                    'PATCH /api/players/:uid': '修改玩家数据',
                    'POST /api/players/:uid/ban': '封禁/解封玩家',
                    'POST /api/players/:uid/kick': '踢出玩家'
                }
            },
            items: {
                description: '物品管理',
                endpoints: {
                    'GET /api/items/:uid': '获取玩家物品列表',
                    'POST /api/items/:uid': '发送物品',
                    'POST /api/items/:uid/batch': '批量发送物品',
                    'DELETE /api/items/:uid': '删除物品'
                }
            },
            pets: {
                description: '精灵管理',
                endpoints: {
                    'GET /api/pets/:uid': '获取玩家精灵列表',
                    'POST /api/pets/:uid': '发送精灵',
                    'PATCH /api/pets/:uid': '修改精灵属性',
                    'DELETE /api/pets/:uid': '删除精灵'
                }
            },
            currency: {
                description: '货币管理',
                endpoints: {
                    'GET /api/currency/:uid': '获取玩家货币信息',
                    'PATCH /api/currency/:uid/coins': '修改金币（增减）',
                    'PUT /api/currency/:uid/coins': '设置金币（直接设置）'
                }
            },
            server: {
                description: '服务器管理',
                endpoints: {
                    'GET /api/server/status': '获取服务器状态',
                    'POST /api/server/announcement': '全服公告',
                    'GET /api/server/online': '获取在线玩家',
                    'POST /api/server/maintenance': '维护模式'
                }
            },
            logs: {
                description: '日志管理',
                endpoints: {
                    'GET /api/logs': '获取操作日志',
                    'POST /api/logs': '记录操作日志'
                }
            },
            config: {
                description: '配置管理',
                endpoints: {
                    'GET /api/config/metadata': '获取配置元数据',
                    'GET /api/config/:type': '获取配置数据',
                    'POST /api/config/:type': '保存配置',
                    'POST /api/config/:type/reload': '重载配置',
                    'GET /api/config/options/:type': '获取下拉选项'
                }
            },
            reload: {
                description: '配置重载',
                endpoints: {
                    'POST /api/reload/:type': '重载指定配置',
                    'POST /api/reload': '重载所有配置',
                    'GET /api/reload/status': '配置状态'
                }
            },
            abilities: {
                description: '精灵特性管理',
                endpoints: {
                    'GET /api/abilities': '获取所有可用特性列表',
                    'GET /api/abilities/:uid/:catchTime': '获取指定精灵的特性',
                    'POST /api/abilities/:uid': '设置精灵特性',
                    'DELETE /api/abilities/:uid': '清除精灵特性'
                }
            }
        }
    });
});
//# sourceMappingURL=index.js.map