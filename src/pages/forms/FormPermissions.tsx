import * as React from 'react'
import {useNavigate, useParams} from 'react-router-dom'
import {Pencil, Plus, Trash2} from 'lucide-react'
import {AdminLayout} from '@/components/layout/AdminLayout'
import {SettingsPageHeader} from '@/components/shared/SettingsPageHeader'
import {formSettingsBackPath, FormSettingsNav} from '@/pages/forms/FormSettingsNav'
import {DirectoryMemberPicker} from '@/components/shared/DirectoryMemberPicker'
import {AppLoading} from '@/components/shared/AppLoading'
import {FilterConditionEditor} from '@/pages/forms/FilterConditionEditor'
import {FormFeaturePermissions} from '@/pages/forms/FormFeaturePermissions'
import {Button} from '@/components/ui/button'
import {Checkbox} from '@/components/ui/checkbox'
import {Input} from '@/components/ui/input'
import {ConfirmDialog} from '@/components/ui/dialog'
import {BizDrawer} from '@/components/ui/drawer'
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs'
import {type AppForm, type AppFormReadScope, getAppForm, getAppForms, patchAppFormReadScope} from '@/services/appForms'
import {
  type DataAuthorization,
  type DataAuthorizationInput,
  deleteDataAuthorization,
  emptyControl,
  type FormPermissionControl,
  fromDirectorySelections,
  listDataAuthorizations,
  saveDataAuthorization,
  type ScopeType,
  toDirectorySelections,
} from '@/services/dataAuthorization'
import {cn, toErrorMessage} from '@/lib/utils'

const dynamics: Array<{ type: ScopeType; label: string }> = [
  {type: 'SELF', label: '本人'}, {type: 'DIRECT_REPORTS', label: '直接下级'}, {
    type: 'ALL_REPORTS',
    label: '所有下级'
  }, {type: 'ALL', label: '全部数据'},
]

const readScopes = [
  {value: 'SELF', label: '仅本人', detail: '只有记录所有者可以查看。'},
  {value: 'DEPARTMENT', label: '本部门', detail: '本人和与记录所有者同属任一直属部门的用户可查看，不含子部门。'},
  {value: 'APP', label: '应用内可见', detail: '有此表单查看权限的登录用户可查看全部记录。'},
] as const

