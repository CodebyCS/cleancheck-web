import type { TaskSummary } from '../../services/tasks'

type Props = {
  tasks: TaskSummary[]
  selectedId: number | null
  onOpenTask: (id: number) => void
  dateLabel: (value: string | null) => string
  statusLabel: (status: string) => string
  typeLabel: (type: string) => string
  selectedTaskIds: Set<number>
  onToggleTaskSelection: (id: number) => void
}

export function TaskListView({
  tasks,
  selectedId,
  onOpenTask,
  dateLabel,
  statusLabel,
  selectedTaskIds,
  onToggleTaskSelection,
  typeLabel,
}: Props) {
  return (
    <>
      <h3>Lista</h3>

      <ul className="tasks-list">
        {tasks.map((task) => (
          <li key={task.id}>
            <div className='task-selectable-card'>
              {(task.status === 'pending' || task.status === 'in_progress' || task.status === 'completed' && task.missing_evidence) && (
                <label className='task-select-control'>
                  <input
                    type="checkbox"
                    checked={selectedTaskIds.has(task.id)}
                    onChange={() => onToggleTaskSelection(task.id)}
                    aria-label={`Selecionar tarefa #${task.id}`}
                  />
                </label>
              )}
              <button
                type="button"
                className={[
                  'task-item',
                  task.is_overdue ? 'task-overdue' : '',
                  task.missing_evidence ? 'task-missing-video' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-current={selectedId === task.id ? 'true' : undefined}
                onClick={() => onOpenTask(task.id)}
              >
                <span className="task-list-card-header">
                <span className="task-list-card-title">
                  <strong>{task.property ?? 'Imóvel sem nome'}</strong>
                  <span className="task-list-card-id">#{task.id}</span>
                </span>

                <span className="task-detail-status" data-status={task.status}>
                  {statusLabel(task.status)}
                </span>
              </span>

              <span className="task-list-card-schedule">
                {typeLabel(task.type)} · <strong>{dateLabel(task.scheduled_start_at)}</strong>
              </span>

              <span className="task-list-card-meta">
                <span>{task.service_provider ?? 'Sem prestador atribuído'}</span>
                <span>Reserva #{task.booking_id}</span>
              </span>

              {(task.missing_evidence || task.is_overdue || task.completed_at) && (
                <span className="task-list-card-meta">
                  {task.missing_evidence && (
                    <span className="task-missing-video-label">Falta evidência</span>
                  )}
                  {task.is_overdue && <span className="task-overdue-label">Em atraso</span>}
                  {task.completed_at && (
                    <span>
                      Concluída em {dateLabel(task.completed_at)}
                      {task.completed_by ? ` por ${task.completed_by}` : ''}
                    </span>
                  )}
                </span>
              )}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}