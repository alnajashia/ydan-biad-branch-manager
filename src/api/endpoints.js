import { api, qs } from './client';

// ---------- auth ----------
export const authApi = {
  login: (phone, password) => api('/login', { method: 'POST', body: { phone, password }, auth: false }),
  logout: () => api('/logout', { method: 'POST' }),
  me: () => api('/user'),
};

// ---------- employees (manager: own branch only; delete is admin-only) ----------
export const employeesApi = {
  list: (page = 1, perPage = 100) => api(`/employees${qs({ page, per_page: perPage })}`),
  get: (id) => api(`/employees/${id}`),
  create: (body) => api('/employees', { method: 'POST', body }),
  update: (id, body) => api(`/employees/${id}`, { method: 'PATCH', body }),
  myProfile: () => api('/employee/profile'),
};

// ---------- trips ----------
// NOTE: GET /trips is unscoped server-side (any staff role lists every
// trip); the UI filters to trips touching the user's own branch, and all
// mutations are branch-checked server-side (TripAuthorizer).
export const tripsApi = {
  list: (params = {}) => api(`/trips${qs({ per_page: 25, ...params })}`),
  get: (id) => api(`/trips/${id}`),
  create: (body) => api('/trips', { method: 'POST', body }),
  update: (id, body) => api(`/trips/${id}`, { method: 'PATCH', body }),
  remove: (id) => api(`/trips/${id}`, { method: 'DELETE' }),
  assignShipment: (tripId, shipmentId) =>
    api(`/trips/${tripId}/shipments`, { method: 'POST', body: { shipment_id: shipmentId } }),
  unassignShipment: (tripId, shipmentId) =>
    api(`/trips/${tripId}/shipments/${shipmentId}`, { method: 'DELETE' }),
  // depart returns { trip, otp_code } — the one trip OTP, shown to the
  // manager here and sent to the driver in a notification.
  depart: (id) => api(`/trips/${id}/depart`, { method: 'POST' }),
  // arrive requires the same trip OTP: { code } (6 digits).
  arrive: (id, code) => api(`/trips/${id}/arrive`, { method: 'POST', body: { code } }),
  // Source-branch handover: employee / warehouse keeper only (the branch
  // manager is NOT a handover party — backend rule).
  verifyDriverHandover: (id, code) =>
    api(`/trips/${id}/verify-driver-handover`, { method: 'POST', body: { code } }),
  cancel: (id) => api(`/trips/${id}/cancel`, { method: 'POST' }),
};

// ---------- branch schedules (manager: own branch only) ----------
export const schedulesApi = {
  holidays: (branchId) => api(`/holidays${qs({ branch_id: branchId, per_page: 100 })}`),
  createHoliday: (body) => api('/holidays', { method: 'POST', body }),
  removeHoliday: (id) => api(`/holidays/${id}`, { method: 'DELETE' }),
  // Always returns the full 7-day week (weekday 0–6), defaults filling
  // missing rows: Saturday–Thursday open 08:00–16:00, Friday closed.
  workingDays: (branchId) => api(`/working-days${qs({ branch_id: branchId })}`),
  upsertWorkingDay: (body) => api('/working-days', { method: 'POST', body }),
  availableDates: (branchId, days = 14) =>
    api(`/branches/${branchId}/available-dates${qs({ days })}`),
};

// ---------- employee console ----------
export const employeeApi = {
  searchShipments: (params = {}) => api(`/employee/shipments/search${qs({ per_page: 25, ...params })}`),
  shipment: (id) => api(`/employee/shipments/${id}`),
  // Step 1 of 2: creates a PENDING transfer; the shipment stays at_branch
  // (warehouse_state stays not_transferred) until the warehouse keeper
  // confirms it. A second pending transfer for the same shipment is a 422.
  transferToWarehouse: (id) => api(`/employee/shipments/${id}/transfer-to-warehouse`, { method: 'POST' }),
  bulkTransferToWarehouse: (shipmentIds) =>
    api('/employee/shipments/transfer-to-warehouse', { method: 'POST', body: { shipment_ids: shipmentIds } }),
  createShipment: (body) => api('/employee/shipments', { method: 'POST', body }),
  // The customer's pickup code, verified at the branch (one code
  // end-to-end: pickup → branch handover). Role: employee only.
  verifyBranchHandover: (shipmentId, code) =>
    api(`/shipments/${shipmentId}/verify-branch-handover`, { method: 'POST', body: { code } }),
};

// ---------- courier assignment (admin / employee / branch manager) ----------
// Pickup: only while the shipment is `pending` (sender side).
// Delivery: only while `arrived_at_destination_branch` / `awaiting_delivery`.
// Reassignment is allowed while still in the eligible state. There is no
// unassign endpoint in the backend.
export const courierAssignmentApi = {
  assignPickup: (shipmentId, userId) =>
    api(`/shipments/${shipmentId}/assign-pickup-courier`, { method: 'POST', body: { user_id: userId } }),
  assignDelivery: (shipmentId, userId) =>
    api(`/shipments/${shipmentId}/assign-delivery-courier`, { method: 'POST', body: { user_id: userId } }),
};

// ---------- customers (for the in-branch shipment form; admin/employee only) ----------
export const customersApi = {
  list: (page = 1, perPage = 100) => api(`/customers${qs({ page, per_page: perPage })}`),
};

// ---------- shared ----------
export const notificationsApi = {
  list: (page = 1, perPage = 20) => api(`/notifications${qs({ page, per_page: perPage })}`),
  markRead: (id) => api(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => api('/notifications/read-all', { method: 'POST' }),
};

// Reference data (public customer-reference endpoints; no auth needed).
export const referenceApi = {
  cities: () => api('/customer/reference/cities', { auth: false }),
  branches: () => api('/customer/reference/branches', { auth: false }),
  prices: () => api('/customer/reference/prices', { auth: false }),
  parcelTypes: () => api('/customer/reference/parcel-types', { auth: false }),
};