export default function FormPermissions() {
  const {appId = '', formName = ''} = useParams()
  const navigate = useNavigate()
  const [tab, setTab] = React.useState('feature')
  const [forms, setForms] = React.useState<AppForm[]>([])
  const [root, setRoot] = React.useState<AppForm>()
  const [rules, setRules] = React.useState<DataAuthorization[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [scopeDraft, setScopeDraft] = React.useState<AppFormReadScope>()
  const [draft, setDraft] = React.useState<DataAuthorizationInput>()
  const [editingId, setEditingId] = React.useState<string>()
  const [deleteId, setDeleteId] = React.useState<string>()
  const [draftError, setDraftError] = React.useState('')
  const load = React.useCallback(async () => {
    const [form, all, authorizations] = await Promise.all([getAppForm(appId, formName), getAppForms(appId), listDataAuthorizations(appId, formName)])
    setRoot(form);
    setForms(all);
    setRules(authorizations);
  }, [appId, formName])
  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError('')
    setRoot(undefined)
    setScopeDraft(undefined)
    Promise.all([getAppForm(appId, formName), getAppForms(appId), listDataAuthorizations(appId, formName)])
      .then(([form, all, authorizations]) => {
        if (active) {
          setRoot(form);
          setForms(all);
          setRules(authorizations);
        }
      })
      .catch(caught => {
        if (active) setError(toErrorMessage(caught, '加载数据权限失败'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [appId, formName])
  const targets = root ? [root, ...[...new Set(root.layout.items.filter(item => item.type === 'SUBFORM').map(item => item.formName))]
    .map(name => forms.find(form => form.name === name)).filter((form): form is AppForm => !!form && !form.builtin)] : []
  const edit = (rule?: DataAuthorization) => {
    setEditingId(rule?.id);
    setDraftError('')
    setDraft(rule ? {
        name: rule.name, enabled: rule.enabled, subjects: rule.subjects, dataScope: rule.dataScope,
        controls: targets.map(form => rule.controls.find(control => control.formName === form.name) ?? emptyControl(form.name))
      }
      : {name: '', enabled: true, subjects: [], dataScope: [], controls: targets.map(form => emptyControl(form.name))})
  }
  const patchControl = (form: string, patch: Partial<FormPermissionControl>) => setDraft(current => current && ({
    ...current,
    controls: current.controls.map(control => control.formName === form ? {...control, ...patch} : control)
  }))
  const save = async () => {
    if (!draft) return
    setBusy(true);
    setDraftError('')
    try {
      await saveDataAuthorization(appId, formName, draft, editingId);
      await load();
      setDraft(undefined)
    } catch (caught) {
      setDraftError(toErrorMessage(caught, '保存权限失败'))
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!deleteId) return
    setBusy(true)
    try {
      await deleteDataAuthorization(appId, formName, deleteId);
      await load();
      setDeleteId(undefined)
    } catch (caught) {
      setError(toErrorMessage(caught, '删除规则失败'))
    } finally {
      setBusy(false)
    }
  }
  const savedScope = root?.readScope ?? 'SELF'
  const scope = scopeDraft ?? savedScope
  const saveScope = async () => {
    setBusy(true)
    setError('')
    try {
      setRoot(await patchAppFormReadScope(appId, formName, scope))
      setScopeDraft(undefined)
    } catch (caught) {
      setError(toErrorMessage(caught, '保存默认查看范围失败'))
    } finally {
      setBusy(false)
    }
  }
  return <AdminLayout noOuterScroll contentClassName="flex h-full min-h-0 flex-col">
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
      <SettingsPageHeader title="权限管理"
                          onBack={() => navigate(formSettingsBackPath(appId, formName))} backLabel="返回表单列表"
                          actions={tab === 'data' &&
                            <Button disabled={loading || !root || busy} onClick={() => edit()}><Plus
                              className="h-4 w-4"/>新增规则</Button>}>
        <FormSettingsNav appId={appId} formName={formName} mobile/>
      </SettingsPageHeader>
      <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 overflow-y-auto p-4">
        <TabsList aria-label="表单权限"
                  className="h-auto w-full justify-start rounded-none border-b bg-transparent p-0">
          <TabsTrigger value="feature"
                       className="h-10 rounded-none border-b-2 border-transparent px-4 py-2.5 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            功能权限
          </TabsTrigger>
          <TabsTrigger value="data"
                       className="h-10 rounded-none border-b-2 border-transparent px-4 py-2.5 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            数据权限
          </TabsTrigger>
        </TabsList>
        <TabsContent value="feature" className="mt-4">
          <FormFeaturePermissions key={`${appId}:${formName}`} appId={appId} formName={formName}/>
        </TabsContent>
        <TabsContent value="data" className="mt-4 space-y-6">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {loading ? <AppLoading center label="正在加载授权规则"/> : root && <>
            <section aria-label="默认查看范围">
              <h2 className="mb-2 text-sm font-bold">默认查看范围</h2>
              <fieldset disabled={busy} className="divide-y rounded-md border bg-card">
                <div className="px-4 py-3">
                  <p className="text-sm text-muted-foreground">设置整张表单的记录可见范围，不授予修改或删除权限。</p>
                  <div className="mt-3 grid gap-2 md:grid-cols-3">
                    {readScopes.map(option => <label key={option.value}
                                                     className={cn(
                                                       'flex items-start gap-2 rounded-md border p-3 text-sm transition-colors',
                                                       scope === option.value ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
                                                     )}>
                      <input type="radio" name="readScope" value={option.value} checked={scope === option.value}
                             onChange={() => setScopeDraft(option.value)} className="mt-1 accent-primary"/>
                      <span><span className="block font-medium">{option.label}</span>
                        <span className="text-xs text-muted-foreground">{option.detail}</span></span>
                    </label>)}
                  </div>
                </div>
                <div className="flex justify-end px-4 py-3">
                  <Button size="sm" disabled={busy || scope === savedScope} onClick={saveScope}>保存查看范围</Button>
                </div>
              </fieldset>
            </section>
            <section aria-label="额外授权">
              <h2 className="mb-2 text-sm font-bold">额外授权</h2>
              <div className="overflow-hidden rounded-md border bg-card">
                <p
                  className="border-b px-4 py-3 text-sm text-muted-foreground">额外授权规则目前仅保存配置，不会改变默认查看范围。</p>
                {!rules.length
                  ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">暂无授权规则</p>
                  : <ul className="divide-y">
                    {rules.map(rule => <li key={rule.id}
                                           className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <span className="truncate">{rule.name}</span>
                          <span className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-normal',
                            rule.enabled ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                          )}>{rule.enabled ? '已启用' : '已停用'}</span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {rule.subjects.reduce((sum, item) => sum + (item.ids?.length ?? 0), 0)} 项授权成员
                          · {rule.controls.length} 张表单
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button variant="secondary" size="sm" onClick={() => edit(rule)}><Pencil
                          className="h-4 w-4"/>编辑</Button>
                        <Button variant="ghost" size="sm" aria-label={`删除${rule.name}`}
                                onClick={() => setDeleteId(rule.id)}><Trash2 className="h-4 w-4"/></Button>
                      </div>
                    </li>)}
                  </ul>}
              </div>
            </section>
          </>}
        </TabsContent>
      </Tabs>
    </div>
    <BizDrawer open={!!draft} onOpenChange={open => {
      if (!busy && !open) setDraft(undefined)
    }} title={editingId ? '编辑授权规则' : '新增授权规则'}
               width="md:w-[min(92vw,920px)]"
               footer={<><Button variant="secondary" disabled={busy}
                                 onClick={() => setDraft(undefined)}>取消</Button><Button
                 disabled={busy || !draft?.name.trim()} onClick={save}>{busy ? '保存中…' : '保存'}</Button></>}>
      {draft && <div className="space-y-5">
        {draftError && <p role="alert" className="text-sm text-destructive">{draftError}</p>}
        <label className="block space-y-2 text-sm"><span>规则名称</span><Input value={draft.name} maxLength={255}
                                                                               onChange={e => setDraft({
                                                                                 ...draft,
                                                                                 name: e.target.value
                                                                               })}/></label>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.enabled}
                                                                     onCheckedChange={checked => setDraft({
                                                                       ...draft,
                                                                       enabled: checked === true
                                                                     })}/>启用规则</label>
        <section className="space-y-2"><h3 className="text-sm font-medium">授权成员</h3><DirectoryMemberPicker
          appId={appId} value={toDirectorySelections(draft.subjects)}
          onChange={items => setDraft({...draft, subjects: fromDirectorySelections(items)})}/></section>
        <section className="space-y-3"><h3 className="text-sm font-medium">数据范围</h3><p
          className="text-xs text-muted-foreground">按所有者计算，多个范围取并集；下级相对于当前访问用户。</p>
          <div className="flex flex-wrap gap-3">{dynamics.map(item => <label key={item.type}
                                                                             className="flex items-center gap-2 text-sm">
            <Checkbox aria-label={item.label}
                      disabled={item.type !== 'ALL' && draft.dataScope.some(s => s.type === 'ALL')}
                      checked={draft.dataScope.some(s => s.type === item.type)} onCheckedChange={checked => setDraft({
              ...draft,
              dataScope: item.type === 'ALL' ? checked === true ? [{type: 'ALL'}] : [] : checked === true ? [...draft.dataScope, {type: item.type}] : draft.dataScope.filter(s => s.type !== item.type)
            })}/>{item.label}</label>)}</div>
          <DirectoryMemberPicker appId={appId} disabled={draft.dataScope.some(s => s.type === 'ALL')}
                                 value={toDirectorySelections(draft.dataScope)} label="选择指定用户、角色或组织"
                                 onChange={items => setDraft({
                                   ...draft,
                                   dataScope: [...draft.dataScope.filter(s => !['USER', 'ROLE', 'ORGANIZATION'].includes(s.type)), ...fromDirectorySelections(items)]
                                 })}/>
        </section>
        <Tabs defaultValue={formName}>
          <TabsList className="h-auto w-full justify-start overflow-x-auto">
            {targets.map(form => <TabsTrigger key={form.name}
                                              value={form.name}>{form.label} · {form.name === formName ? '主表单' : '子表单'}</TabsTrigger>)}
          </TabsList>
          {targets.map(form => {
            const control = draft.controls.find(item => item.formName === form.name)
            if (!control) return null
            return <TabsContent key={form.name} value={form.name} className="space-y-3 rounded-md border p-3">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 font-medium">字段</th>
                    <th className="py-2"><label className="flex items-center gap-1"><Checkbox aria-label="查看全部字段"
                                                                                              checked={control.readAll}
                                                                                              onCheckedChange={checked => patchControl(form.name, {readAll: checked === true})}/>查看</label>
                    </th>
                    <th className="py-2"><label className="flex items-center gap-1"><Checkbox
                      aria-label="修改全部业务字段"
                      checked={control.writeAll}
                      onCheckedChange={checked => patchControl(form.name, {writeAll: checked === true})}/>修改</label>
                    </th>
                    <th className="py-2"><label className="flex items-center gap-1"><Checkbox aria-label="允许删除"
                                                                                              checked={control.allowDelete}
                                                                                              onCheckedChange={checked => patchControl(form.name, {allowDelete: checked === true})}/>删除</label>
                    </th>
                  </tr>
                  </thead>
                  <tbody>{form.fields.map(field => <tr key={field.name} className="border-b last:border-b-0">
                    <td className="py-2">{field.label}</td>
                    <td><Checkbox aria-label={`${form.label}${field.label}查看`}
                                  checked={control.readAll || !!control.fieldControls[field.name]?.read}
                                  disabled={control.readAll} onCheckedChange={checked => patchControl(form.name, {
                      fieldControls: {
                        ...control.fieldControls,
                        [field.name]: {read: checked === true, write: control.fieldControls[field.name]?.write ?? false}
                      }
                    })}/></td>
                    <td><Checkbox aria-label={`${form.label}${field.label}修改`}
                                  checked={!field.builtin && (control.writeAll || !!control.fieldControls[field.name]?.write)}
                                  disabled={field.builtin || control.writeAll}
                                  onCheckedChange={checked => patchControl(form.name, {
                                    fieldControls: {
                                      ...control.fieldControls,
                                      [field.name]: {
                                        read: control.fieldControls[field.name]?.read ?? false,
                                        write: checked === true
                                      }
                                    }
                                  })}/></td>
                    <td aria-label={`${form.label}${field.label}删除`} className="text-muted-foreground">—</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="space-y-2"><p
                className="text-xs text-muted-foreground">记录条件（查看、修改、删除共用，语法与记录筛选一致）</p>
                <FilterConditionEditor fields={form.fields} value={control.condition}
                                       valueTypes={['literal', 'currentUser', 'field']}
                                       resolveFormFields={formName => forms.find(item => item.name === formName)?.fields ?? []}
                                       onChange={condition => patchControl(form.name, {condition})}/></div>
            </TabsContent>
          })}
        </Tabs>
      </div>}
    </BizDrawer>
    <ConfirmDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(undefined)} title="删除授权规则"
                   message="删除后将移除此规则及其表单配置。" confirmText="删除" onConfirm={remove} busy={busy}/>
  </AdminLayout>
}
