import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { notificationsApi } from '../api/endpoints';
import { ROLES, label } from '../utils/labels';

// Role-gated navigation: manager-only pages are NOT rendered at all for
// employees (not merely disabled). The backend still enforces every
// role/branch rule server-side — this nav is only the UI layer.
const MANAGER_NAV = [
  { section: 'عمليات الفرع' },
  { href: '#/trips', text: 'الرحلات' },
  { href: '#/shipments', text: 'شحنات الفرع' },
  { href: '#/couriers', text: 'الموصلون' },
  { section: 'إدارة الفرع' },
  { href: '#/employees', text: 'الموظفون' },
  { href: '#/holidays', text: 'العطل' },
  { href: '#/working-days', text: 'أيام العمل' },
  { href: '#/branch', text: 'ملف الفرع' },
  { section: 'عام' },
  { href: '#/notifications', text: 'الإشعارات' },
];

const EMPLOYEE_NAV = [
  { section: 'وحدة تحكم الفرع' },
  { href: '#/console', text: 'بحث الشحنات' },
  { href: '#/console/receive', text: 'استلام شحنة' },
  { href: '#/console/driver-receipt', text: 'استلام شحنات من السائق' },
  { href: '#/console/transfer', text: 'تحويل للمخزن' },
  { href: '#/console/create', text: 'إنشاء شحنة في الفرع' },
  { href: '#/trips', text: 'الرحلات' },
  { href: '#/notifications', text: 'الإشعارات' },
];

export default function Layout({ route, children }) {
  const { user, logout, isBranchManager } = useAuth();
  const [unread, setUnread] = useState(0);
  const nav = isBranchManager ? MANAGER_NAV : EMPLOYEE_NAV;

  useEffect(() => {
    let alive = true;
    const load = () => {
      notificationsApi.list(1, 1)
        .then((res) => { if (alive) setUnread(res.unread_count || 0); })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [route]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/logo-ydan-biad.png" alt="يد بيد" className="logo-img" />
          <div className="sub">{isBranchManager ? 'كونسول مدير الفرع' : 'وحدة تحكم موظفي الفروع'}</div>
        </div>
        <nav>
          {nav.map((item, i) =>
            item.section ? (
              <div key={i} className="nav-section">{item.section}</div>
            ) : (
              <a key={i} href={item.href} className={route === item.href.slice(1) ? 'active' : ''}>
                {item.text}
              </a>
            ),
          )}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="user-box">
            <div>
              <div className="user-name">{user?.full_name || '—'}</div>
              <div className="user-role">{label(ROLES, user?.role)} — {user?.phone || ''}</div>
            </div>
          </div>
          <div className="user-box">
            <a className="bell" href="#/notifications" title="الإشعارات">
              🔔{unread > 0 && <span className="dot">{unread}</span>}
            </a>
            <button className="btn small" onClick={logout}>تسجيل الخروج</button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
