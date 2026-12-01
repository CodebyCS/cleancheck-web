import { api } from '../api'

export type TaskSummary = {
  id: number
  property: string | null
  type: string
  scheduled_start_at: string
  status: string
  booking_id: number
  service_provider_id: number | null
  service_provider: string | null
  provider_notes: string | null
  is_overdue: boolean
  missing_evidence: boolean
  completed_at: string | null
  completed_by: string | null
  updated_at: string
  deleted_at: string | null
  evidence_accepted_at: string | null
  evidence_accepted_by: string | null
}

export type TaskDetail = TaskSummary & {
  property_address: string | null
  scheduled_end_at: string | null
  started_at: string | null
  assignment_version: number
}

export type TaskEvidence = {
  id: number
  kind: 'photo' | 'video'
  mime_type: string
  size_bytes: number
  original_name: string
  created_at: string
  file_url: string
}

export type AssignmentResult = {
  id: number
  service_provider_id: number
  status: string
}

export type TaskListOptions = {
  showDeleted?: boolean
  from?: string
  to?: string
  propertyId?: number
  unassigned?: boolean
  overdue?: boolean
}

type TaskListResponse = {
  data: TaskSummary[]
  meta: {
    last_page: number
  }
}

export async function listTasks(options: TaskListOptions = {}): Promise<TaskSummary[]> {
  const params: Record<string, string | number | boolean> = {
    per_page: 100,
    ...(options.showDeleted ? { deleted: 'only' } : {}),
    ...(options.from ? { from: options.from } : {}),
    ...(options.to ? { to: options.to } : {}),
    ...(options.propertyId ? { property_id: options.propertyId } : {}),
    ...(options.unassigned ? { unassigned: 1} : {}),
    ...(options.overdue ? { overdue: 1} : {}),
  }

  const firstResponse = await api.get<TaskListResponse>('/api/tasks', {
    params: { ...params, page: 1 },
  })

  const tasks = [...firstResponse.data.data]
  const lastPage = firstResponse.data.meta.last_page

  for (let page = 2; page <= lastPage; page += 1) {
    const response = await api.get<TaskListResponse>('/api/tasks', {
      params: { ...params, page },
    })

    tasks.push(...response.data.data)
  }

  return tasks
}

export async function createManualInspection(bookingId: number): Promise<TaskDetail> {
  await api.get('/sanctum/csrf-cookie')

  const response = await api.post<{ data: TaskDetail }>('/api/tasks', {
    booking_id: bookingId,
  })

  return response.data.data
}

export async function getTask(id: number): Promise<TaskDetail> {
  const response = await api.get<{ data: TaskDetail }>(`/api/tasks/${id}`)
  return response.data.data
}

export async function listTaskEvidence(taskId: number): Promise<TaskEvidence[]> {
  const response = await api.get<{ data: TaskEvidence[] }>(
    `/api/tasks/${taskId}/evidence`,
  )

  return response.data.data
}

export async function getTaskEvidenceFile(fileUrl: string): Promise<Blob> {
  const response = await api.get<Blob>(fileUrl, {
    responseType: 'blob',
  })

  return response.data
}

export async function assignTask(
  id: number,
  providerId: number,
  expectedAssignmentVersion: number,
): Promise<AssignmentResult> {
  await api.get('/sanctum/csrf-cookie')

  const form = new URLSearchParams({
    _method: 'PATCH',
    service_provider_id: String(providerId),
    expected_assignment_version: String(expectedAssignmentVersion),
  })

  const response = await api.post<{
    data: Omit<AssignmentResult, 'service_provider_id'> & {
      service_provider_id: number | string
    }
  }>(`/api/tasks/${id}`, form)

  const assignment = response.data.data

  return {
    ...assignment,
    service_provider_id: Number(assignment.service_provider_id),
  }
}

export async function completeTask(id: number, reason: string): Promise<TaskDetail> {
  await api.get('/sanctum/csrf-cookie')
  const response = await api.post<{ data: TaskDetail }>(
    `/api/tasks/${id}/complete`,
    { reason },
  )
  return response.data.data
}

export async function cancelTask(id: number): Promise<void> {
  await api.get('/sanctum/csrf-cookie')
  await api.post(`/api/tasks/${id}/cancel`)
}

export async function restoreTask(id: number): Promise<TaskDetail> {
  await api.get('/sanctum/csrf-cookie')
  const response = await api.post<{ data: TaskDetail }>(`/api/tasks/${id}/restore`)
  return response.data.data
}

export async function completeTasks(
  taskIds: number[],
  reason: string,
  acceptMissingEvidence = false,
): Promise<TaskDetail[]> {
  await api.get('/sanctum/csrf-cookie')

  const response = await api.post<{ data: TaskDetail[] }>(
    '/api/tasks/complete-many',
    {
      task_ids: taskIds,
      reason,
      ...(acceptMissingEvidence ? { accept_missing_evidence: true } : {}),
    },
  )

  return response.data.data
}