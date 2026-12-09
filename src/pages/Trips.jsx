import { useMemo, useState } from 'react';
import { useFetch, pageOf } from '../hooks/useFetch';
import { referenceApi, tripsApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { useMyBranch, useReferenceBranches } from '../hooks/useMyBranch';
import { Empty, ErrorBox, Field, Modal, Pagination, Select, Spinner, optionsFrom, optionsFromList } from '../components/ui';
import { SHIPMENT_STATUSES, TRIP_STATUSES, fmtDateTime, fmtNum, label, statusBadgeClass } from '../utils/labels';

function useBranchNames() {
  const { branches } = useReferenceBranches();
  const byId = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);
  return { branches, byId };
}

// GET /trips is unscoped server-side: every staff role receives every
// trip. The list is filtered here to trips touching the user's own
// branch (source or destination); all mutations are branch-checked
// server-side by TripAuthorizer.
export function TripsList() {
  const { isBranchManager } = useAuth();
  const { branchId, branch, loading: branchLoading } = useMyBranch();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState(null);
  const { byId } = useBranchNames();

  const list = useFetch(() => tripsApi.list({ status: status || undefined, page }), [status, page]);
  const { items, meta } = pageOf(list.data);
  const mine = branchId
    ? items.filter((t) => t.source_branch_id === branchId || t.destination_branch_id === branchId)
    : items;

  return (
    <div>
      <h1 className="page-title">الرحلات</h1>
      <div className="page-sub">
        {isBranchManager
          ? 'رحلات النقل بين الفروع: إنشاء، إسناد شحنات، مراجعة، مغادرة ووصول — تُعرض رحلات فرعك فقط'
          : 'رحلات فرعك (عرض فقط — الإنشاء والمغادرة والوصول من مهام مدير الفرع)'}
        {branch && <> — فرعك: <strong>{branch.name}</strong></>}
      </div>
      {notice && <div className="alert ok">{notice}</div>}
      {branchLoading && <Spinner />}
      {!branchId && !branchLoading && (
        <div className="alert info">تعذّر تحديد فرعك — إن كان فرعك بلا موظفين مسجلين بعد، أضف موظفاً أولاً من صفحة الموظفين (مدير الفرع) أو راجع مدير النظام.</div>
      )}
      <div className="toolbar">
        <Field label="الحالة">
          <Select name="status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="كل الحالات" options={optionsFrom(TRIP_STATUSES)} />
        </Field>
        {isBranchManager && (
          <button className="btn primary" disabled={!branchId} onClick={() => setShowCreate(true)}>+ رحلة جديدة</button>
        )}
      </div>
      <div className="card">
        {list.loading && <Spinner />}
        <ErrorBox error={list.error} onRetry={list.reload} />
        {!list.loading && mine.length === 0 && <Empty text={branchId ? 'لا توجد رحلات لفرعك مطابقة' : 'لا توجد رحلات مطابقة'} />}
        {mine.length > 0 && (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>رقم الرحلة</th><th>من</th><th>إلى</th><th>الحالة</th><th>الشحنات</th><th>الوزن (كغ)</th><th>المغادرة</th><th>الوصول</th></tr></thead>
              <tbody>
                {mine.map((t) => (
                  <tr key={t.id} className="clickable" onClick={() => { window.location.hash = `#/trips/${t.id}`; }}>
                    <td>{t.trip_number || `#${t.id}`}</td>
                    <td>{byId.get(t.source_branch_id) || `#${t.source_branch_id}`}</td>
                    <td>{byId.get(t.destination_branch_id) || `#${t.destination_branch_id}`}</td>
                    <td><span className={`badge ${statusBadgeClass(t.status)}`}>{label(TRIP_STATUSES, t.status)}</span></td>
                    <td>{fmtNum(t.shipments_count)}</td>
                    <td>{fmtNum(t.total_weight)}</td>
                    <td>{fmtDateTime(t.departed_at)}</td>
                    <td>{fmtDateTime(t.arrived_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </div>
      {showCreate && branchId && (
        <TripCreateModal
          sourceBranchId={branchId}
          onClose={() => setShowCreate(false)}
          onDone={(trip) => { setShowCreate(false); setNotice('تم إنشاء الرحلة'); list.reload(); if (trip?.id) window.location.hash = `#/trips/${trip.id}`; }}
        />
      )}
    </div>
  );
}

// Driver / vehicle pickers: /drivers and /vehicles are admin-only, so the
// manager enters the numeric IDs (the admin supplies them). The backend
// validates that the driver holds the driver role and the vehicle exists.
function TripCreateModal({ sourceBranchId, onClose, onDone }) {
  const { branches } = useBranchNames();
  const [f, setF] = useState({ destination_branch_id: '', driver_user_id: '', vehicle_id: '', notes: '' });
  const [errors, setErrors] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null); setErrors(null);
    try {
      const res = await tripsApi.create({
        source_branch_id: sourceBranchId,
        destination_branch_id: Number(f.destination_branch_id),
        driver_user_id: Number(f.driver_user_id),
        vehicle_id: f.vehicle_id === '' ? null : Number(f.vehicle_id),
        notes: f.notes || null,
      });
      onDone(res.trip || null);
    } catch (err) { setErrors(err.errors || null); setError(err.errors ? null : err); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="رحلة جديدة" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="alert info" style={{ marginBottom: 14 }}>
          فرع المصدر هو فرعك دائماً (يفرضه الخادم) — لا يمكن إنشاء رحلة من فرع آخر.
        </div>
        <Field label="فرع الوجهة" name="destination_branch_id" errors={errors}>
          <Select
            name="destination_branch_id" value={f.destination_branch_id} onChange={set('destination_branch_id')} placeholder="اختر فرع الوجهة…"
            options={optionsFromList(branches.filter((b) => b.id !== sourceBranchId), 'id', (b) => b.name)}
          />
        </Field>
        <Field label="السائق (معرّف حساب السائق)" name="driver_user_id" errors={errors} hint="قائمة السائقين متاحة لمدير النظام فقط — أدخل معرّف حساب السائق (يجب أن يكون بدور سائق)">
          <input name="driver_user_id" type="number" min="1" value={f.driver_user_id} onChange={set('driver_user_id')} placeholder="مثال: 12" required />
        </Field>
        <Field label="المركبة (اختياري — معرّف المركبة)" name="vehicle_id" errors={errors}>
          <input name="vehicle_id" type="number" min="1" value={f.vehicle_id} onChange={set('vehicle_id')} placeholder="معرّف المركبة" />
        </Field>
        <Field label="ملاحظات" name="notes" errors={errors}>
          <textarea name="notes" value={f.notes} onChange={set('notes')} rows={2} style={{ width: '100%' }} />
        </Field>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء الرحلة'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 12.5 }}>
          بعد الإنشاء ستنتقل إلى تفاصيل الرحلة لإسناد الشحنات ومراجعة الوزن الإجمالي قبل «بدء الرحلة».
        </p>
      </form>
    </Modal>
  );
}

function TripEditModal({ trip, onClose, onDone }) {
  const { branches } = useBranchNames();
  const [f, setF] = useState({
    destination_branch_id: String(trip.destination_branch_id || ''),
    driver_user_id: String(trip.driver_user_id || ''),
    vehicle_id: trip.vehicle_id ? String(trip.vehicle_id) : '',
    notes: trip.notes || '',
  });
  const [errors, setErrors] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null); setErrors(null);
    try {
      await tripsApi.update(trip.id, {
        destination_branch_id: Number(f.destination_branch_id),
        driver_user_id: Number(f.driver_user_id),
        vehicle_id: f.vehicle_id === '' ? null : Number(f.vehicle_id),
        notes: f.notes || null,
      });
      onDone();
    } catch (err) { setErrors(err.errors || null); setError(err.errors ? null : err); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="تعديل الرحلة" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="alert info" style={{ marginBottom: 14 }}>فرع المصدر ثابت (فرعك) ولا يمكن تغييره بعد الإنشاء.</div>
        <Field label="فرع الوجهة" name="destination_branch_id" errors={errors}>
          <Select
            name="destination_branch_id" value={f.destination_branch_id} onChange={set('destination_branch_id')} placeholder="اختر فرع الوجهة…"
            options={optionsFromList(branches.filter((b) => b.id !== trip.source_branch_id), 'id', (b) => b.name)}
          />
        </Field>
        <Field label="السائق (معرّف حساب السائق)" name="driver_user_id" errors={errors}>
          <input name="driver_user_id" type="number" min="1" value={f.driver_user_id} onChange={set('driver_user_id')} required />
        </Field>
        <Field label="المركبة (اختياري)" name="vehicle_id" errors={errors}>
          <input name="vehicle_id" type="number" min="1" value={f.vehicle_id} onChange={set('vehicle_id')} />
        </Field>
        <Field label="ملاحظات" name="notes" errors={errors}>
          <textarea name="notes" value={f.notes} onChange={set('notes')} rows={2} style={{ width: '100%' }} />
        </Field>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}

export function TripDetail({ tripId }) {
  const { isBranchManager } = useAuth();
  const { byId } = useBranchNames();
  const detail = useFetch(() => tripsApi.get(tripId), [tripId]);
  const trip = detail.data?.trip;
  const [assignId, setAssignId] = useState('');
  const [assignErrors, setAssignErrors] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showArrive, setShowArrive] = useState(false);
  const [otp, setOtp] = useState(null); // trip OTP returned by depart

  const act = async (fn, okMsg) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try { const res = await fn(); if (okMsg) setNotice(okMsg); await detail.reload(); return res; }
    catch (err) { setActionError(err); return null; }
    finally { setBusy(false); }
  };

  const assign = async (e) => {
    e.preventDefault();
    setAssignErrors(null);
    try {
      await tripsApi.assignShipment(tripId, Number(assignId));
      setAssignId('');
      setNotice('تمت إضافة الشحنة إلى الرحلة');
      detail.reload();
    } catch (err) {
      setAssignErrors(err.errors || null);
      if (!err.errors) setActionError(err);
    }
  };

  const depart = async () => {
    const res = await act(() => tripsApi.depart(trip.id), null);
    if (res?.otp_code) setOtp(res.otp_code);
  };

  const arrive = async (code) => {
    const res = await act(() => tripsApi.arrive(trip.id, code), 'وصلت الرحلة إلى فرع الوجهة — الشحنات الآن في فرع الوجهة');
    if (res) setShowArrive(false);
  };

  const totalWeight = trip?.total_weight ?? 0;

  return (
    <div>
      <div style={{ marginBottom: 10 }}><a href="#/trips">→ عودة إلى الرحلات</a></div>
      <h1 className="page-title">تفاصيل الرحلة {trip?.trip_number || ''}</h1>
      <div className="page-sub">
        {isBranchManager ? 'مراجعة الرحلة: الشحنات والوزن الإجمالي، ثم «بدء الرحلة»' : 'عرض فقط — إجراءات الرحلة من مهام مدير الفرع'}
      </div>
      {notice && <div className="alert ok">{notice}</div>}
      <ErrorBox error={actionError} />
      {detail.loading && <Spinner />}
      <ErrorBox error={detail.error} onRetry={detail.reload} />
      {trip && (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <dl className="kv">
              <dt>الحالة</dt><dd><span className={`badge ${statusBadgeClass(trip.status)}`}>{label(TRIP_STATUSES, trip.status)}</span></dd>
              <dt>من فرع</dt><dd>{byId.get(trip.source_branch_id) || `#${trip.source_branch_id}`}</dd>
              <dt>إلى فرع</dt><dd>{byId.get(trip.destination_branch_id) || `#${trip.destination_branch_id}`}</dd>
              <dt>السائق</dt><dd>مستخدم #{trip.driver_user_id}</dd>
              <dt>المركبة</dt><dd>{trip.vehicle_id ? `#${trip.vehicle_id}` : '—'}</dd>
              <dt>عدد الشحنات</dt><dd>{fmtNum(trip.shipments_count)}</dd>
              <dt>الوزن الإجمالي</dt><dd><strong>{fmtNum(totalWeight)} كغ</strong></dd>
              <dt>المغادرة</dt><dd>{fmtDateTime(trip.departed_at)}</dd>
              <dt>الوصول</dt><dd>{fmtDateTime(trip.arrived_at)}</dd>
              {trip.notes && (<><dt>ملاحظات</dt><dd>{trip.notes}</dd></>)}
            </dl>
            <p style={{ color: 'var(--muted)', fontSize: 12.5, marginBottom: 0 }}>
              ملاحظة: الباك إند لا يفحص سعة المركبة عند إسناد الشحنات — الوزن الإجمالي معروض للمراجعة فقط.
            </p>
            {isBranchManager && (
              <div className="btn-row" style={{ marginTop: 14 }}>
                {trip.status === 'scheduled' && (
                  <>
                    <button className="btn" disabled={busy} onClick={() => setShowEdit(true)}>تعديل الرحلة</button>
                    <button className="btn teal" disabled={busy} onClick={depart}>بدء الرحلة (مغادرة)</button>
                  </>
                )}
                {trip.status === 'in_progress' && (
                  <button className="btn teal" disabled={busy} onClick={() => setShowArrive(true)}>تسجيل الوصول (برمز الرحلة)</button>
                )}
                {(trip.status === 'scheduled' || trip.status === 'in_progress') && (
                  <button className="btn danger" disabled={busy} onClick={() => { if (window.confirm('إلغاء هذه الرحلة؟')) act(() => tripsApi.cancel(trip.id), 'تم إلغاء الرحلة'); }}>إلغاء الرحلة</button>
                )}
                {(trip.status === 'scheduled' || trip.status === 'cancelled') && (
                  <button className="btn danger" disabled={busy} onClick={() => { if (window.confirm('حذف هذه الرحلة نهائياً؟ سيتم فك إسناد شحناتها.')) act(() => tripsApi.remove(trip.id), 'تم حذف الرحلة').then((r) => { if (r !== null) window.location.hash = '#/trips'; }); }}>حذف الرحلة</button>
                )}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>شحنات الرحلة ({fmtNum(trip.shipments_count)}) — الوزن الإجمالي {fmtNum(totalWeight)} كغ</h3>
            {isBranchManager && trip.status === 'scheduled' && (
              <form onSubmit={assign} style={{ marginBottom: 14 }}>
                <div className="btn-row">
                  <div style={{ minWidth: 220 }}>
                    <Field name="shipment_id" errors={assignErrors} hint="الشحنة يجب أن تكون عند فرع المصدر وبحالة «في الفرع» أو «في المخزن»، وغير مسندة لرحلة أخرى">
                      <input name="shipment_id" type="number" min="1" value={assignId} onChange={(e) => setAssignId(e.target.value)} placeholder="معرّف الشحنة (ID)" required />
                    </Field>
                  </div>
                  <button className="btn primary small">إضافة شحنة</button>
                </div>
              </form>
            )}
            {(!trip.shipments || trip.shipments.length === 0) && <Empty text="لا توجد شحنات مسندة بعد" />}
            {trip.shipments && trip.shipments.length > 0 && (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>رقم التتبع</th><th>الحالة</th><th>الوزن (كغ)</th>{isBranchManager && trip.status === 'scheduled' && <th>إجراء</th>}</tr></thead>
                  <tbody>
                    {trip.shipments.map((s) => (
                      <tr key={s.id}>
                        <td dir="ltr" style={{ textAlign: 'right' }}>{s.tracking_number}</td>
                        <td><span className={`badge ${statusBadgeClass(s.status)}`}>{label(SHIPMENT_STATUSES, s.status)}</span></td>
                        <td>{fmtNum(s.total_weight)}</td>
                        {isBranchManager && trip.status === 'scheduled' && (
                          <td>
                            <button className="btn small danger" disabled={busy} onClick={() => act(() => tripsApi.unassignShipment(trip.id, s.id), 'تمت إزالة الشحنة من الرحلة')}>إزالة</button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {otp && (
        <Modal title="بدأت الرحلة — رمز الرحلة (OTP)" onClose={() => setOtp(null)}>
          <div className="alert ok">
            بدأت الرحلة، والشحنات الآن في الطريق. هذا هو رمز الرحلة الواحد — أُرسل أيضاً
            للسائق في إشعار، ويُستخدم نفسه عند تسليم الشحنات للسائق في فرع المصدر وعند
            استلامها في فرع الوجهة.
          </div>
          <div style={{ textAlign: 'center', margin: '18px 0' }}>
            <div dir="ltr" style={{ fontSize: 34, fontWeight: 800, letterSpacing: 8 }}>{otp}</div>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => { navigator.clipboard?.writeText(otp); }}>نسخ الرمز</button>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            احتفظ بالرمز — لن يظهر مرة أخرى في تفاصيل الرحلة (الرمز لا يظهر في المورد العام للرحلة).
          </p>
          <div className="btn-row"><button className="btn primary" onClick={() => setOtp(null)}>تم</button></div>
        </Modal>
      )}

      {showArrive && (
        <ArriveModal
          onClose={() => setShowArrive(false)}
          onSubmit={arrive}
          busy={busy}
        />
      )}

      {showEdit && (
        <TripEditModal trip={trip} onClose={() => setShowEdit(false)} onDone={() => { setShowEdit(false); setNotice('تم تحديث الرحلة'); detail.reload(); }} />
      )}
    </div>
  );
}

function ArriveModal({ onClose, onSubmit, busy }) {
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setErrors(null);
    // Errors surface through the page-level action error; the modal stays
    // open on failure (arrive() only closes it on success).
    await onSubmit(code);
  };

  return (
    <Modal title="تسجيل وصول الرحلة" onClose={onClose}>
      <form onSubmit={submit}>
        <p style={{ marginTop: 0 }}>
          أدخل رمز الرحلة (OTP) الذي يعرضه السائق — وهو نفس الرمز الذي ظهر عند
          «بدء الرحلة». رمز خاطئ أو مفقود يرفضه الخادم.
        </p>
        <Field label="رمز الرحلة (6 أرقام)" name="code" errors={errors}>
          <input
            name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••" dir="ltr" style={{ textAlign: 'center', letterSpacing: 6, fontSize: 20 }}
            maxLength={6} required
          />
        </Field>
        <div className="btn-row">
          <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? 'جارٍ التأكيد…' : 'تأكيد الوصول'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
