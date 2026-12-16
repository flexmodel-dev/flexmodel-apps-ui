import * as React from 'react'
import {ChevronRight} from 'lucide-react'
import {AppLoading} from '@/components/shared/AppLoading'
import {DirectoryMemberPicker} from '@/components/shared/DirectoryMemberPicker'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {BizDialog} from '@/components/ui/dialog'
import {cn, toErrorMessage} from '@/lib/utils'
import {
  type AppFormFeaturePermission,
  getAppForm,
  patchAppFormPermissions,
} from '@/services/appForms'
import type {DirectorySelection} from '@/types/directory'

/** 功能展示目录：后台只存 id，名称、分组与形态由前端维护。 */
const FEATURE_CATALOG = [
  {id: 'create', label: '新增记录', group: '记录管理', type: 'BUTTON'},
  {id: 'update', label: '编辑记录', group: '记录管理', type: 'BUTTON'},
  {id: 'delete', label: '删除记录', group: '记录管理', type: 'BUTTON'},
  {id: 'import', label: '导入记录', group: '数据流转', type: 'BUTTON'},
  {id: 'export', label: '导出记录', group: '数据流转', type: 'BUTTON'},
  {id: 'start-flow', label: '发起流程', group: '流程', type: 'BUTTON'},
]

function featureMeta(id: string) {
  return FEATURE_CATALOG.find(feature => feature.id === id)
    ?? {id, label: id, group: '其他', type: 'BUTTON'}
}

function FeatureSwitch({checked, label, disabled, onChange}: {
  checked: boolean
  label: string
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
                 onClick={() => onChange(!checked)}
                 className={cn(
                   'relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors',
                   'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                   'disabled:cursor-not-allowed disabled:opacity-60',
                   checked ? 'bg-primary' : 'bg-muted-foreground/30',
                 )}>
    <span className={cn(
      'inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform',
      checked ? 'translate-x-[16px]' : 'translate-x-[2px]',
    )}/>
  </button>
}

export function FormFeaturePermissions({appId, formName}: { appId: string; formName: string }) {
  const [config, setConfig] = React.useState<AppFormFeaturePermission[]>()
  const [loadError, setLoadError] = React.useState('')
  const [target, setTarget] = React.useState<AppFormFeaturePermission>()
  const [restricted, setRestricted] = React.useState(false)
  const [members, setMembers] = React.useState<DirectorySelection[]>([])
  const [saving, setSaving] = React.useState(false)
  const [saveError, setSaveError] = React.useState('')
  const [busyFeatures, setBusyFeatures] = React.useState<string[]>([])
  const [enabledError, setEnabledError] = React.useState('')

  React.useEffect(() => {
    let active = true
    getAppForm(appId, formName)
      .then(form => {
        if (!active) return
        if (!form.featurePermissions) {
          setLoadError('只有应用所有者可以管理表单权限')
          return
        }
        setConfig(form.featurePermissions)
      })
      .catch(error => {
        if (active) setLoadError(toErrorMessage(error, '加载功能权限失败'))
      })
    return () => {
      active = false
    }
  }, [appId, formName])

  if (loadError) return <p role="alert" className="text-sm text-destructive">{loadError}</p>
  if (!config) return <AppLoading center label="正在加载功能权限"/>

  const groups = config.reduce<{ label: string; features: AppFormFeaturePermission[] }[]>((result, item) => {
    const label = featureMeta(item.id).group
    let group = result.find(entry => entry.label === label)
    if (!group) {
      group = {label, features: []}
      result.push(group)
    }
    group.features.push(item)
    return result
  }, [])

  const applyChange = (id: string, changes: Partial<AppFormFeaturePermission>) => {
    setConfig(current => current?.map(item => item.id === id ? {...item, ...changes} : item))
  }

  const edit = (item: AppFormFeaturePermission) => {
    const selected = item.members ?? []
    setMembers(selected)
    setRestricted(selected.length > 0)
    setSaveError('')
    setTarget(item)
  }

  const save = async () => {
    if (!target || saving || (restricted && !members.length)) return
    setSaving(true)
    setSaveError('')
    const selected = restricted ? members : []
    try {
      await patchAppFormPermissions(appId, formName, [{id: target.id, members: selected}])
      applyChange(target.id, {members: selected})
      setTarget(undefined)
    } catch (error) {
      setSaveError(toErrorMessage(error, '保存功能权限失败'))
    } finally {
      setSaving(false)
    }
  }

  const toggleEnabled = async (item: AppFormFeaturePermission, value: boolean) => {
    if (busyFeatures.includes(item.id)) return
    setBusyFeatures(current => [...current, item.id])
    setEnabledError('')
    const previous = item.enabled !== false
    applyChange(item.id, {enabled: value})
    try {
      await patchAppFormPermissions(appId, formName, [{id: item.id, enabled: value}])
    } catch (error) {
      applyChange(item.id, {enabled: previous})
      setEnabledError(toErrorMessage(error, '保存功能启用状态失败'))
    } finally {
      setBusyFeatures(current => current.filter(id => id !== item.id))
    }
  }

  return <div className="space-y-5">
    <p className="text-sm text-muted-foreground">功能权限仅保存配置，不会改变按钮的实际可用性；开关更改自动保存。</p>
    {enabledError && <p role="alert" className="text-sm text-destructive">{enabledError}</p>}
    {groups.map(group =>
      <section key={group.label} aria-label={group.label}>
        <h2 className="mb-2 text-sm font-bold">{group.label}</h2>
        <ul className="divide-y rounded-md border bg-card">
          {group.features.map(item => {
            const count = item.members?.length ?? 0
            const active = item.enabled !== false
            const meta = featureMeta(item.id)
            return <li key={item.id} className="flex items-center gap-3 px-4 py-3">
              <FeatureSwitch checked={active} label={`${active ? '停用' : '启用'}${meta.label}`}
                             disabled={busyFeatures.includes(item.id)}
                             onChange={value => toggleEnabled(item, value)}/>
              <button type="button" disabled={!active} onClick={() => edit(item)}
                      aria-label={`配置 ${meta.label}`}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left disabled:cursor-not-allowed">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="break-words text-sm font-medium">{meta.label}</span>
                  {meta.type === 'BUTTON' && <Badge className="shrink-0 bg-muted text-muted-foreground">按钮</Badge>}
                </span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  {active ? (count ? `指定成员 · ${count} 项` : '所有用户') : '已停用'}
                  <ChevronRight className="h-3.5 w-3.5"/>
                </span>
              </button>
            </li>
          })}
        </ul>
      </section>)}
    <BizDialog open={!!target} onOpenChange={open => {
      if (!open && !saving) setTarget(undefined)
    }}
               title={`配置功能权限 · ${target ? featureMeta(target.id).label : ''}`} footer={<>
      <Button size="xs" variant="secondary" disabled={saving} onClick={() => setTarget(undefined)}>取消</Button>
      <Button size="xs" disabled={saving || (restricted && !members.length)}
              onClick={save}>{saving ? '保存中…' : '保存'}</Button>
    </>}>
      <fieldset disabled={saving} className="space-y-3 text-sm">
        <legend className="mb-2 font-medium">授权范围</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="feature-access" className="accent-primary" checked={!restricted}
                 onChange={() => setRestricted(false)}/>所有可访问此表单的成员
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="feature-access" className="accent-primary" checked={restricted}
                 onChange={() => setRestricted(true)}/>指定成员
        </label>
        {restricted && <DirectoryMemberPicker appId={appId} value={members} onChange={setMembers} disabled={saving}/>}
        {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
      </fieldset>
    </BizDialog>
  </div>
}
