import { useEffect, useState } from 'react'
import axios from 'axios'
import { getTask, getTaskEvidenceFile, listTaskEvidence } from '../../services/tasks'
import type { TaskDetail, TaskEvidence } from '../../services/tasks'
import { listReviewQueue, reviewExecution } from '../../services/taskReviews'
import { Button } from '../Button'
import type {
  ReviewDecision,
  ReviewExecution,
  ReviewQueuePage,
} from '../../services/taskReviews'

type Props = {
  describeError: (error: unknown) => string
}

type ReviewDetail = {
  task: TaskDetail
  evidence: TaskEvidence[]
}

function checklistLabel(key: string): string {
  if (key === 'kitchen_clean') return 'Cozinha limpa'
  return key.replaceAll('_', ' ')
}

function responseLabel(value: ReviewExecution['responses'][number]['value']): string {
  if (value === true) return 'Sim'
  if (value === false) return 'Não'
  return value === null ? 'Sem resposta' : String(value)
}

export function TaskReviewQueue({ describeError }: Props) {
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [queue, setQueue] = useState<ReviewQueuePage | null>(null)
  const [queueError, setQueueError] = useState('')
  const [selected, setSelected] = useState<ReviewExecution | null>(null)
  const [detail, setDetail] = useState<ReviewDetail | null>(null)
  const [detailError, setDetailError] = useState('')
  const [reason, setReason] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    void listReviewQueue(page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return

        if (page > result.last_page) {
          setPage(result.last_page)
          return
        }

        setQueue(result)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setQueueError(describeError(error))
      })

    return () => controller.abort()
  }, [page, revision, describeError])

  useEffect(() => {
    if (!selected) return
    let active = true

    void Promise.all([
      getTask(selected.task_id),
      listTaskEvidence(selected.task_id),
    ]).then(([task, evidence]) => {
      if (!active) return

      const evidenceIds = new Set(selected.evidence_ids)
      setDetail({ task, evidence: evidence.filter((item) => evidenceIds.has(item.id)) })
    }).catch((error: unknown) => {
      if (active) setDetailError(describeError(error))
    })

    return () => { active = false }
  }, [selected, describeError])

  function selectExecution(execution: ReviewExecution | null) {
    setSelected(execution)
    setDetail(null)
    setDetailError('')
    setReason('')
    setActionError('')
  }

  function reloadQueue() {
    setQueue(null)
    setQueueError('')
    setRevision((current) => current + 1)
  }

  function changePage(nextPage: number) {
    selectExecution(null)
    setQueue(null)
    setQueueError('')
    setPage(nextPage)
  }

  async function decide(decision: ReviewDecision) {
    if (!selected || saving) return

    const text = reason.trim()

    if (!text || text.length > 500) {
      setActionError('Indica um motivo com 1 a 500 caracteres.')
      return
    }

    setSaving(true)
    setActionError('')
    setNotice('')

    try {
      await reviewExecution(selected, decision, text)
      setNotice(decision === 'approve' ? 'Execução aprovada.' : 'Execução rejeitada.')
      selectExecution(null)
      reloadQueue()
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setNotice('A execução já foi revista. A fila foi atualizada.')
        selectExecution(null)
        reloadQueue()
      } else {
        setActionError(describeError(error))
      }
    } finally {
      setSaving(false)
    }
  }

  async function downloadEvidence(item: TaskEvidence) {
    setActionError('')

    try {
      const blob = await getTaskEvidenceFile(item.file_url)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = item.original_name
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setActionError(describeError(error))
    }
  }

  return (
    <section aria-labelledby="review-queue-title">
      <h2 id="review-queue-title">Execuções por rever</h2>

      {notice && <p role="status">{notice}</p>}
      {queueError && (
        <>
          <p role="alert">{queueError}</p>
          <button type="button" onClick={reloadQueue}>Tentar novamente</button>
        </>
      )}
      {!queue && !queueError && <p role="status">A carregar a fila…</p>}
      {queue?.data.length === 0 && <p>Sem execuções por rever.</p>}

      {queue && queue.data.length > 0 && (
        <div className="task-review-list-card">
          <ul className="task-review-list">
            {queue.data.map((execution) => (
              <li key={execution.id}>
                <button
                  type="button"
                  className="task-item"
                  disabled={saving}
                  aria-current={selected?.id === execution.id ? 'true' : undefined}
                  onClick={() => selectExecution(execution)}
                >
                  <strong>Tarefa #{execution.task_id}</strong>
                  <span>
                    Execução #{execution.id}
                    {execution.confirmed_at && (
                      <> · {new Date(execution.confirmed_at).toLocaleString('pt-PT')}</>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="tasks-actions task-review-pagination">
            <Button
              variant="secondary"
              disabled={saving || queue.current_page <= 1}
              onClick={() => changePage(queue.current_page - 1)}
            >
              Anterior
            </Button>

            <span>Página {queue.current_page} de {queue.last_page}</span>

            <Button
              variant="secondary"
              disabled={saving || queue.current_page >= queue.last_page}
              onClick={() => changePage(queue.current_page + 1)}
            >
              Seguinte
            </Button>
          </div>
        </div>
      )}

      {selected && (
        <section className="task-detail task-review-detail" aria-labelledby="review-detail-title">
          <header className="task-detail-header">
            <div>
              <h4 id="review-detail-title">Execução #{selected.id}</h4>
              <p>
                Tarefa #{selected.task_id}
                {detail?.task.property && ` · ${detail.task.property}`}
              </p>
            </div>
          </header>

          {detailError && <p role="alert">{detailError}</p>}
          {!detail && !detailError && <p role="status">A carregar o detalhe…</p>}

          {detail && (
            <>
              <div className="task-detail-grid">
                <section className="task-detail-card">
                  <h4>Checklist</h4>
                  {selected.responses.length === 0 ? (
                    <p>Sem respostas registadas.</p>
                  ) : (
                    <dl className="task-fields">
                      {selected.responses.map(({ key, value }) => (
                        <div className="task-review-field" key={key}>
                          <dt>{checklistLabel(key)}</dt>
                          <dd>{responseLabel(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>

                <section className="task-detail-card">
                  <h4>Observações</h4>
                  <p>{selected.observations || 'Sem observações registadas.'}</p>
                </section>
              </div>

              <section className="task-detail-card">
                <h4>Fotos e vídeos enviados</h4>
                {detail.evidence.length === 0 ? (
                  <p className="task-detail-empty">Sem provas disponíveis.</p>
                ) : (
                  <ul className="task-review-files">
                    {detail.evidence.map((item) => (
                      <li key={item.id}>
                        <Button variant="secondary" onClick={() => void downloadEvidence(item)}>
                          Descarregar {item.original_name}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="task-detail-card">
                <h4><label htmlFor="execution-review-reason">Motivo da decisão</label></h4>
                <textarea
                  id="execution-review-reason"
                  className="task-review-reason"
                  value={reason}
                  rows={3}
                  maxLength={500}
                  disabled={saving}
                  onChange={(event) => setReason(event.target.value)}
                />
                {actionError && <p role="alert">{actionError}</p>}
              </section>

              <footer className="task-detail-footer">
                <div className="task-detail-footer-meta">
                  <Button
                    variant="secondary"
                    className="task-detail-cancel"
                    disabled={saving}
                    onClick={() => void decide('reject')}
                  >
                    Rejeitar
                  </Button>
                </div>
                <div className="task-actions">
                  <Button disabled={saving} onClick={() => void decide('approve')}>
                    Aprovar
                  </Button>
                </div>
              </footer>
            </>
          )}
        </section>
      )}
    </section>
  )
}