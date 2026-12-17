import * as React from 'react'
import {Link} from 'react-router-dom'
import {Download, MoreVertical, Pencil, Plus, Star, Trash2} from 'lucide-react'
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable
} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'
import {AppIcon} from './AppIcon'
import {Button} from '@/components/ui/button'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import type {App} from '@/services/apps'
import {getAppPrimaryColor} from '@/theme/appPrimaryColors'
import {cn} from '@/lib/utils'

type GridApp = Pick<App, 'id' | 'name' | 'iconName' | 'primaryColor'>

function SortableAppCard<T extends GridApp>({app, sortable, dragEndedAtRef, onOpen, actions, leading}: {
  app: T;
  sortable: boolean;
  dragEndedAtRef: React.MutableRefObject<number>;
  onOpen?: (app: T) => void;
  actions?: React.ReactNode;
  leading?: React.ReactNode
}) {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({
    id: app.id,
    disabled: !sortable
  })
  return <div ref={setNodeRef} style={{transform: CSS.Transform.toString(transform), transition}} data-app-id={app.id}
              data-primary={getAppPrimaryColor(app.primaryColor).value}
              className={cn('group relative flex min-w-0 flex-col items-center', sortable && 'cursor-grab active:cursor-grabbing', isDragging && 'z-10 opacity-80')}
              {...(sortable ? {...attributes, ...listeners} : null)}>
    <Link to={`/apps/${app.id}`} draggable={false}
          onClick={event => {
            if (Date.now() - dragEndedAtRef.current < 200) {
              event.preventDefault();
              return
            }
            if (onOpen) {
              event.preventDefault();
              onOpen(app)
            }
          }}
          className="flex w-full min-w-0 flex-col items-center gap-2 rounded-xl px-1 pb-2 pt-3 transition-colors hover:bg-accent/50">
      <AppIcon iconName={app.iconName} primaryColor={app.primaryColor}/>
      <span className="w-full break-words text-center text-sm text-foreground">{app.name}</span>
    </Link>
    {leading && <div className="absolute left-0 top-0">{leading}</div>}
    {actions && <div className="absolute right-0 top-0">{actions}</div>}
  </div>
}

/** 工作台与应用管理共用的应用卡片：拖动排序、收藏星标与统一的「更多」菜单；未传 onReorder 时不可拖动。 */
export function AppGrid<T extends GridApp>({
                                             apps,
                                             onReorder,
                                             onOpen,
                                             onCreate,
                                             favorites,
                                             onToggleFavorite,
                                             onEdit,
                                             onExport,
                                             onDelete
                                           }: {
  apps: T[];
  onReorder?: (apps: T[]) => void;
  onOpen?: (app: T) => void;
  /** 传入后在应用列表末尾显示虚线「新增应用」占位块。 */
  onCreate?: () => void;
  favorites?: string[];
  onToggleFavorite?: (app: T) => void;
  onEdit?: (app: T) => void;
  onExport?: (app: T) => void;
  onDelete?: (app: T) => void
}) {
  const dragEndedAtRef = React.useRef(0)
  // 拖放后的原生 click 可能被 dnd-kit 截停，须在捕获阶段阻止链接的默认导航。
  const finishDrag = () => {
    dragEndedAtRef.current = Date.now()
    const clear = () => {
      document.removeEventListener('click', suppress, true);
      window.clearTimeout(timer)
    }
    const suppress = (event: MouseEvent) => {
      clear();
      event.preventDefault()
    }
    const timer = window.setTimeout(clear, 200)
    document.addEventListener('click', suppress, true)
  }
  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 8}}),
    useSensor(TouchSensor, {activationConstraint: {delay: 250, tolerance: 8}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  )
  const handleDragEnd = ({active, over}: DragEndEvent) => {
    finishDrag()
    if (!onReorder || !over || active.id === over.id) return
    const from = apps.findIndex(app => app.id === active.id), to = apps.findIndex(app => app.id === over.id)
    if (from >= 0 && to >= 0) onReorder(arrayMove(apps, from, to))
  }
  const hasMenu = Boolean(onToggleFavorite || onEdit || onExport || onDelete)
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}
                     onDragCancel={finishDrag}>
    <SortableContext items={apps.map(app => app.id)} strategy={rectSortingStrategy}>
      <div className="grid min-w-0 max-w-full grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-x-4 gap-y-6">
        {apps.map(app => {
          const isFavorite = favorites?.includes(app.id) ?? false
          const leading = onToggleFavorite && (
            <button type="button" aria-label={`收藏星标：${app.name}`} aria-pressed={isFavorite}
                    onClick={() => onToggleFavorite(app)}
                    className="flex items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:opacity-100">
              <Star
                className={cn('h-4 w-4', isFavorite ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')}/>
            </button>
          )
          const actions = hasMenu && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label={`更多操作：${app.name}`}
                      className="h-7 w-7 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 max-md:opacity-100">
                <MoreVertical className="h-3.5 w-3.5"/>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onEdit &&
                <DropdownMenuItem onClick={() => onEdit(app)}><Pencil className="h-4 w-4"/> 编辑应用</DropdownMenuItem>}
              {onToggleFavorite &&
                <DropdownMenuItem onClick={() => onToggleFavorite(app)}><Star
                  className="h-4 w-4"/>{isFavorite ? '取消收藏' : '收藏应用'}</DropdownMenuItem>}
              {onExport &&
                <DropdownMenuItem onClick={() => onExport(app)}><Download
                  className="h-4 w-4"/> 导出应用</DropdownMenuItem>}
              {onDelete &&
                <DropdownMenuItem onClick={() => onDelete(app)}><Trash2
                  className="h-4 w-4"/> 删除应用</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          return <SortableAppCard key={app.id} app={app} sortable={Boolean(onReorder)}
                                  dragEndedAtRef={dragEndedAtRef} onOpen={onOpen} actions={actions}
                                  leading={leading}/>
        })}
        {onCreate && (
          <button type="button" aria-label="新增应用" onClick={onCreate}
                  className="group flex min-w-0 flex-col items-center gap-2 rounded-xl border border-dashed px-1 pb-2 pt-3 text-muted-foreground transition-colors hover:border-primary/60 hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-muted/40">
              <Plus className="h-8 w-8"/>
            </span>
            <span className="w-full break-words text-center text-sm">新增应用</span>
          </button>
        )}
      </div>
    </SortableContext>
  </DndContext>
}
