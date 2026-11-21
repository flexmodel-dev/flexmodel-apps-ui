import {test, expect, type Page} from '@playwright/test'
import type {DirectorySelection} from '../src/types/directory'

const appId = 'permission-ui'
const root = `/api/apps/${appId}`
const location = `/#/admin/apps/${appId}/forms/customer/permissions`
const featureCatalog = [
  {id: 'create', label: '新增记录', group: '记录管理', type: 'BUTTON'},
  {id: 'update', label: '编辑记录', group: '记录管理', type: 'BUTTON'},
  {id: 'delete', label: '删除记录', group: '记录管理', type: 'BUTTON'},
  {id: 'import', label: '导入记录', group: '数据流转', type: 'BUTTON'},
  {id: 'export', label: '导出记录', group: '数据流转', type: 'BUTTON'},
  {id: 'start-flow', label: '发起流程', group: '流程', type: 'BUTTON'},
]

async function setup(page: Page, forbidden = false) {
  const errors: string[] = []
  const saved: Array<Record<string, any>> = []
  const featurePermissions: Record<string, DirectorySelection[]> = {}
  const featureEnabled: Record<string, boolean> = Object.fromEntries(featureCatalog.map(feature => [feature.id, true]))
  const currentFeaturePermissions = () => featureCatalog.map(feature => ({
    ...feature,
    enabled: featureEnabled[feature.id] ?? true,
    members: featurePermissions[feature.id] ?? [],
  }))
  page.on('pageerror', error => errors.push(error.message))
  const fields = [{name: 'name', label: '名称', type: 'TEXT', builtin: false, required: true}, {name: 'owner_id', label: '所有者', type: 'REFERENCE', referenceForm: 'f_user', builtin: true}]
  const child = {name: 'contact', label: '联系人', description: '', fields, layout: {items: [{type: 'FIELD', name: 'name'}]}, viewTabs: [], builtin: false}
  const form = {
    ...child, name: 'customer', label: '客户', readScope: 'SELF', layout: {
      items: [
        {type: 'SECTION', label: '基本资料'}, {type: 'FIELD', name: 'name'},
        {type: 'SUBFORM', formName: 'contact', referenceField: 'customer_id'},
      ]
    }
  }
  const forms: any[] = [form, child]
  await page.addInitScript(() => {
    localStorage.setItem('flexmodel-apps.auth.token', 'permissions-test')
    localStorage.setItem('flexmodel-apps.auth.user', JSON.stringify({id: 'admin', name: 'Admin'}))
  })
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const method = route.request().method()
    if (path === `${root}/forms/customer/data-authorizations`) {
      if (forbidden) return route.fulfill({status: 403, json: {message: '只有应用所有者可以管理表单权限'}})
      if (method === 'POST') { const data = {...route.request().postDataJSON(), id: 'rule1', appId, formName: 'customer'}; saved.push(data); return route.fulfill({json: data}) }
      return route.fulfill({json: saved})
    }
    if (path === `${root}/directory`) return route.fulfill({json: {members: [{id: 'u1', name: '张三', role: '销售'}], roles: [{id: 'r1', name: '销售经理'}], organizations: [{id: 'o1', name: '销售部', parentId: ''}]}})
    if (path === `${root}/forms`) return route.fulfill({json: forms})
    if (path === `${root}/forms/customer`) {
      if (method === 'PATCH') {
        if (forbidden) return route.fulfill({status: 403, json: {message: '只有应用所有者可以管理表单权限'}})
        const body = route.request().postDataJSON()
        if (body.readScope !== undefined) form.readScope = body.readScope
        if (Array.isArray(body.featurePermissions)) {
          for (const permission of body.featurePermissions) {
            if (permission.enabled !== undefined) featureEnabled[permission.id] = permission.enabled
            if (permission.members !== undefined) {
              if (permission.members.length) featurePermissions[permission.id] = permission.members
              else delete featurePermissions[permission.id]
            }
          }
        }
      }
      const detail = forbidden ? form : {...form, featurePermissions: currentFeaturePermissions()}
      return route.fulfill({json: detail})
    }
    if (path === root) return route.fulfill({json: {id: appId, projectId: appId, name: '客户应用', iconName: 'Boxes', owner: 'admin'}})
    if (path === '/api/notifications/summary') return route.fulfill({json: {version: '0', unread: 0, byCategory: {}, apps: []}})
    if (path === '/api/notifications') return route.fulfill({json: {list: [], total: 0}})
    return route.fulfill({json: []})
  })
  return {saved, errors, forms, form, featurePermissions, featureEnabled}
}

async function openDataPermissions(page: Page) {
  await page.goto(location)
  await page.getByRole('tab', {name: '数据权限', exact: true}).click()
}

