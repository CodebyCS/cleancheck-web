import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import axios from 'axios'
import { errorMessage } from '../api'
import { Button } from '../components/Button'
import { Message } from '../components/Message'
import { listProperties } from '../services/properties'
import type { Property } from '../services/properties'
import { listActiveServiceProviders } from '../services/serviceProviders'
import type { ServiceProvider } from '../services/serviceProviders'
import { assignTask, getTask, listTasks, cancelTask, completeTask, restoreTask, completeTasks } from '../services/tasks'
import type { TaskDetail, TaskSummary } from '../services/tasks'
import { fieldErrors } from '../services/validation'
import { getTaskWeekRange, shiftTaskWeek } from '../utils/taskWeek'
import { ManualInspectionForm } from '../components/tasks/ManualInspectionForm'
import { TaskWeekAgenda } from '../components/tasks/TaskWeekAgenda'
import { TaskListView } from '../components/tasks/TaskListView'
import { TaskDetailPanel } from '../components/tasks/TaskDetailPanel'
import { AssignmentWarnings } from '../components/tasks/AssignmentWarnings'
import './TasksPage.css'
import { TaskReviewQueue } from '../components/tasks/TaskReviewQueue'

type Props = { onSessionExpired: () => void }
type Confirmation = { taskId: number; providerId: number; providerName: string }

function requestError(error: unknown, onSessionExpired: () => void): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status

    if (status === 401) {
      onSessionExpired()
      return 'A sessão terminou. Inicie sessão novamente.'
    }

    if (status === 403) return 'Não tem permissão para esta operação.'

    if (status === 404) return 'A tarefa já não está disponível. Atualize a lista.'

    if (status === 409) {
      return 'A atribuição foi alterada por outro utilizador. Atualiza a tarefa antes de tentares novamente.'
    }

    if (status === 422) {
      const fields = fieldErrors(error)
      const firstFieldError = Object.values(fields)[0]

      return firstFieldError ?? error.response?.data?.message ?? 'Os dados enviados não são válidos.'
    }
  }

  if (error instanceof Error && !axios.isAxiosError(error)) return error.message
  return errorMessage(error)
}

