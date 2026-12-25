import { defineStore } from 'pinia'
import { ref } from 'vue'
import { configApi } from '@/api/config'

export const useConfigStore = defineStore('config', () => {
  const petNames = ref<Record<number, string>>({})
  const itemNames = ref<Record<number, string>>({})
  const taskNames = ref<Record<number, string>>({})
  const skillNames = ref<Record<number, string>>({})

  // 获取精灵名字映射
  const fetchPetNames = async () => {
    if (Object.keys(petNames.value).length > 0) return petNames.value
    
    const res = await configApi.getPetNames() as any
    const data = res.data || res
    petNames.value = data
    return data
  }

  // 获取物品名字映射
  const fetchItemNames = async () => {
    if (Object.keys(itemNames.value).length > 0) return itemNames.value
    
    const res = await configApi.getItemNames() as any
    const data = res.data || res
    itemNames.value = data
    return data
  }

  // 获取任务名字映射
  const fetchTaskNames = async () => {
    if (Object.keys(taskNames.value).length > 0) return taskNames.value
    
    const res = await configApi.getTaskNames() as any
    const data = res.data || res
    taskNames.value = data
    return data
  }

  // 获取技能名字映射
  const fetchSkillNames = async () => {
    if (Object.keys(skillNames.value).length > 0) return skillNames.value
    
    const res = await configApi.getSkillNames() as any
    const data = res.data || res
    skillNames.value = data
    return data
  }

  // 检查健康状态
  const checkHealth = async () => {
    const res = await configApi.checkHealth() as any
    return res.data || res
  }

  return {
    petNames,
    itemNames,
    taskNames,
    skillNames,
    fetchPetNames,
    fetchItemNames,
    fetchTaskNames,
    fetchSkillNames,
    checkHealth
  }
})
