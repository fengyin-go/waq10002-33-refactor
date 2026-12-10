import type { EntryRow } from '@/data/types'

export const MODULE = 'turnover'
export const ENTITY = '班组交接'
export const NAME = '班组交接'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["交班人员", "接班人员", "交接地点", "登记编号", "负责人", "生效版本", "附注", "转交回执", "未办事项"]
export const REQUIRED_FIELDS = ["交班人员", "接班人员", "交接地点"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

/** 交接单上圈定的评估编号，例如 COR-N17 / COR-S18。 */
const CIRCLED_CODE_PATTERN = /COR-[A-Z0-9]+/gi

const INTERNAL_FIELDS = new Set(['id', 'status', 'pending', 'abnormal'])

export type CircledAssessment = {
  code: string
  checked: boolean
  exists: boolean
  owner: string
}

function textCodes(text: string): string[] {
  const codes = text.match(CIRCLED_CODE_PATTERN) ?? []
  return codes.map((code) => code.toUpperCase())
}

function uniqueCodes(codes: string[]): string[] {
  return [...new Set(codes)]
}

/**
 * 交接单把需要承接的评估编号写在自身字段里（通常是附注）。
 * 从全部文本字段里提取编号，后续无论编号写进哪一栏都能识别。
 */
export function circledCodes(row: EntryRow): string[] {
  return uniqueCodes(
    Object.entries(row)
      .filter(([key]) => !INTERNAL_FIELDS.has(key))
      .flatMap(([, value]) => (typeof value === 'string' ? textCodes(value) : [])),
  )
}

function ownerOf(matches: EntryRow[]): string {
  const match = matches.find((item) => item.status === '已确认') ?? matches[0]
  if (!match) return ''
  return String(match['跟进人'] ?? match['负责人'] ?? '').trim()
}

/** 把圈定编号映射到腐蚀评估台账里的实际记录与核对状态。 */
export function assessCircled(row: EntryRow, corrosionRows: EntryRow[]): CircledAssessment[] {
  return circledCodes(row).map((code) => {
    const matches = corrosionRows.filter(
      (item) => String(item['登记编号'] ?? '').trim().toUpperCase() === code,
    )
    return {
      code,
      checked: matches.some((item) => item.status === '已确认'),
      exists: matches.length > 0,
      owner: ownerOf(matches),
    }
  })
}

export type HandoffOutcome = {
  status: string
  fields: Record<string, string>
  message: string
}

/**
 * 班组交接的确认动作：承接当班已经核对过的评估。
 * - 还有未核对评估时，把本次实际转交的编号与未办事项写进原交接单，交接单保持待确认；
 * - 所有评估都已核对且此前没有转交记录时，本次没有转交回执，交接单仍待确认；
 * - 已经有了转交回执时只补记尚未转交的编号，重复提交不会重复记录。
 */
export function applyHandoff(
  row: EntryRow,
  corrosionRows: EntryRow[],
): HandoffOutcome | null {
  const assessments = assessCircled(row, corrosionRows)
  if (!assessments.length) return null

  const previousReceipt = uniqueCodes(textCodes(String(row['转交回执'] ?? '')))
  const checked = assessments.filter((item) => item.checked).map((item) => item.code)
  const unfinished = assessments.filter((item) => !item.checked)
  const newlyTransferred = checked.filter((code) => !previousReceipt.includes(code))

  let receipt = previousReceipt
  let unfinishedText = ''
  let message = ''

  const roundedStatusCode = '待确认'

  if (unfinished.length > 0) {
    receipt = uniqueCodes([...previousReceipt, ...newlyTransferred])
    unfinishedText = unfinished
      .map((item) => (item.owner ? `${item.code}（跟进人：${item.owner}）` : item.code))
      .join('、')
    message = newlyTransferred.length
      ? `班组交接已转交：${newlyTransferred.join('、')}；转交回执：${receipt.join('、')}；未办事项：${unfinishedText}；交接单仍待确认`
      : `本次没有新的转交；未办事项：${unfinishedText}；交接单仍待确认`
  } else if (previousReceipt.length > 0) {
    // 已经有了转交回执：补核完成后只追加尚未转交的评估，重复提交换回同一份回执。
    receipt = uniqueCodes([...previousReceipt, ...newlyTransferred])
    message = newlyTransferred.length
      ? `班组交接已转交：${newlyTransferred.join('、')}；转交回执：${receipt.join('、')}`
      : `本次没有新的转交；转交回执：${receipt.join('、')}`
  } else {
    // 整单在第一次办理时已经等齐：本次没有转交回执，交接单仍待确认。
    receipt = []
    message = '本次没有转交回执；交接单仍待确认'
  }

  return {
    status: unfinished.length > 0 || receipt.length === 0 ? roundedStatusCode : '已确认',
    fields: {
      '转交回执': receipt.join('、'),
      '未办事项': unfinishedText,
    },
    message,
  }
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