function dateLabel(value: string | null): string {
  if (!value) return 'Não definida'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Data inválida'
    : new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function timeLabel(value: string): string {
  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? 'Hora inválida'
    : new Intl.DateTimeFormat('pt-PT', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(date)
}

function statusLabel(status: string): string {
  if (status === 'pending') return 'Pendente'
  if (status === 'in_progress') return 'Em curso'
  if (status === 'completed') return 'Concluída'
  if (status === 'cancelled') return 'Cancelada'

  return status
}

function typeLabel(value: string): string {
  if (value === 'checkout_cleaning') return 'Limpeza após checkout'
  if (value === 'checkin_inspection') return 'Inspeção antes do check-in'
  return value
}

export function TasksPage({ onSessionExpired }: Props) {
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [assignmentWarningTaskIds, setAssignmentWarningTaskIds] = useState<number[]>([])
  const [providers, setProviders] = useState<ServiceProvider[]>([])
  const [properties, setProperties] = useState<Property[]>([])
  const [filterProviderId, setFilterProviderId] = useState('')
  const [filterPropertyId, setFilterPropertyId] = useState('')
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selectedIdRef = useRef<number | null>(null)
  const detailRequestRef = useRef(0)
  const [detail, setDetail] = useState<TaskDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [providerId, setProviderId] = useState('')
  const [editingAssignment, setEditingAssignment] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [assignmentWarningsRevision, setAssignmentWarningsRevision] = useState(0)
  const [showDeleted, setShowDeleted] = useState(false)
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [showCompletedOnly, setShowCompletedOnly] = useState(false)
  const [currentTime, setCurrentTime] = useState(() => Date.now())
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<number>>(() => new Set())
  const [completingSelected, setCompletingSelected] = useState(false)
  const [taskAction, setTaskAction] = useState<'complete' | 'cancel' | 'restore' | null>(null)
  const [taskActionError, setTaskActionError] = useState('')
  const [bulkActionError, setBulkActionError] = useState('')
  const [weekAnchor, setWeekAnchor] = useState(() => new Date())
  const [viewMode, setViewMode] = useState<'list' | 'week'>('list')
  const weekRange = getTaskWeekRange(weekAnchor)
  const weekDateFormatter = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium' })
  const weekLabel = `${weekDateFormatter.format(weekRange.start)} – ${weekDateFormatter.format(weekRange.end)}` 
  const [showReview, setShowReview] = useState(false)

  const describeReviewError = useCallback(
    (error: unknown) => requestError(error, onSessionExpired),
    [onSessionExpired],
  )

  const refresh = useCallback(async () => {
    setLoading(true)
    setListError('')
    try {
      const [nextTasks, nextProviders, nextProperties] = await Promise.all([
        listTasks({
          showDeleted,
          overdue: overdueOnly,
          propertyId: filterPropertyId ? Number(filterPropertyId) : undefined,
          ...(viewMode === 'week' ? { from: weekRange.from, to: weekRange.to } : {}),
        }),
        listActiveServiceProviders(),
        listProperties(),
      ])

      setTasks(nextTasks)
      setProviders(nextProviders)
      setProperties(nextProperties)
    } catch (error) {
      setListError(requestError(error, onSessionExpired))
    } finally {
      setLoading(false)
    }
  }, [onSessionExpired, showDeleted, overdueOnly, viewMode, weekRange.from, weekRange.to, filterPropertyId])

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh() }, 0)
    return () => window.clearTimeout(timer)
  }, [refresh])

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  async function openTask(id: number) {
    selectedIdRef.current = id
    const requestId = ++detailRequestRef.current
    setSelectedId(id)
    setDetail(null)
    setDetailError('')
    setProviderId('')
    setEditingAssignment(false)
    setSaveError('')
    setConfirmation(null)
    setDetailLoading(true)
    try {
      const nextDetail = await getTask(id)
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetail(nextDetail)
        setProviderId(
          nextDetail.service_provider_id === null ? '' : String(nextDetail.service_provider_id),
        )
      }
    } catch (error) {
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetailError(requestError(error, onSessionExpired))
        if (axios.isAxiosError(error) && error.response?.status === 404) void refresh()
      }
    } finally {
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetailLoading(false)
      }
    }
  }

  async function refreshDetail() {
    const id = selectedIdRef.current
    if (id === null) return
    const requestId = ++detailRequestRef.current
    setDetailLoading(true)
    setDetailError('')
    try {
      const nextDetail = await getTask(id)
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetail(nextDetail)
        setProviderId(
          nextDetail.service_provider_id === null ? '' : String(nextDetail.service_provider_id),
        )
      }
    } catch (error) {
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetailError(requestError(error, onSessionExpired))
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          setDetail(null)
          void refresh()
        }
      }
    } finally {
      if (requestId === detailRequestRef.current && selectedIdRef.current === id) {
        setDetailLoading(false)
      }
    }
  }

  function startAssignmentEdit() {
    if (!detail || saving || detailLoading || detailError) return

    setProviderId(
      detail.service_provider_id === null ? '' : String(detail.service_provider_id),
    )
    setSaveError('')
    setEditingAssignment(true)
  }

  function cancelAssignmentEdit() {
    if (saving) return

    setProviderId(
      detail?.service_provider_id == null ? '' : String(detail.service_provider_id),
    )
    setSaveError('')
    setEditingAssignment(false)
  }

  async function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail || !providerId) return
    const selectedProvider = providers.find((provider) => provider.id === Number(providerId))
    if (!selectedProvider) {
      setSaveError('Selecione um prestador ativo.')
      return
    }
    setSaving(true)
    setSaveError('')
    setConfirmation(null)
    try {
      const result = await assignTask(
        detail.id,
        selectedProvider.id,
        detail.assignment_version,
      )
      if (result.id !== detail.id || result.service_provider_id !== selectedProvider.id) {
        throw new Error('A API não confirmou a atribuição esperada.')
      }
      if (selectedIdRef.current === result.id) {
        setDetail((current) => {
          if (!current || current.id !== result.id) return current

          return {
            ...current,
            service_provider_id: result.service_provider_id,
            service_provider: selectedProvider.name,
          }
        })
        setEditingAssignment(false)
      }
      setConfirmation({
        taskId: result.id,
        providerId: result.service_provider_id,
        providerName: selectedProvider.name,
      })
      setAssignmentWarningsRevision((revision) => revision + 1)

    } catch (error) {
      setSaveError(requestError(error, onSessionExpired))
      return
    } finally {
      setSaving(false)
    }
    // A confirmação vem do PATCH; uma falha nos GET não desfaz a atribuição.
    await Promise.allSettled([refresh(), refreshDetail()])
  }

  async function handleTaskAction(action: 'complete' | 'cancel' | 'restore') {
    if (!detail) return

    if (
      action === 'cancel'
      && !window.confirm('Tem a certeza de que pretende cancelar esta tarefa?')
    ) {
      return
    }

    let completionReason = ''

    if (action === 'complete') {
      const input = window.prompt('Indica o motivo da conclusão pela gestão.')
      if (input === null) return

      completionReason = input.trim()
      if (!completionReason || completionReason.length > 500) {
        setTaskActionError('Indica um motivo com 1 a 500 caracteres.')
        return
      }
    }

    setTaskAction(action)
    setTaskActionError('')

    try {
      if (action === 'complete') await completeTask(detail.id, completionReason)
      if (action === 'cancel') await cancelTask(detail.id)
      if (action === 'restore') await restoreTask(detail.id)

      await Promise.allSettled([refresh(), refreshDetail()])
    } catch (error) {
      setTaskActionError(requestError(error, onSessionExpired))
    } finally {
      setTaskAction(null)
    }
  }

  const taskIdsInAssignmentReview = new Set(assignmentWarningTaskIds)

  const providerOptionsById = new Map(
  providers.map((provider) => [provider.id, provider.name]),
  )

  tasks.forEach((task) => {
    if (task.service_provider_id !== null && !providerOptionsById.has(task.service_provider_id)) {
      providerOptionsById.set(
        task.service_provider_id,
        task.service_provider ?? `Prestador #${task.service_provider_id}`,
      )
    }
  })

  const providerOptions = [...providerOptionsById]
    .map(([id, name]) => ({ id, name }))
    .sort((left, right) => left.name.localeCompare(right.name, 'pt'))

  const tasksMatchingFilters = tasks.filter((task) => {
    if (!filterProviderId) return true

    return task.service_provider_id === Number(filterProviderId)
  })

  const completedTasks = tasksMatchingFilters.filter((task) => task.status === 'completed')

  const tasksWithinDashboardWindow = tasksMatchingFilters.filter((task) => {
    if (task.status !== 'completed') return true

    if (task.missing_evidence) return true
    if (!task.completed_at) return true

    const completedAt = Date.parse(task.completed_at)
    if (!Number.isFinite(completedAt)) return true

    return currentTime - completedAt <= 30 * 60 * 1000
  })

  const tasksForCurrentView = showCompletedOnly
    ? completedTasks
    : tasksWithinDashboardWindow

  const tasksInCurrentList = tasksForCurrentView.filter(
    (task) => !taskIdsInAssignmentReview.has(task.id),
  )

  function isTaskSelectable(task: TaskSummary): boolean {
    return task.status === 'pending'
      || task.status === 'in_progress'
      || (task.status === 'completed' && task.missing_evidence)
  }

  function clearTaskSelection() {
    setSelectedTaskIds(new Set())
  }

  function toggleTaskSelection(id: number) {
    const task = tasksInCurrentList.find((item) => item.id === id)
    if (!task || !isTaskSelectable(task)) return

    setSelectedTaskIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllVisibleTasks() {
    const selectableIds = tasksInCurrentList
      .filter(isTaskSelectable)
      .map((task) => task.id)

    if (selectableIds.length === 0) return

    const allSelected = selectableIds.every((id) => selectedTaskIds.has(id))

    setSelectedTaskIds((current) => {
      const next = new Set(current)

      if (allSelected) {
        selectableIds.forEach((id) => next.delete(id))
      } else {
        selectableIds.forEach((id) => next.add(id))
      }

      return next
    })
  }

  async function handleCompleteSelected(acceptMissingEvidence = false) {
    const selectedTasks = tasksInCurrentList.filter((task) =>
      selectedTaskIds.has(task.id)
      && (
        task.status === 'pending'
        || task.status === 'in_progress'
        || (task.status === 'completed' && task.missing_evidence)
      ),
    )

    if (selectedTasks.length === 0) return

    const missingEvidenceTasks = selectedTasks.filter(
      (task) => task.status === 'completed' && task.missing_evidence,
    )

    if (missingEvidenceTasks.length > 0 && !acceptMissingEvidence) {
      const taskNames = missingEvidenceTasks
        .map((task) => `Tarefa #${task.id} — ${task.property ?? 'Imóvel sem nome'}`)
        .join('\n')

      const confirmed = window.confirm(
        `Estas tarefas foram concluídas sem evidência:\n\n${taskNames}\n\nAceitar a conclusão sem evidência?`,
      )

      if (!confirmed) return

      return handleCompleteSelected(true)
    }

    const input = window.prompt('Indica o motivo da conclusão em lote pela gestão.')
    if (input === null) return

    const reason = input.trim()

    if (!reason || reason.length > 500) {
      setBulkActionError('Indica um motivo com 1 a 500 caracteres.')
      return
    }

    setCompletingSelected(true)
    setBulkActionError('')

    try {
      await completeTasks(
        selectedTasks.map((task) => task.id),
        reason,
        missingEvidenceTasks.length > 0 && acceptMissingEvidence,
      )
      setSelectedTaskIds(new Set())
      await Promise.allSettled([refresh(), refreshDetail()])
    } catch (error) {
      setBulkActionError(requestError(error, onSessionExpired))
    } finally {
      setCompletingSelected(false)
    }
  }
    if (showReview) {
      return (
        <section className="tasks-page" aria-labelledby="tasks-review-title">
          <header className="tasks-heading">
            <h1 id="tasks-review-title">Revisão</h1>
            <Button variant="secondary" onClick={() => setShowReview(false)}>
              Voltar às tarefas
            </Button>
          </header>

          <TaskReviewQueue describeError={describeReviewError} />
        </section>
      )
    }

  return (
    <section className="tasks-page" aria-labelledby="tasks-title">
      <header className="tasks-heading">
        <div>
          <h1 id="tasks-title">Tarefas</h1>
          <p>Acompanhe as limpezas e inspeções da operação.</p>
        </div>

        <div className="tasks-actions">
          <Button
            variant="secondary"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? 'A atualizar...' : 'Atualizar'}
          </Button>

          <Button variant="secondary" onClick={() => setShowReview(true)}>
            Revisão
          </Button>

          <ManualInspectionForm onCreated={() => void refresh()} />
        </div>
      </header>

      <section className="tasks-toolbar task-filter-panel" aria-labelledby="task-filters-title">
        <div className="task-filter-header">
          <h2 id="task-filters-title">Filtrar tarefas</h2>

          <button
            type="button"
            className="task-filter-reset"
            disabled={
              !showCompletedOnly
              && !overdueOnly
              && !showDeleted
              && !filterProviderId
              && !filterPropertyId
            }
            onClick={() => {
              clearTaskSelection()
              setShowCompletedOnly(false)
              setOverdueOnly(false)
              setShowDeleted(false)
              setFilterProviderId('')
              setFilterPropertyId('')
            }}
          >
            Limpar filtros
          </button>
        </div>

        <div className="task-filter-selects">
          <label>
            <span>Prestador atual</span>
            <select
              value={filterProviderId}
              onChange={(event) => {
                clearTaskSelection()
                setFilterProviderId(event.target.value)
              }}
            >
              <option value="">Todos os prestadores</option>
              {providerOptions.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Imóvel</span>
            <select
              value={filterPropertyId}
              onChange={(event) => {
                clearTaskSelection()
                setFilterPropertyId(event.target.value)
              }}
            >
              <option value="">Todos os imóveis</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name} — {property.address}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="task-filter-bottom">
          <div className="task-quick-group" role="group" aria-labelledby="task-quick-title">
            <span id="task-quick-title">Estado rápido</span>
            <div className="task-quick-filters">

            <button
              type="button"
              aria-pressed={showCompletedOnly}
              onClick={() => {
                clearTaskSelection()
                setShowCompletedOnly(!showCompletedOnly)
              }}
            >
              Concluídas
            </button>

            <button
              type="button"
              aria-pressed={overdueOnly}
              onClick={() => {
                clearTaskSelection()
                setOverdueOnly(!overdueOnly)
              }}
            >
              Atrasadas
            </button>

            <label className="task-filter-option">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(event) => {
                  clearTaskSelection()
                  setShowDeleted(event.target.checked)
                }}
              />
              Mostrar apagadas
            </label>
            </div>
          </div>

          <div className="task-view-controls" role="group" aria-label="Apresentação das tarefas">
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              Lista
            </button>

            <button
              type="button"
              aria-pressed={viewMode === 'week'}
              onClick={() => setViewMode('week')}
            >
              Semana
            </button>
          </div>
        </div>
      </section>

      {viewMode === 'week' && (
        <div className="task-week-controls">
          <strong>{weekLabel}</strong>

          <div className="tasks-actions">
            <Button
              variant="secondary"
              onClick={() =>
                setWeekAnchor(shiftTaskWeek(weekAnchor, -1))
              }
            >
              Anterior
            </Button>

            <Button
              variant="secondary"
              onClick={() => setWeekAnchor(new Date())}
            >
              Hoje
            </Button>

            <Button
              variant="secondary"
              onClick={() =>
                setWeekAnchor(shiftTaskWeek(weekAnchor, 1))
              }
            >
              Seguinte
            </Button>
          </div>
        </div>
      )}

      <AssignmentWarnings
        refreshToken={tasks}
        assignmentRevision={assignmentWarningsRevision}
        onOpenTask={(id) => void openTask(id)}
        onSessionExpired={onSessionExpired}
        onTaskIdsChange={setAssignmentWarningTaskIds}
      />

      {confirmation && <Message type="success">A API confirmou a atribuição da tarefa #{confirmation.taskId} a {confirmation.providerName} (prestador #{confirmation.providerId}).</Message>}

      {bulkActionError && <Message type="error">{bulkActionError}</Message>}

      <div className="tasks-actions task-results-toolbar mb-1">
        <Button
          variant="secondary"
          onClick={toggleSelectAllVisibleTasks}
          disabled={completingSelected || !tasksInCurrentList.some(isTaskSelectable)}
        >
          {tasksInCurrentList
            .filter(isTaskSelectable)
            .every((task) => selectedTaskIds.has(task.id))
            ? 'Desmarcar todas'
            : 'Selecionar todas'}
        </Button>

        {selectedTaskIds.size > 0 && (
          <>
            <Button
              onClick={() => void handleCompleteSelected()}
              loading={completingSelected}
              disabled={completingSelected}
            >
              Concluir selecionadas ({selectedTaskIds.size})
            </Button>
            <Button
              variant="secondary"
              onClick={() => setSelectedTaskIds(new Set())}
              disabled={completingSelected}
            >
              Limpar seleção
            </Button>
          </>
        )}
        {viewMode === 'list' && !loading && !listError && (
          <p className="task-results-count" role="status">
            A mostrar <strong>{tasksInCurrentList.length}</strong>{' '}
            {tasksInCurrentList.length === 1 ? 'tarefa' : 'tarefas'}
          </p>
        )}
      </div>

      {loading && <Message type="info">A carregar tarefas e prestadores...</Message>}
      {listError && <Message type="error">{listError} <button type="button" onClick={() => void refresh()}>Tentar novamente</button></Message>}
      {viewMode === 'list' && !loading && !listError && tasks.length === 0 && (
        detailError
          ? <Message type="error">{detailError} <button type="button" onClick={() => { void Promise.allSettled([refresh(), refreshDetail()]) }}>Tentar novamente</button></Message>
          : <Message type="info">Ainda não existem tarefas.</Message>
      )}
      {!loading && !listError && (viewMode === 'week' || tasks.length > 0) && (
        <div className={viewMode === 'week' ? 'tasks-layout tasks-layout-week' : 'tasks-layout'}>
          
          <div>
            {viewMode === 'list' ? (
              tasksInCurrentList.length === 0 ? (
                <Message type="info">
                  {tasks.length > 0
                    ? 'As tarefas que precisam de revisão aparecem apenas em “Atribuições a rever”.'
                    : 'Não há tarefas para mostrar.'}
                </Message>
              ) : (
                <TaskListView
                  tasks={tasksInCurrentList}
                  selectedId={selectedId}
                  onOpenTask={(id) => void openTask(id)}
                  dateLabel={dateLabel}
                  statusLabel={statusLabel}
                  typeLabel={typeLabel}
                  selectedTaskIds={selectedTaskIds}
                  onToggleTaskSelection={toggleTaskSelection}
                />
              )
            ) : (
              <TaskWeekAgenda
                tasks={tasksInCurrentList}
                weekStart={weekRange.start}
                selectedId={selectedId}
                onOpenTask={(id) => void openTask(id)}
                timeLabel={timeLabel}
                dateLabel={dateLabel}
                statusLabel={statusLabel}
                typeLabel={typeLabel}
                selectedTaskIds={selectedTaskIds}
                onToggleTaskSelection={toggleTaskSelection}
              />
            )}
          </div>
          
          <div>
          <TaskDetailPanel
            selectedId={selectedId}
            detail={detail}
            currentTime={currentTime}
            detailLoading={detailLoading}
            detailError={detailError}
            onRetryDetail={() => void refreshDetail()}
            dateLabel={dateLabel}
            typeLabel={typeLabel}
            taskActionError={taskActionError}
            taskAction={taskAction}
            onTaskAction={(action) => void handleTaskAction(action)}
            saving={saving}
            providers={providers}
            providerId={providerId}
            editingAssignment={editingAssignment}
            onEditAssignment={startAssignmentEdit}
            onCancelAssignment={cancelAssignmentEdit}
            onProviderChange={setProviderId}
            saveError={saveError}
            onAssign={(event) => void handleAssign(event)}
          />
          </div>
        </div>
      )}
    </section>
  )
}