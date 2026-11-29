/** `GET /api/admin/overview/` 的响应；只有 staff 账号能拿到。 */
export interface AdminOverviewCategory {
  value: string
  label: string
  count: number
}

export interface AdminOverviewTicket {
  id: string
  title: string
  category: string
  category_label: string
  severity: string
  severity_label: string
  status: string
  status_label: string
  player_name: string
  created_at: string
}

export interface AdminOverview {
  user_count: number
  cloud_save_count: number
  ticket_count: number
  open_ticket_count: number
  categories: AdminOverviewCategory[]
  latest_tickets: AdminOverviewTicket[]
}