test('功能项按组展示，独立保存并恢复默认', async ({page}, testInfo) => {
  const state = await setup(page)
  await page.goto(location.replace('/permissions', '/base'))
  await page.getByRole('link', {name: '权限管理', exact: true}).filter({visible: true}).click()
  await expect(page.getByRole('heading', {name: '权限管理', exact: true})).toBeVisible()
  await expect(page.getByRole('tab', {name: '功能权限'})).toHaveAttribute('aria-selected', 'true')
  for (const label of ['记录管理', '数据流转', '流程']) {
    const region = page.getByRole('region', {name: label, exact: true})
    await expect(region).toBeVisible()
  }
  const panel = page.getByRole('tabpanel', {name: '功能权限', exact: true})
  await expect(panel.getByRole('button', {name: /^配置 /})).toHaveCount(6)
  await expect(panel.getByText('按钮', {exact: true})).toHaveCount(6)
  await expect(page.getByRole('button', {name: '新增规则'})).toHaveCount(0)
  await panel.screenshot({path: testInfo.outputPath('feature-permissions-light.png'), animations: 'disabled'})

  for (const label of ['编辑记录', '导出记录', '发起流程']) {
    await page.getByRole('button', {name: `配置 ${label}`, exact: true}).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('指定成员', {exact: true}).check()
    await expect(dialog.getByRole('button', {name: '保存', exact: true})).toBeDisabled()
    await dialog.getByRole('button', {name: '选择用户、角色或组织'}).click()
    await page.getByRole('tab', {name: '角色', exact: true}).click()
    await page.getByRole('checkbox').filter({hasText: '销售经理'}).click()
    await page.keyboard.press('Escape')
    await dialog.getByRole('button', {name: '保存', exact: true}).click()
    await expect(dialog).toBeHidden()
  }
  const manager = [{type: 'ROLE', id: 'r1'}]
  expect(state.featurePermissions).toEqual({update: manager, export: manager, 'start-flow': manager})

  await page.reload()
  const exportFeature = page.getByRole('button', {name: '配置 导出记录'})
  await expect(panel.getByRole('listitem').filter({has: exportFeature})).toContainText('指定成员 · 1 项')
  await exportFeature.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('指定成员', {exact: true})).toBeChecked()
  await expect(dialog.getByRole('button', {name: '移除销售经理', exact: true})).toBeVisible()
  await dialog.getByLabel('所有可访问此表单的成员').check()
  await dialog.getByRole('button', {name: '保存', exact: true}).click()
  await expect(dialog).toBeHidden()
  expect(state.featurePermissions).toEqual({update: manager, 'start-flow': manager})
  expect(state.errors).toEqual([])
})

test('功能开关自动保存到后台并在刷新后恢复', async ({page}) => {
  const state = await setup(page)
  await page.goto(location)
  const panel = page.getByRole('tabpanel', {name: '功能权限', exact: true})
  await expect(panel.getByRole('button', {name: '保存', exact: true})).toHaveCount(0)
  await panel.getByRole('switch', {name: '停用导出记录'}).click()
  await expect(panel.getByRole('button', {name: '配置 导出记录'})).toBeDisabled()
  await expect.poll(() => state.featureEnabled['export']).toBe(false)
  expect(state.errors).toEqual([])

  await page.reload()
  await expect(panel.getByRole('switch', {name: '启用导出记录'})).not.toBeChecked()
  await panel.getByRole('switch', {name: '启用导出记录'}).click()
  await expect(panel.getByRole('button', {name: '配置 导出记录'})).toBeEnabled()
  await expect.poll(() => state.featureEnabled['export']).toBe(true)
  expect(state.errors).toEqual([])
})

