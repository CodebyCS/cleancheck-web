import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../Button'
import { Message } from '../Message'
import type { ServiceProvider } from '../../services/serviceProviders'
import {
  getTaskEvidenceFile,
  listTaskEvidence,
} from '../../services/tasks'
import type { TaskDetail, TaskEvidence } from '../../services/tasks'

type TaskAction = 'complete' | 'cancel' | 'restore'

type Props = {
  selectedId: number | null
  detail: TaskDetail | null
  currentTime: number
  detailLoading: boolean
  detailError: string
  onRetryDetail: () => void
  dateLabel: (value: string | null) => string
  typeLabel: (type: string) => string
  taskActionError: string
  taskAction: TaskAction | null
  onTaskAction: (action: TaskAction) => void
  saving: boolean
  providers: ServiceProvider[]
  providerId: string
  editingAssignment: boolean
  onEditAssignment: () => void
  onCancelAssignment: () => void
  onProviderChange: (value: string) => void
  saveError: string
  onAssign: (event: FormEvent<HTMLFormElement>) => void
}

type EvidencePreview = TaskEvidence & {
  previewUrl: string
}

const taskStatusLabels: Record<string, string> = {
  pending: 'Pendente',
  in_progress: 'Em curso',
  completed: 'Concluída',
  rejected: 'Rejeitada',
  cancelled: 'Cancelada',
}

