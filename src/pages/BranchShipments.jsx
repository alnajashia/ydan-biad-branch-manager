import { useEffect, useMemo, useState } from 'react';
import { useFetch, pageOf } from '../hooks/useFetch';
import { courierAssignmentApi, tripsApi } from '../api/endpoints';
import { useMyBranch } from '../hooks/useMyBranch';
import { Empty, ErrorBox, Field, Modal, Spinner } from '../components/ui';
import { SHIPMENT_STATUSES, fmtNum, label, statusBadgeClass } from '../utils/labels';

// Manager branch shipments.
//
// CONTRACT GAP (see BRANCH-MANAGER-WEB-REPORT §"Contract deviations"):
// the backend exposes NO shipment list/search/detail endpoint for the
// branch_manager role — /employee/shipments/* is role:employee only and
// /admin/reports/shipments is admin-only. So this page lists the
// shipments reachable through the manager's own-branch trips (the only
// shipment payload a manager can read), with the courier-assignment
// actions the backend does allow managers (assign-pickup /
// assign-delivery). A dedicated manager shipment-search endpoint is
// needed in the backend for a full list + detail here.
//
// (The trip LIST response carries only counts/weights, not the shipment
// rows, so this page loads the detail of each own-branch trip to collect
// its shipments.)
//
// Owner's guard (applied in the UI, enforced server-side): shipment
// actions are only available while the shipment is in this branch
// (at_branch / in_warehouse for trip assignment; pending for pickup
// assignment; arrived_at_destination_branch / awaiting_delivery for
// delivery assignment) — otherwise read-only.
export default function BranchShipments() {
  const { branch, branchId } = useMyBranch();
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState(null);

  const trips = useFetch(() => tripsApi.list({ per_page: 100 }), []);
  const { items } = pageOf(trips.data);

  const myTrips = useMemo(
    () => (branchId ? items.filter((t) => t.source_branch_id === branchId || t.destination_branch_id === branchId) : []),
    [items, branchId],
  );

  useEffect(() => {
    if (myTrips.length === 0) { setShipments([]); return; }
    let alive = true;
    setDetailsLoading(true);
    setDetailsError(null);
    Promise.all(myTrips.map((t) => tripsApi.get(t.id).catch(() => null)))
      .then((results) => {
        if (!alive) return;
        const map = new Map();
        results.forEach((res) => {
          const trip = res?.trip;
          if (!trip) return;
          (trip.shipments || []).forEach((s) => {
            if (!map.has(s.id)) map.set(s.id, { ...s, trip_number: trip.trip_number, trip_id: trip.id });
          });
        });
        setShipments([...map.values()]);
      })
      .catch((err) => { if (alive) setDetailsError(err); })
      .finally(() => { if (alive) setDetailsLoading(false); });
    return () => { alive = false; };
  }, [myTrips]);

  return (
    <div>
      <h1 className="page-title">شحنات الفرع</h1>
      <div className="page-sub">
        شحنات فرعك المرتبطة برحلاته{branch ? <> — فرعك: <strong>{branch.name}</strong></> : ''}.
        الإجراءات متاحة فقط للشحنات الموجودة في الفرع؛ غير ذلك قراءة فقط.
      </div>
      {notice && <div className="alert ok">{notice}</div>}
      <div className="alert info">
        ملاحظة: الباك إند لا يوفّر مسار بحث/قائمة شحنات لدور مدير الفرع بعد — هذه
        القائمة مبنية على شحنات رحلات فرعك فقط. البحث الكامل عن شحنات الفرع
        وتفاصيلها متاح لموظفي الفرع من صفحة «بحث الشحنات».
      </div>

      <div className="card">
        {(trips.loading || detailsLoading) && <Spinner />}
        <ErrorBox error={trips.error || detailsError} onRetry={trips.reload} />
        {!trips.loading && !detailsLoading && shipments.length === 0 && <Empty text="لا توجد شحنات مسندة لرحلات فرعك بعد" />}
        {shipments.length > 0 && (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>رقم التتبع</th><th>الحالة</th><th>الوزن (كغ)</th><th>الرحلة</th><th>إجراء</th></tr></thead>
              <tbody>
                {shipments.map((s) => (
                  <tr key={s.id}>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{s.tracking_number}</td>
                    <td><span className={`badge ${statusBadgeClass(s.status)}`}>{label(SHIPMENT_STATUSES, s.status)}</span></td>
                    <td>{fmtNum(s.total_weight)}</td>
                    <td><a href={`#/trips/${s.trip_id}`}>{s.trip_number || `#${s.trip_id}`}</a></td>
                    <td>
                      <button className="btn small" onClick={() => setSelected(s)}>إسناد موصّل</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <CourierAssignModal
          shipment={selected}
          onClose={() => setSelected(null)}
          onDone={(msg) => { setSelected(null); setNotice(msg); }}
        />
      )}
    </div>
  );
}

function CourierAssignModal({ shipment, onClose, onDone }) {
  const [kind, setKind] = useState(shipment.status === 'pending' ? 'pickup' : 'delivery');
  const [courierId, setCourierId] = useState('');
  const [errors, setErrors] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const eligible =
    (kind === 'pickup' && shipment.status === 'pending') ||
    (kind === 'delivery' && ['arrived_at_destination_branch', 'awaiting_delivery'].includes(shipment.status));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null); setErrors(null);
    try {
      const fn = kind === 'pickup' ? courierAssignmentApi.assignPickup : courierAssignmentApi.assignDelivery;
      await fn(shipment.id, Number(courierId));
      onDone(`تم إسناد الموصّل (${kind === 'pickup' ? 'استلام' : 'توصيل'}) للشحنة ${shipment.tracking_number}`);
    } catch (err) {
      setErrors(err.errors || null);
      setError(err.errors ? null : err);
    } finally { setBusy(false); }
  };

  return (
    <Modal title={`إسناد موصّل — ${shipment.tracking_number}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <p style={{ marginTop: 0, fontSize: 14 }}>
          الحالة الحالية: <span className={`badge ${statusBadgeClass(shipment.status)}`}>{label(SHIPMENT_STATUSES, shipment.status)}</span>
        </p>
        <Field label="نوع الإسناد" name="kind">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="pickup">موصّل استلام (الشحنة عند المرسل — حالة pending فقط)</option>
            <option value="delivery">موصّل توصيل (الشحنة في فرع الوجهة فقط)</option>
          </select>
        </Field>
        <Field label="معرّف حساب الموصّل" name="user_id" errors={errors} hint="يجب أن يكون الحساب بدور موصّل — قائمة الموصلين لدى مدير النظام">
          <input name="user_id" type="number" min="1" value={courierId} onChange={(e) => setCourierId(e.target.value)} placeholder="مثال: 25" required />
        </Field>
        {!eligible && (
          <div className="alert info">
            الشحنة ليست في الحالة المؤهلة لهذا النوع من الإسناد — سيرفض الخادم الطلب.
            الاستلام يتطلب حالة «عند المرسل»، والتوصيل يتطلب «في فرع الوجهة» أو «بانتظار التوصيل للمنزل».
          </div>
        )}
        <div className="btn-row">
          <button className="btn primary" disabled={busy || !eligible}>{busy ? 'جارٍ الإسناد…' : 'إسناد الموصّل'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
