import { useState } from 'react';
import { courierAssignmentApi } from '../api/endpoints';
import { useMyBranch } from '../hooks/useMyBranch';
import { ErrorBox, Field, Select } from '../components/ui';

// Manager courier console.
//
// CONTRACT GAPS (see BRANCH-MANAGER-WEB-REPORT):
// - No courier roster endpoint exists for managers: /users and /drivers
//   are admin-only, so couriers are addressed by account user id (the
//   admin supplies the ids). The page therefore has no courier list —
//   only the assignment actions the backend allows.
// - There is NO unassign endpoint in the backend; reassignment while the
//   shipment is still in the eligible state replaces the previous
//   courier. "Unassign" as a standalone action cannot be built until
//   the backend adds it.
export default function Couriers() {
  const { branch } = useMyBranch();
  const [form, setForm] = useState({ shipment_id: '', kind: 'pickup', courier_user_id: '' });
  const [errors, setErrors] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lastShipment, setLastShipment] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null); setErrors(null); setNotice(null); setLastShipment(null);
    try {
      const fn = form.kind === 'pickup' ? courierAssignmentApi.assignPickup : courierAssignmentApi.assignDelivery;
      const res = await fn(Number(form.shipment_id), Number(form.courier_user_id));
      setLastShipment(res.shipment || null);
      setNotice(`تم إسناد الموصّل (${form.kind === 'pickup' ? 'استلام' : 'توصيل'}) للشحنة #${form.shipment_id}`);
      setForm((f) => ({ ...f, shipment_id: '', courier_user_id: '' }));
    } catch (err) {
      setErrors(err.errors || null);
      setError(err.errors ? null : err);
    } finally { setBusy(false); }
  };

  return (
    <div>
      <h1 className="page-title">الموصلون</h1>
      <div className="page-sub">
        إسناد موصّل لشحنة من شحنات فرعك{branch ? <> — فرعك: <strong>{branch.name}</strong></> : ''}.
        الإسناد متاح فقط للشحنات التي فرعك طرف فيها، وبحسب حالة الشحنة.
      </div>
      {notice && <div className="alert ok">{notice}</div>}

      <div className="alert info">
        لا توجد قائمة موصلين في الباك إند لدور مدير الفرع (قوائم المستخدمين والسائقين
        لمدير النظام فقط) — أدخل معرّف حساب الموصّل. ولا يوجد مسار «إلغاء إسناد»؛
        إعادة الإسناد لموصّل آخر أثناء بقاء الشحنة في الحالة المؤهلة تستبدل الموصّل السابق.
      </div>

      <form className="card" onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="form-grid">
          <Field label="معرّف الشحنة (ID)" name="shipment_id" errors={errors}>
            <input name="shipment_id" type="number" min="1" value={form.shipment_id} onChange={set('shipment_id')} placeholder="مثال: 42" required />
          </Field>
          <Field label="نوع الإسناد" name="kind" errors={errors}>
            <Select
              name="kind" value={form.kind} onChange={set('kind')}
              options={[
                { value: 'pickup', label: 'موصّل استلام — الشحنة عند المرسل (pending)' },
                { value: 'delivery', label: 'موصّل توصيل — الشحنة في فرع الوجهة / بانتظار التوصيل' },
              ]}
            />
          </Field>
          <Field label="معرّف حساب الموصّل" name="user_id" errors={errors} hint="يجب أن يكون الحساب بدور موصّل">
            <input name="user_id" type="number" min="1" value={form.courier_user_id} onChange={set('courier_user_id')} placeholder="مثال: 25" required />
          </Field>
        </div>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>{busy ? 'جارٍ الإسناد…' : 'إسناد الموصّل'}</button>
        </div>
      </form>

      {lastShipment && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>آخر شحنة أُسندت</h3>
          <dl className="kv">
            <dt>رقم التتبع</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{lastShipment.tracking_number}</dd>
            <dt>الحالة</dt><dd>{lastShipment.status}</dd>
            <dt>موصّل الاستلام</dt><dd>{lastShipment.pickup_courier_id ? `مستخدم #${lastShipment.pickup_courier_id}` : '—'}</dd>
            <dt>موصّل التوصيل</dt><dd>{lastShipment.delivery_courier_id ? `مستخدم #${lastShipment.delivery_courier_id}` : '—'}</dd>
          </dl>
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>قواعد الإسناد (من الباك إند)</h3>
        <ul style={{ margin: 0, paddingInlineStart: 20, fontSize: 14 }}>
          <li>موصّل الاستلام: الشحنة بحالة «عند المرسل» (pending) فقط.</li>
          <li>موصّل التوصيل: الشحنة بحالة «في فرع الوجهة» أو «بانتظار التوصيل للمنزل» فقط.</li>
          <li>الموصّل المسند يجب أن يكون حساباً بدور موصّل، وإلا رفض الخادم الطلب (422).</li>
          <li>إعادة الإسناد مسموحة ما دامت الشحنة في الحالة المؤهلة.</li>
        </ul>
        <p style={{ color: 'var(--muted)', fontSize: 12.5, marginBottom: 0 }}>
          لا يوجد مسار لعرض مهام الموصّل من الكونسول — مهام الموصّل تظهر في تطبيق التوصيل الخاص به.
        </p>
      </div>
    </div>
  );
}