export function TaskDetailPanel({
  selectedId,
  detail,
  currentTime,
  detailLoading,
  detailError,
  onRetryDetail,
  dateLabel,
  typeLabel,
  taskActionError,
  taskAction,
  onTaskAction,
  saving,
  providers,
  providerId,
  editingAssignment,
  onEditAssignment,
  onCancelAssignment,
  onProviderChange,
  saveError,
  onAssign,
}: Props) {

    const [evidenceState, setEvidenceState] = useState<{
      taskId: number
      items: EvidencePreview[]
      error: string
    } | null>(null)

    const taskId = detail?.id ?? null
    const evidence = evidenceState?.taskId === taskId ? evidenceState.items : []
    const evidenceError = evidenceState?.taskId === taskId ? evidenceState.error : ''
    const evidenceLoading =
      taskId !== null && evidenceState?.taskId !== taskId

    useEffect(() => {
      let cancelled = false
      const previewUrls: string[] = []

      if (taskId === null) {
        return () => {
          cancelled = true
        }
      }

      void listTaskEvidence(taskId)
        .then(async (items) => {
          const previews = await Promise.all(
            items.map(async (item) => {
              const blob = await getTaskEvidenceFile(item.file_url)
              const previewUrl = URL.createObjectURL(blob)
              previewUrls.push(previewUrl)

              return { ...item, previewUrl }
            }),
          )

          if (!cancelled) {
            setEvidenceState({ taskId, items: previews, error: '' })
          }
        })
        .catch(() => {
          if (!cancelled) {
            setEvidenceState({
              taskId,
              items: [],
              error: 'Não foi possível carregar os ficheiros desta tarefa.',
            })
          }
        })

      return () => {
        cancelled = true
        previewUrls.forEach((url) => URL.revokeObjectURL(url))
      }
    }, [taskId])

    const completionNotYetAvailable = detail !== null && currentTime < Date.parse(detail.scheduled_start_at)

  return (
    <>
      <h3>Detalhe</h3>

      <div className="task-detail">

      {selectedId === null && (
        <p>Selecione uma tarefa para ver o detalhe e atribuir um prestador.</p>
      )}

      {detailLoading && <Message type="info">A carregar detalhe...</Message>}

      {detailError && (
        <Message type="error">
          {detailError}{' '}
          <button type="button" onClick={onRetryDetail}>
            Tentar novamente
          </button>
        </Message>
      )}

      {detail && !detailLoading && (
        <>
          <header className="task-detail-header">
            <div>
              <h4>{typeLabel(detail.type)} <span>#{detail.id}</span></h4>
              <p>Reserva #{detail.booking_id} · {detail.property ?? 'Imóvel sem nome'}</p>
            </div>

            <span className="task-detail-status" data-status={detail.status}>
              {taskStatusLabels[detail.status] ?? detail.status}
            </span>
          </header>

          <div className="task-detail-grid">
            <section className="task-detail-card">
              <h4>Localização e reserva</h4>
              <dl className="task-fields">
                <dt>Imóvel</dt>
                <dd>{detail.property ?? 'Imóvel sem nome'}</dd>
                <dt>Morada</dt>
                <dd>{detail.property_address ?? 'Não disponível'}</dd>
                <dt>Reserva associada</dt>
                <dd>#{detail.booking_id}</dd>
              </dl>
            </section>

            <section className="task-detail-card">
              <h4>Horários e execução</h4>
              <dl className="task-fields">
                <dt>Janela prevista</dt>
                <dd>
                  {dateLabel(detail.scheduled_start_at)}
                  {detail.scheduled_end_at && <> – {dateLabel(detail.scheduled_end_at)}</>}
                </dd>
                <dt>Início real</dt>
                <dd>{detail.started_at ? dateLabel(detail.started_at) : '—'}</dd>
                <dt>Conclusão real</dt>
                <dd>{detail.completed_at ? dateLabel(detail.completed_at) : '—'}</dd>
              </dl>
            </section>
          </div>
          <section className="task-detail-card task-detail-assignment">
            <h4>Prestador e atribuição</h4>

            <dl className="task-fields">
              <dt>Prestador responsável</dt>
              <dd>
                {detail.service_provider
                  ?? (detail.service_provider_id === null
                    ? 'Não atribuído'
                    : `Prestador #${detail.service_provider_id}`)}
              </dd>

              <dt>Notas do prestador</dt>
              <dd>{detail.provider_notes?.trim() || 'Sem notas registadas'}</dd>
            </dl>

          {detail.service_provider_id !== null && !editingAssignment ? (
          <div>

            <Button
              type="button"
              variant="secondary"
              disabled={saving || Boolean(detailError)}
              onClick={onEditAssignment}
            >
              Editar atribuição
            </Button>
          </div>
        ) : (
          <form className="task-assignment-form" onSubmit={onAssign}>
            <label htmlFor="task-provider">Prestador ativo</label>

            <select
              id="task-provider"
              value={providerId}
              required
              disabled={saving || providers.length === 0}
              onChange={(event) => onProviderChange(event.target.value)}
            >
              <option value="">Selecione um prestador</option>

              {detail.service_provider_id !== null
                && !providers.some((provider) => provider.id === detail.service_provider_id) && (
                  <option value={detail.service_provider_id} disabled>
                    {detail.service_provider ?? `Prestador #${detail.service_provider_id}`}
                    {' — indisponível'}
                  </option>
                )}

              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name} — {provider.email}
                </option>
              ))}
            </select>

            {providers.length === 0 && (
              <p>Não existem prestadores ativos disponíveis.</p>
            )}

            {saveError && <Message type="error">{saveError}</Message>}

            <div className="tasks-actions">
              <Button
                type="submit"
                loading={saving}
                disabled={
                  saving
                  || Boolean(detailError)
                  || !providers.some((provider) => String(provider.id) === providerId)
                  || providerId === String(detail.service_provider_id)
                }
              >
                Confirmar atribuição
              </Button>

              {editingAssignment && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={onCancelAssignment}
                >
                  Cancelar
                </Button>
              )}
            </div>
          </form>
)}
          </section>
          <section className="task-evidence task-detail-card">
            <h4>Fotos e vídeos enviados</h4>

            {evidenceLoading && (
              <Message type="info">A carregar ficheiros...</Message>
            )}

            {evidenceError && (
              <Message type="error">{evidenceError}</Message>
            )}

            {!evidenceLoading && !evidenceError && evidence.length === 0 && (
              <p className="task-detail-empty">Nenhum ficheiro enviado para esta tarefa.</p>
            )}

            {evidence.map((item) => (
              <figure key={item.id} className="task-evidence-item">
                {item.kind === 'photo' ? (
                  <img
                    src={item.previewUrl}
                    alt={item.original_name}
                    loading="lazy"
                  />
                ) : (
                  <video
                    src={item.previewUrl}
                    controls
                    preload="metadata"
                    aria-label={item.original_name}
                  />
                )}
                <figcaption>{item.original_name}</figcaption>
              </figure>
            ))}
          </section>

          <footer className="task-detail-footer">
            <div className="task-detail-footer-meta">
              {detail.status === 'pending' && !detail.deleted_at && (
                <Button
                  type="button"
                  variant="secondary"
                  className="task-detail-cancel"
                  loading={taskAction === 'cancel'}
                  disabled={taskAction !== null}
                  onClick={() => onTaskAction('cancel')}
                >
                  Cancelar tarefa
                </Button>
              )}

              <p className="task-limitation">
                Atualizado em {dateLabel(detail.updated_at)}
              </p>
            </div>

            {taskActionError && <Message type="error">{taskActionError}</Message>}

            <div className="task-actions">
              {detail.deleted_at && (
                <Button
                  type="button"
                  variant="secondary"
                  loading={taskAction === 'restore'}
                  disabled={taskAction !== null}
                  onClick={() => onTaskAction('restore')}
                >
                  Restaurar tarefa
                </Button>
              )}

              {(detail.status === 'pending' || detail.status === 'in_progress') && !detail.deleted_at && (
                <>
                  {completionNotYetAvailable && (
                    <span className="task-limitation">
                      Disponível em {dateLabel(detail.scheduled_start_at)}
                    </span>
                  )}

                  <Button
                    type="button"
                    loading={taskAction === 'complete'}
                    disabled={completionNotYetAvailable || taskAction !== null}
                    onClick={() => onTaskAction('complete')}
                  >
                    Concluir tarefa
                  </Button>
                </>
              )}
            </div>
          </footer>          
        </>
      )}
    </div>
  </>
  )
}