test('多选公共目录、主子表开关、保存模型与新子表默认关闭', async ({page}) => {
  const state = await setup(page)
  await openDataPermissions(page)
  await page.getByRole('button', {name: '新增规则'}).click()
  await page.getByLabel('规则名称').fill('销售管理')
  await page.getByRole('button', {name: '选择用户、角色或组织', exact: true}).click()
  await page.getByRole('checkbox').filter({hasText: '张三'}).click()
  await page.getByRole('tab', {name: '角色', exact: true}).click()
  await page.getByRole('checkbox').filter({hasText: '销售经理'}).click()
  await page.getByRole('tab', {name: '组织架构', exact: true}).click()
  await page.getByRole('checkbox').filter({hasText: '销售部'}).click()
  await page.keyboard.press('Escape')
  await page.getByLabel('含子组织').check()
  await page.getByLabel('本人', {exact: true}).check()
  const main = page.getByRole('tabpanel', {name: '客户 · 主表单', exact: true})
  await page.getByRole('tab', {name: '联系人 · 子表单', exact: true}).click()
  await expect(page.getByRole('tabpanel', {name: '联系人 · 子表单', exact: true}).getByLabel('查看全部字段')).not.toBeChecked()
  await page.getByRole('tab', {name: '客户 · 主表单', exact: true}).click()
  await main.getByLabel('查看全部字段').check()
  await main.getByLabel('修改全部业务字段').check()
  await expect(main.getByLabel('客户所有者修改')).toBeDisabled()
  await expect(main.getByLabel('客户所有者修改')).not.toBeChecked()
  await expect(main.getByLabel('客户所有者删除')).toHaveText('—')
  await main.getByRole('button', {name: '添加条件'}).click()
  await page.getByRole('button', {name: '保存', exact: true}).click()
  await expect(page.getByText(/^销售管理/)).toBeVisible()
  expect(state.saved[0].subjects).toEqual([{type: 'USER', ids: ['u1']}, {type: 'ROLE', ids: ['r1']}, {type: 'ORGANIZATION', ids: ['o1'], includeChildren: true}])
  expect(state.saved[0].controls).toHaveLength(2)
  expect(state.saved[0].controls[1]).toMatchObject({formName: 'contact', readAll: false, writeAll: false, allowDelete: false})
  expect(state.saved[0].controls[0].condition).toEqual({name: {_eq: ''}})
  expect(state.saved[0].controls[0]).not.toHaveProperty('reference_field')
  await expect(page.getByText('额外授权规则目前仅保存配置，不会改变默认查看范围。', {exact: true})).toBeVisible()
  await expect(page.getByRole('button', {name: '启用数据权限', exact: true})).toHaveCount(0)
  state.forms.push({...state.forms[1], name: 'notes', label: '备注'})
  state.form.layout.items.push({type: 'SUBFORM', formName: 'notes', referenceField: 'customer_id'})
  await page.reload()
  await page.getByRole('tab', {name: '数据权限', exact: true}).click()
  await page.getByRole('button', {name: '编辑', exact: true}).click()
  await page.getByRole('tab', {name: '备注 · 子表单', exact: true}).click()
  const added = page.getByRole('tabpanel', {name: '备注 · 子表单', exact: true})
  await expect(added.getByLabel('查看全部字段')).not.toBeChecked()
  await expect(added.getByLabel('修改全部业务字段')).not.toBeChecked()
  await expect(added.getByLabel('允许删除')).not.toBeChecked()
  expect(state.errors).toEqual([])
})

test('暗色与手机配置无横向溢出', async ({page}, testInfo) => {
  await setup(page)
  await page.setViewportSize({width: 390, height: 844})
  await page.goto(location)
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(page.getByRole('button', {name: '配置 发起流程'})).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('tabpanel', {name: '功能权限', exact: true}).screenshot({
    path: testInfo.outputPath('feature-permissions-mobile-dark.png'), animations: 'disabled',
  })
  await page.getByRole('tab', {name: '数据权限', exact: true}).click()
  await page.getByRole('button', {name: '新增规则'}).click()
  await page.getByRole('tab', {name: '联系人 · 子表单', exact: true}).click()
  await expect(page.getByRole('tabpanel', {name: '联系人 · 子表单', exact: true}).getByLabel('查看全部字段')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({path: 'artifacts/data-permissions-mobile-dark.png', fullPage: true})
})

test('无管理权限时显示后端错误并禁止创建配置', async ({page}) => {
  await setup(page, true)
  await page.goto(location)
  await expect(page.getByRole('alert')).toContainText('只有应用所有者')
  await expect(page.getByRole('button', {name: '配置 导出记录'})).toHaveCount(0)
  await page.getByRole('tab', {name: '数据权限', exact: true}).click()
  await expect(page.getByRole('alert')).toContainText('只有应用所有者')
  await expect(page.getByRole('button', {name: '新增规则'})).toBeDisabled()
  await expect(page.getByRole('group', {name: '默认查看范围'})).toHaveCount(0)
})

test('仅本人为默认值，保存部门或应用范围后刷新保持选中', async ({page}) => {
  const state = await setup(page)
  await openDataPermissions(page)
  await expect(page.getByRole('radio', {name: /仅本人/})).toBeChecked()
  const save = page.getByRole('button', {name: '保存查看范围'})
  await expect(save).toBeDisabled()
  for (const option of [{label: '本部门', value: 'DEPARTMENT'}, {label: '应用内可见', value: 'APP'}]) {
    await page.getByRole('radio', {name: new RegExp(option.label)}).check()
    await save.click()
    await expect(save).toBeDisabled()
    expect(state.form.readScope).toBe(option.value)
    await page.reload()
    await page.getByRole('tab', {name: '数据权限', exact: true}).click()
    await expect(page.getByRole('radio', {name: new RegExp(option.label)})).toBeChecked()
  }
})
