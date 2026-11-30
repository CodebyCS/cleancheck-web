import { useEffect, useState } from 'react'
import axios from 'axios'
import { getTask, getTaskEvidenceFile, listTaskEvidence } from '../../services/tasks'
import type { TaskDetail, TaskEvidence } from '../../services/tasks'
import { listReviewQueue, reviewExecution } from '../../services/taskReviews'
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
        <>
          <ul>
            {queue.data.map((execution) => (
              <li key={execution.id}>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={selected?.id === execution.id}
                  onClick={() => selectExecution(execution)}
                >
                  Tarefa #{execution.task_id} · Execução #{execution.id}
                  {execution.confirmed_at && (
                    <> · {new Date(execution.confirmed_at).toLocaleString('pt-PT')}</>
                  )}
                </button>
              </li>
            ))}
          </ul>

          <div className="tasks-actions">
            <button
              type="button"
              disabled={saving || queue.current_page <= 1}
              onClick={() => changePage(queue.current_page - 1)}
            >
              Anterior
            </button>
            <span>Página {queue.current_page} de {queue.last_page}</span>
            <button
              type="button"
              disabled={saving || queue.current_page >= queue.last_page}
              onClick={() => changePage(queue.current_page + 1)}
            >
              Seguinte
            </button>
          </div>
        </>
      )}

      {selected && (
        <section aria-labelledby="review-detail-title">
          <h3 id="review-detail-title">Execução #{selected.id}</h3>
          {detailError && <p role="alert">{detailError}</p>}
          {!detail && !detailError && <p role="status">A carregar o detalhe…</p>}

          {detail && (
            <>
              <p>{detail.task.property ?? `Tarefa #${detail.task.id}`}</p>
              {selected.observations && <p>{selected.observations}</p>}

              <h4>Checklist</h4>
              {selected.responses.length === 0 && <p>Sem respostas registadas.</p>}
              <dl>
                {selected.responses.map(({ key, value }) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{responseLabel(value)}</dd>
                  </div>
                ))}
              </dl>

              <h4>Provas</h4>
              {detail.evidence.length === 0 && <p>Sem provas disponíveis.</p>}
              <ul>
                {detail.evidence.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => void downloadEvidence(item)}>
                      Descarregar {item.original_name}
                    </button>
                  </li>
                ))}
              </ul>

              <label htmlFor="execution-review-reason">Motivo</label>
              <textarea
                id="execution-review-reason"
                value={reason}
                maxLength={500}
                disabled={saving}
                onChange={(event) => setReason(event.target.value)}
              />

              <div className="tasks-actions">
                <button type="button" disabled={saving} onClick={() => void decide('approve')}>
                  Aprovar
                </button>
                <button type="button" disabled={saving} onClick={() => void decide('reject')}>
                  Rejeitar
                </button>
              </div>

              {actionError && <p role="alert">{actionError}</p>}
            </>
          )}
        </section>
      )}
    </section>
  )
}