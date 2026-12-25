import request from '@/utils/request'

// 辅助函数：提取响应数据
const extractData = async (promise: Promise<any>) => {
  const response = await promise
  return response.data
}

export const gmApi = {
  // ==================== 认证相关 ====================
  
  // 登录
  login(email: string, password: string) {
    return extractData(request.post('/api/auth/login', { email, password }))
  },

  // 登出
  logout() {
    return extractData(request.post('/api/auth/logout'))
  },

  // 获取当前用户信息
  getCurrentUser() {
    return extractData(request.get('/api/auth/current'))
  },

  // 获取白名单列表
  getWhitelist() {
    return extractData(request.get('/api/auth/whitelist'))
  },

  // 添加白名单
  addToWhitelist(userId: number) {
    return extractData(request.post('/api/auth/whitelist', { userId }))
  },

  // 移除白名单
  removeFromWhitelist(userId: number) {
    return extractData(request.delete('/api/auth/whitelist', { data: { userId } }))
  },

  // ==================== 玩家管理 ====================
  
  // 获取玩家列表
  getPlayers(params: { page: number; limit: number; search?: string; onlineOnly?: boolean }) {
    return extractData(request.get('/api/players', { params }))
  },

  // 获取玩家详情
  getPlayerDetail(uid: number) {
    return extractData(request.get(`/api/players/${uid}`))
  },

  // 修改玩家数据
  updatePlayer(uid: number, field: string, value: any) {
    return extractData(request.patch(`/api/players/${uid}`, { field, value }))
  },

  // 修改账号信息（邮箱、密码）
  updateAccount(uid: number, email?: string, password?: string) {
    return extractData(request.patch(`/api/players/${uid}/account`, { email, password }))
  },

  // 封禁/解封玩家
  banPlayer(uid: number, banType: number, reason?: string) {
    return extractData(request.post(`/api/players/${uid}/ban`, { banType, reason }))
  },

  // 踢出玩家
  kickPlayer(uid: number, reason?: string) {
    return extractData(request.post(`/api/players/${uid}/kick`, { reason }))
  },

  // 邀请码
  getInvites() {
    return extractData(request.get('/api/invites'))
  },
  createInvite(days: number, note: string) {
    return extractData(request.post('/api/invites', { days, note }))
  },
  revokeInvite(id: number) {
    return extractData(request.delete(`/api/invites/${id}`))
  },

  // 发送物品
  giveItem(uid: number, itemId: number, count: number) {
    return extractData(request.post(`/api/items/${uid}`, { itemId, count }))
  },

  // 发送精灵
  givePet(uid: number, petId: number, level: number, customStats?: Record<string, any>) {
    return extractData(request.post(`/api/pets/${uid}`, { petId, level, customStats }))
  },

  // 删除精灵
  removePet(uid: number, catchTime: number) {
    return extractData(request.delete(`/api/pets/${uid}`, { data: { catchTime } }))
  },

  // 更新精灵数据
  updatePet(data: { uid: number; catchTime: number; [field: string]: any }) {
    return extractData(request.patch(`/api/pets/${data.uid}`, data))
  },

  // ==================== 服务器管理 ====================

  // 获取服务器状态
  getServerStatus() {
    return extractData(request.get('/api/server/status'))
  },

  // ==================== 日志查询 ====================

  // 获取操作日志
  getLogs(params: { page: number; limit: number; type?: string; uid?: number }) {
    return extractData(request.get('/api/logs', { params }))
  }
}
