<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <!-- 台账检索：输入框只是草稿，按下「查询」才换结果，避免边填边改掉正在办理的原单。 -->
    <form class="filter-bar" @submit.prevent="submitQuery">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="workbench-body">
      <!-- 桌面：从台账选中原单；窄屏：同样的记录改用卡片，确认入口固定在内容左缘。 -->
      <div v-if="!isNarrow" class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th v-for="column in meta.fields" :key="column">{{ column }}</th>
              <th>当前状态</th>
              <th>可执行动作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="String(row.id)"
              :data-testid="`row-${row.id}`"
              :data-status="String(row.status)"
              :data-selected="String(row.id) === String(selectedId) ? 'true' : 'false'"
              class="ledger-row"
              @click="selectRow(row)"
            >
              <td v-for="column in meta.fields" :key="column">
                <span :class="{ 'cell-note': column === '附注' }">{{ row[column] ?? '—' }}</span>
              </td>
              <td>{{ row.status }}</td>
              <td class="row-actions" @click.stop>
                <button
                  v-for="action in meta.actions"
                  :key="action"
                  class="link"
                  type="button"
                  :data-testid="`action-${row.id}-${action}`"
                  @click="runAction(action, row)"
                >
                  {{ action }}
                </button>
              </td>
            </tr>
            <tr v-if="!rows.length">
              <td :colspan="meta.fields.length + 2" class="empty-state">
                暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else class="record-list" data-testid="record-list">
        <article
          v-for="row in rows"
          :key="String(row.id)"
          class="record-card"
          :data-testid="`row-${row.id}`"
          :data-status="String(row.status)"
          :data-selected="String(row.id) === String(selectedId) ? 'true' : 'false'"
          @click="selectRow(row)"
        >
          <div class="record-card-head">
            <strong>{{ row[meta.fields[0]] ?? '—' }}</strong>
            <span class="record-code">{{ row['登记编号'] ?? `#${row.id}` }}</span>
            <span class="record-status">{{ row.status }}</span>
          </div>
          <p class="record-note">{{ row['附注'] ?? '—' }}</p>
          <div class="record-card-actions" @click.stop>
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
          </div>
        </article>
        <p v-if="!rows.length" class="empty-state">
          暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
        </p>
      </div>

      <!-- 两页共用同一套核对操作：原单字段、完整附注与动作都绑定当前选中的原单编号。 -->
      <aside v-if="selectedRow" class="record-detail" data-testid="record-detail">
        <header class="record-detail-head">
          <div>
            <h3>核对原单</h3>
            <p class="record-detail-sub">
              {{ meta.entity }} · 行号 {{ selectedRow.id }}
              <template v-if="selectedRow['登记编号']"> · 登记编号 {{ selectedRow['登记编号'] }}</template>
            </p>
          </div>
          <span class="record-status">{{ selectedRow.status }}</span>
        </header>

        <dl class="record-fields">
          <div v-for="field in meta.fields" :key="field" :class="{ 'detail-note': field === '附注' }">
            <dt>{{ field }}</dt>
            <dd :data-testid="field === '附注' ? 'record-note' : undefined">{{ selectedRow[field] ?? '—' }}</dd>
          </div>
        </dl>

        <div class="record-actions" data-testid="check-actions">
          <button
            v-for="action in meta.actions"
            :key="action"
            class="btn"
            type="button"
            :data-testid="`record-action-${selectedRow.id}-${action}`"
            @click="runAction(action, selectedRow)"
          >
            {{ action }}
          </button>
        </div>
      </aside>
    </div>

    <p v-if="actionReceipt" class="action-receipt" data-testid="action-result">{{ actionReceipt }}</p>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const actionReceipt = ref('')

// filters 是输入框里的草稿；appliedFilters 只在按下「查询」时更新。
// 办理动作与刷新列表都读取 appliedFilters，未提交的输入不会挪动正在办理的原单。
const filters = ref<Record<string, string>>({})
const appliedFilters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

const selectedId = ref<string | null>(null)
const selectedRow = computed(
  () => rows.value.find((row) => String(row.id) === String(selectedId.value)) ?? null,
)
const selectionKey = `pipeline-patrol:selected:${meta.key}`
const isNarrow = ref(false)
let mediaQuery: MediaQueryList | null = null

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function syncLayout() {
  isNarrow.value = mediaQuery?.matches ?? false
}

onMounted(() => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(max-width: 720px)')
    syncLayout()
    mediaQuery.addEventListener('change', syncLayout)
  }
  restoreSelection()
  void reload()
})

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', syncLayout)
})

// 桌面从台账选中原单时把编号存进本标签页的 sessionStorage；
// 同一标签页换到另一模块再回来时按编号恢复，缩到窄屏也不会丢掉正在办理的原单。
// 刷新页面则回到台账首行，普通查找与确认保持原有行为。
function restoreSelection() {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  const saved = window.sessionStorage.getItem(selectionKey)
  if (saved) selectedId.value = saved
}

function selectRow(row: EntryRow) {
  selectedId.value = String(row.id)
  persistSelection()
}

function persistSelection() {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  if (selectedId.value === null) {
    window.sessionStorage.removeItem(selectionKey)
  } else {
    window.sessionStorage.setItem(selectionKey, selectedId.value)
  }
}

function receiptFor(row: EntryRow, action: string, message: string) {
  const code = String(row['登记编号'] ?? '').trim() || `行号 ${row.id}`
  return `${code} · ${action}：${message}`
}

function submitQuery() {
  appliedFilters.value = { ...filters.value }
  void reload()
}

function resetFilters() {
  filters.value = {}
  appliedFilters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, appliedFilters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    actionReceipt.value = receiptFor(row, action, result.message)
    selectedId.value = String(row.id)
    persistSelection()
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, appliedFilters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    const stillVisible = payload.items.some((row) => String(row.id) === String(selectedId.value))
    if (!stillVisible) {
      selectedId.value = payload.items.length ? String(payload.items[0].id) : null
    }
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}
</script>
