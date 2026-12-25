import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录', noAuth: true }
  },
  {
    path: '/',
    redirect: '/gm/players'
  },
  {
    path: '/gm',
    component: () => import('@/layouts/MainLayout.vue'),
    children: [
      {
        path: 'players',
        name: 'Players',
        component: () => import('@/views/gm/Players.vue'),
        meta: { title: '玩家管理' }
      },
      {
        path: 'invites',
        name: 'Invites',
        component: () => import('@/views/gm/Invites.vue'),
        meta: { title: '邀请码' }
      },
      {
        path: 'server',
        name: 'Server',
        component: () => import('@/views/gm/Server.vue'),
        meta: { title: '服务器管理' }
      },
      {
        path: 'logs',
        name: 'Logs',
        component: () => import('@/views/gm/Logs.vue'),
        meta: { title: '操作日志' }
      }
    ]
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// 路由守卫：没有登录或登录过期就去登录页
router.beforeEach(async (to) => {
  if (to.meta.noAuth) return true
  if (localStorage.getItem('gm_token')) {
    try {
      const { gmApi } = await import('@/api/gm')
      if (((await gmApi.getCurrentUser()) as any).success) return true
    } catch {
      // 过期或失效，下面清掉重新登录
    }
    localStorage.removeItem('gm_token')
  }
  return '/login'
})

export default router
