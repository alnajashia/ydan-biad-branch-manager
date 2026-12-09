import { useState } from 'react';
import { useFetch, pageOf } from '../hooks/useFetch';
import { employeesApi } from '../api/endpoints';
import { useMyBranch } from '../hooks/useMyBranch';
import { Empty, ErrorBox, Field, Modal, Spinner } from '../components/ui';

// Branch-manager employee management (own branch only — the backend
// forces the list to the manager's own branch and rejects any other
// branch on show/create/update).
//
// - List / create / update: allowed for the manager.
// - DELETE: admin-only at the route level — there is deliberately NO
//   delete button anywhere on this page.
//
// CONTRACT GAPS: /users and /jobs are admin-only, so the manager cannot
// pick a user account or a job from a list — both are entered as numeric
// ids (the admin creates the user account with role employee and the job
// titles). EmployeeResource also carries no user name, so rows show the
// user id / employee number until the backend embeds the user.
export default function BranchEmployees() {
  const { branch, branchId } = useMyBranch();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);

  const list = useFetch(() => employeesApi.list(1, 100));
  const { items } = pageOf(list.data);

  return (
    <div>
      <h1 className="page-title">الموظفون</h1>
      <div className="page-sub">
        موظفو فرعك فقط{branch ? <> — فرعك: <strong>{branch.name}</strong></> : ''}.
        إنشاء ملف موظف يتطلب حساب مستخدم بدور موظف (ينشئه مدير النظام) ووظيفة من جدول الوظائف.
      </div>

      {notice && <div className="alert ok">{notice}</div>}
      <ErrorBox error={actionError} />
      <div className="alert info">
        حذف ملف موظف من صلاحيات مدير النظام فقط — لا يوجد زر حذف في هذه الصفحة إطلاقاً.
      </div>
      <div className="toolbar">
        <button className="btn primary" disabled={!branchId} onClick={() => { setEditing(null); setShowForm(true); }}>+ موظف جديد</button>
      </div>

      <div className="card">
        {list.loading && <Spinner />}
        <ErrorBox error={list.error} onRetry={list.reload} />
        {!list.loading && items.length === 0 && <Empty text="لا يوجد موظفون في فرعك بعد" />}
        {items.length > 0 && (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>حساب المستخدم</th><th>الوظيفة</th><th>الرقم الوظيفي</th><th>إجراءات</th></tr></thead>
              <tbody>
                {items.map((emp) => (
                  <tr key={emp.id}>
                    <td>مستخدم #{emp.user_id}</td>
                    <td>{emp.job?.name || `وظيفة #${emp.job_id}`}</td>
                    <td>{emp.employee_number || '—'}</td>
                    <td>
                      <button className="btn small" onClick={() => { setEditing(emp); setShowForm(true); }}>تعديل</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <EmployeeFormModal
          employee={editing}
          branchId={branchId}
          onClose={() => setShowForm(false)}
          onDone={() => { setShowForm(false); setNotice(editing ? 'تم تحديث الموظف' : 'تم إنشاء ملف الموظف'); list.reload(); }}
        />
      )}
    </div>
  );
}

function EmployeeFormModal({ employee, branchId, onClose, onDone }) {
  const isEdit = !!employee;
  const [form, setForm] = useState({
    user_id: employee?.user_id || '',
    job_id: employee?.job_id || '',
    employee_number: employee?.employee_number || '',
  });
  const [errors, setErrors] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors(null);
    try {
      if (isEdit) {
        await employeesApi.update(employee.id, {
          job_id: Number(form.job_id),
          employee_number: form.employee_number || null,
        });
      } else {
        await employeesApi.create({
          user_id: Number(form.user_id),
          branch_id: branchId,
          job_id: Number(form.job_id),
          employee_number: form.employee_number || null,
        });
      }
      onDone();
    } catch (err) {
      setErrors(err.errors || null);
      setError(err.errors ? null : err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={isEdit ? 'تعديل موظف' : 'موظف جديد'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        {!isEdit && (
          <Field label="معرّف حساب المستخدم (بدور موظف)" name="user_id" errors={errors} hint="قائمة المستخدمين لمدير النظام فقط — أدخل معرّف الحساب الذي أنشأه مدير النظام بدور موظف">
            <input name="user_id" type="number" min="1" value={form.user_id} onChange={set('user_id')} placeholder="مثال: 18" required />
          </Field>
        )}
        <div className="alert info" style={{ marginBottom: 14 }}>
          الفرع ثابت: فرعك ({branchId ? `#${branchId}` : '—'}) — الخادم يفرضه ولا يقبل نقله لفرع آخر.
        </div>
        <Field label="معرّف الوظيفة (من جدول الوظائف)" name="job_id" errors={errors} hint="جدول الوظائف يُدار من مدير النظام — أدخل معرّف الوظيفة">
          <input name="job_id" type="number" min="1" value={form.job_id} onChange={set('job_id')} placeholder="مثال: 3" required />
        </Field>
        <Field label="الرقم الوظيفي (اختياري)" name="employee_number" errors={errors}>
          <input name="employee_number" value={form.employee_number} onChange={set('employee_number')} />
        </Field>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
          <button type="button" className="btn" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
