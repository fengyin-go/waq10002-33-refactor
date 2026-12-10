import { describe, it, expect, beforeEach } from 'vitest'
import { createEntry, listEntries, runAction } from '@/api/local-service'
import { resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'

function seedCorrosion(code: string, status: string, owner: string) {
  const result = createEntry('corrosion', {
    评估位置: code,
    腐蚀等级: '轻度',
    检测方法: '超声测厚',
    登记编号: code,
    负责人: owner,
    生效版本: 'v1',
    附注: `${code} 评估`,
  })
  expect(result.ok).toBe(true)
  const row = listEntries('corrosion').items.find((item) => item['登记编号'] === code)!
  if (status !== '草稿') {
    expect(runAction('corrosion', Number(row.id), '提交确认').ok).toBe(true)
  }
  if (status === '已确认') {
    expect(runAction('corrosion', Number(row.id), '确认记录').ok).toBe(true)
  }
  return row
}

function seedTurnover(note: string, owner: string) {
  const result = createEntry('turnover', {
    交班人员: '甲班',
    接班人员: '乙班',
    交接地点: '北段值班室',
    登记编号: 'TURN-N17',
    负责人: '甲班值班员',
    生效版本: 'v1',
    附注: note,
  })
  expect(result.ok).toBe(true)
  const row = listEntries('turnover').items.find((item) => item['登记编号'] === 'TURN-N17')!
  expect(runAction('turnover', Number(row.id), '提交确认').ok).toBe(true)
  return row
}

function turnoverRow() {
  return listEntries('turnover').items.find((item) => item['登记编号'] === 'TURN-N17')!
}

describe('班组交接承接腐蚀评估', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
  })

  it('只转交已核对的北段，未办事项保留南段原编号与跟进人', () => {
    seedCorrosion('COR-N17', '已确认', '张工')
    seedCorrosion('COR-S18', '待确认', '李工')
    const row = seedTurnover('圈定 COR-N17、COR-S18', '班长')

    const result = runAction('turnover', Number(row.id), '确认记录')
    expect(result.ok).toBe(true)
    expect(result.message).toContain('COR-N17')
    expect(turnoverRow()['转交回执']).toBe('COR-N17')

    const updated = turnoverRow()
    expect(updated.status).toBe('待确认')
    expect(updated['转交回执']).toBe('COR-N17')
    expect(updated['未办事项']).toContain('COR-S18')
    expect(updated['未办事项']).toContain('李工')
    expect(updated['登记编号']).toBe('TURN-N17')
  })

  it('整单等齐时本次没有转交回执，交接单仍待确认且北段仍显示已核对', () => {
    seedCorrosion('COR-N17', '已确认', '张工')
    seedCorrosion('COR-S18', '已确认', '李工')
    const row = seedTurnover('圈定 COR-N17、COR-S18', '班长')

    const result = runAction('turnover', Number(row.id), '确认记录')
    expect(result.ok).toBe(true)
    expect(result.message).toContain('没有转交回执')

    const updated = turnoverRow()
    expect(updated.status).toBe('待确认')
    expect(updated['转交回执']).toBe('')
    expect(updated['未办事项']).toBe('')
    expect(listEntries('corrosion').items.find((item) => item['登记编号'] === 'COR-N17')?.status).toBe('已确认')
  })

  it('补核南段后从原交接单继续办理，重复提交只记一次', () => {
    seedCorrosion('COR-N17', '已确认', '张工')
    const south = seedCorrosion('COR-S18', '待确认', '李工')
    const row = seedTurnover('圈定 COR-N17、COR-S18', '班长')

    runAction('turnover', Number(row.id), '确认记录')
    expect(turnoverRow()['转交回执']).toBe('COR-N17')

    runAction('corrosion', Number(south.id), '确认记录')
    const first = runAction('turnover', Number(row.id), '确认记录')
    expect(first.ok).toBe(true)
    expect(first.message).toContain('COR-S18')

    const once = turnoverRow()['转交回执']
    expect(once).toBe('COR-N17、COR-S18')
    runAction('turnover', Number(row.id), '确认记录')
    expect(turnoverRow()['转交回执']).toBe(once)
  })

  it('未圈入的同名评估不能进入回执', () => {
    seedCorrosion('COR-N17', '已确认', '张工')
    seedCorrosion('COR-S18', '已确认', '李工')
    seedCorrosion('COR-X99', '已确认', '王工')
    const row = seedTurnover('只圈定 COR-N17', '班长')

    runAction('turnover', Number(row.id), '确认记录')
    const updated = turnoverRow()
    expect(updated['转交回执']).not.toContain('COR-X99')
    expect(updated['转交回执']).not.toContain('COR-S18')
  })

  it('普通交接单不承接评估，确认后照常变成已确认', () => {
    const row = seedTurnover('设备巡检正常', '班长')
    const result = runAction('turnover', Number(row.id), '确认记录')
    expect(result.ok).toBe(true)
    const updated = turnoverRow()
    expect(updated.status).toBe('已确认')
    expect(updated['转交回执']).toBe('')
  })
})
