import { api } from '../api'

export type ReviewDecision = 'approve' | 'reject'

export type ReviewExecution = {
  id: number
  task_id: number
  confirmed_at: string | null
  observations: string | null
  responses: Array<{ key: string; value: string | number | boolean | null }>
  evidence_ids: number[]
}

export type ReviewQueuePage = {
  data: ReviewExecution[]
  current_page: number
  last_page: number
}

export async function listReviewQueue(page: number, signal: AbortSignal): Promise<ReviewQueuePage> {
  const response = await api.get<ReviewQueuePage>('/api/task-executions/review-queue', {
    params: { page },
    signal,
  })

  return response.data
}

export async function reviewExecution(
  execution: ReviewExecution,
  decision: ReviewDecision,
  reason: string,
): Promise<void> {
  await api.get('/sanctum/csrf-cookie')
  await api.post(
    `/api/tasks/${execution.task_id}/executions/${execution.id}/${decision}`,
    { reason },
  )
}