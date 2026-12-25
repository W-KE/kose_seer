<template>
  <div class="invites-page">
    <div class="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      <div class="bg-gray-900 px-6 py-4 flex items-center justify-between">
        <h3 class="text-lg font-semibold text-white">邀请码</h3>
        <el-button type="primary" @click="openDialog">
          <el-icon class="mr-1"><Plus /></el-icon>
          生成邀请码
        </el-button>
      </div>
      <div class="p-6">
        <p class="text-sm text-gray-600 mb-4">注册要用邀请码，一次一码。邀请码只在生成时显示一次，丢了就作废重发。</p>
        <el-table :data="invites" border stripe v-loading="loading">
          <el-table-column prop="id" label="编号" width="80" />
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="STATES[row.state].type" size="small">{{ STATES[row.state].name }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="note" label="备注" min-width="140" />
          <el-table-column prop="usedBy" label="注册的账号" min-width="180" />
          <el-table-column label="生成时间" width="180">
            <template #default="{ row }">{{ time(row.created) }}</template>
          </el-table-column>
          <el-table-column label="到期时间" width="180">
            <template #default="{ row }">{{ time(row.expires) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.state === 'open'" size="small" type="danger" @click="revoke(row)">作废</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dialog" title="生成邀请码" width="520px">
      <template v-if="link">
        <p class="mb-3">把这个链接发给对方，打开就能注册：</p>
        <el-input :model-value="link" readonly type="textarea" :rows="3" @focus="selectAll" />
      </template>
      <el-form v-else label-width="80px" @submit.prevent="create">
        <el-form-item label="有效期">
          <el-input-number v-model="days" :min="1" :max="365" controls-position="right" />
          <span class="ml-2">天</span>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="note" maxlength="50" placeholder="给谁的，可不填" />
        </el-form-item>
      </el-form>
      <template #footer>
        <template v-if="link">
          <el-button @click="dialog = false">关闭</el-button>
          <el-button type="primary" @click="copy">复制链接</el-button>
        </template>
        <template v-else>
          <el-button @click="dialog = false">取消</el-button>
          <el-button type="primary" :loading="creating" @click="create">生成</el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { gmApi } from '@/api/gm'

const STATES: Record<string, { name: string; type: any }> = {
  open: { name: '可用', type: 'success' },
  used: { name: '已使用', type: 'info' },
  expired: { name: '已过期', type: 'warning' },
  revoked: { name: '已作废', type: 'danger' }
}

const invites = ref<any[]>([])
const loading = ref(false)
const dialog = ref(false)
const creating = ref(false)
const days = ref(7)
const note = ref('')
const link = ref('')

const time = (seconds: number) => new Date(seconds * 1000).toLocaleString('zh-CN')

const load = async () => {
  loading.value = true
  try {
    invites.value = ((await gmApi.getInvites()) as any).data
  } catch {
    // 接口已经提示过原因
  } finally {
    loading.value = false
  }
}

const openDialog = () => {
  days.value = 7
  note.value = ''
  link.value = ''
  dialog.value = true
}

const create = async () => {
  creating.value = true
  try {
    const res = (await gmApi.createInvite(days.value, note.value)) as any
    link.value = `${location.origin}/register#invite=${res.data.code}`
    load()
  } catch {
    // 接口已经提示过原因
  } finally {
    creating.value = false
  }
}

const selectAll = (event: FocusEvent) => (event.target as HTMLTextAreaElement).select()

// 局域网地址不是 https，浏览器不给用剪贴板接口，退回老办法
const copy = async () => {
  try {
    await navigator.clipboard.writeText(link.value)
  } catch {
    const box = document.createElement('textarea')
    box.value = link.value
    document.body.append(box)
    box.select()
    const done = document.execCommand('copy')
    box.remove()
    if (!done) {
      ElMessage.warning('没能自动复制，请手动选中复制')
      return
    }
  }
  ElMessage.success('已复制')
}

const revoke = async (row: any) => {
  try {
    await ElMessageBox.confirm('作废后这个邀请码不能再用来注册。', '作废邀请码', { type: 'warning' })
    await gmApi.revokeInvite(row.id)
    ElMessage.success('已作废')
    load()
  } catch {
    // 取消，或接口已经提示过原因
  }
}

onMounted(load)
</script>
