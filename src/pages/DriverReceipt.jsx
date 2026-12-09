import { useMemo, useState } from 'react';
import { useFetch, pageOf } from '../hooks/useFetch';
import { tripsApi } from '../api/endpoints';
import { useMyBranch } from '../hooks/useMyBranch';
import { Empty, ErrorBox, Field, Modal, Pagination, Spinner } from '../components/ui';
import { TRIP_STATUSES, fmtDateTime, fmtNum, label, statusBadgeClass } from '../utils/labels';

// «استلام شحنات من السائق» (ACTOR-SEQUENCE-SPEC §2 E8–E11 + §7 V5):
// - Incoming trips (destination = my branch, in_progress): enter the trip
//   OTP the driver shows → arrive → shipments become
//   arrived_at_destination_branch, then they can be bulk-transferred to
//   the warehouse from the transfer page.
// - Outgoing trips (source = my branch, in_progress): verify the trip OTP
//   the driver shows at the source handover (verify-driver-handover).
//   The branch manager is NOT a handover party — backend rule.
export default function DriverReceipt() {
  const { branch, branchId } = useMyBranch();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [otpTrip, setOtpTrip] = useState(null); // { trip, mode: 'arrive' | 'handover' }
  const [doneTrip, setDoneTrip] = useState(null);

  const list = useFetch(() => tripsApi.list({ status: 'in_progress', page }), [page]);
  const { items, meta } = pageOf(list.data);
  const incoming = useMemo(
    () => items.filter((t) => branchId && t.destination_branch_id === branchId),
    [items, branchId],
  );
  const outgoing = useMemo(
    () => items.filter((t) => branchId && t.source_branch_id === branchId),
    [items, branchId],
  );

  const submitOtp = async (code) => {
    if (!otpTrip) return;
    setBusy(true); setActionError(null); setNotice(null);
    try {
      if (otpTrip.mode === 'arrive') {
        await tripsApi.arrive(otpTrip.trip.id, code);
        setDoneTrip({ ...otpTrip.trip, mode: 'arrive' });
        setNotice('تم استلام الشحنات من السائق — الشحنات الآن في فرع الوجهة. يمكنك الآن تحويلها للمخزن من صفحة «تحويل للمخزن».');
      } else {
        await tripsApi.verifyDriverHandover(otpTrip.trip.id, code);
        setDoneTrip({ ...otpTrip.trip, mode: 'handover' });
        setNotice('تم تسليم الشحنات للسائق بنجاح — الرحلة في الطريق إلى فرع الوجهة.');
      }
      setOtpTrip(null);
      list.reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1 className="page-title">استلام شحنات من السائق</h1>
      <div className="page-sub">
        رحلات جارية تخص فرعك{branch ? <> — فرعك: <strong>{branch.name}</strong></> : ''}.
        رمز الرحلة (OTP) واحد لكل رحلة — يعرضه السائق عند التسليم والاستلام.
      </div>
      {notice && <div className="alert ok">{notice}</div>}
      <ErrorBox error={actionError} />

      {doneTrip && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="alert ok" style={{ marginBottom: 8 }}>
            {doneTrip.mode === 'arrive'
              ? `✓ تم استلام شحنات الرحلة ${doneTrip.trip_number || ''} من السائق بنجاح`
              : `✓ تم تسليم شحنات الرحلة ${doneTrip.trip_number || ''} للسائق بنجاح`}
          </div>
          {doneTrip.mode === 'arrive' && (
            <div className="btn-row">
              <a className="btn primary" href="#/console/transfer">تحويل الشحنات للمخزن</a>
              <button className="btn" onClick={() => setDoneTrip(null)}>إغلاق</button>
            </div>
          )}
        </div>
      )}

      <h3>رحلات قادمة إلى فرعك (استلام من السائق)</h3>
      <div className="card" style={{ marginBottom: 20 }}>
        {list.loading && <Spinner />}
        <ErrorBox error={list.error} onRetry={list.reload} />
        {!list.loading && incoming.length === 0 && <Empty text="لا توجد رحلات جارية قادمة إلى فرعك حالياً" />}
        {incoming.map((t) => (
          <TripRow key={t.id} trip={t} onVerify={() => setOtpTrip({ trip: t, mode: 'arrive' })} verifyLabel="استلام من السائق (برمز الرحلة)" />
        ))}
      </div>

      <h3>رحلات مغادرة من فرعك (تسليم للسائق)</h3>
      <div className="card">
        {list.loading && <Spinner />}
        {!list.loading && outgoing.length === 0 && <Empty text="لا توجد رحلات جارية مغادرة من فرعك حالياً" />}
        {outgoing.map((t) => (
          <TripRow key={t.id} trip={t} onVerify={() => setOtpTrip({ trip: t, mode: 'handover' })} verifyLabel="تسليم للسائق (برمز الرحلة)" />
        ))}
        <Pagination meta={meta} onPage={setPage} />
      </div>

      {otpTrip && (
        <OtpModal
          trip={otpTrip.trip}
          mode={otpTrip.mode}
          busy={busy}
          onClose={() => setOtpTrip(null)}
          onSubmit={submitOtp}
        />
      )}
    </div>
  );
}

function TripRow({ trip, onVerify, verifyLabel }) {
  return (
    <div className="notif-item">
      <div style={{ flex: 1 }}>
        <div className="n-title">{trip.trip_number || `#${trip.id}`} <span className={`badge ${statusBadgeClass(trip.status)}`}>{label(TRIP_STATUSES, trip.status)}</span></div>
        <div className="n-body">
          الشحنات: {fmtNum(trip.shipments_count)} — الوزن: {fmtNum(trip.total_weight)} كغ — السائق: مستخدم #{trip.driver_user_id}
        </div>
        <div className="n-date">المغادرة: {fmtDateTime(trip.departed_at)}</div>
      </div>
      <div className="btn-row">
        <a className="btn small" href={`#/trips/${trip.id}`}>تفاصيل الرحلة</a>
        <button className="btn small teal" onClick={onVerify}>{verifyLabel}</button>
      </div>
    </div>
  );
}

function OtpModal({ trip, mode, busy, onClose, onSubmit }) {
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setErrors(null);
    await onSubmit(code);
  };

  return (
    <Modal title={mode === 'arrive' ? 'استلام شحنات من السائق' : 'تسليم شحنات للسائق'} onClose={onClose}>
      <form onSubmit={submit}>
        <p style={{ marginTop: 0 }}>
          الرحلة <strong>{trip.trip_number || `#${trip.id}`}</strong> — أدخل رمز الرحلة (OTP)
          الذي يعرضه السائق. {mode === 'arrive'
            ? 'عند التأكيد تصبح الشحنات في فرع الوجهة.'
            : 'عند التأكيد تُسلَّم الشحنات للسائق وتبدأ الرحلة فعلياً نحو الوجهة.'}
        </p>
        <Field label="رمز الرحلة (6 أرقام)" name="code" errors={errors}>
          <input
            name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••••" dir="ltr" style={{ textAlign: 'center', letterSpacing: 6, fontSize: 20 }}
            maxLength={6} required
          />
        </Field>
        <div className="btn-row">
          <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? 'جارٍ التحقق…' : 'تأكيد'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
