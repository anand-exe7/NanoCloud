import Link from 'next/link'
import I from './Icons'
import { Logo } from './landing/kit'
import { RoleBadge } from './ui'
import { useAuth } from '../lib/AuthContext'

// Only the most specific nav item matching the current path is active,
// so "/dashboard" doesn't stay lit on "/dashboard/apps".
function findActiveHref(sections, activePath) {
  const path = (activePath || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  let best = null
  for (const sec of sections) {
    for (const item of sec.items) {
      const href = item.href
      if (!href) continue
      if ((path === href || path.startsWith(href + '/')) && (!best || href.length > best.length)) best = href
    }
  }
  return best
}

export function Sidebar({ sections, activePath, user }) {
  const activeHref = findActiveHref(sections, activePath)
  const { role } = useAuth() // Owner / Developer / Viewer, shown next to the name
  return (
    <>
      <div className="sidebar-header">
        <Link href="/dashboard" className="sidebar-logo" aria-label="Sentinel dashboard">
          <Logo dark />
        </Link>
      </div>
      <nav className="sidebar-nav">
        {sections.map((sec, si) => {
          const secActive = sec.items.some(item => item.href === activeHref)
          return (
            <div className={`sidebar-section${secActive ? ' active' : ''}`} key={si}>
              <div className="sidebar-section-title">{sec.title}</div>
              {sec.items.map((item, ii) => {
                const active = !!item.href && item.href === activeHref
                return (
                  <Link
                    key={ii}
                    href={item.href || '#'}
                    className={`nav-item${active ? ' active' : ''}`}
                  >
                    {I[item.icon] && <span className="nav-icon">{I[item.icon]}</span>}
                    <span>{item.label}</span>
                    {item.badge && <span className={`badge badge-${item.badgeType || 'info'}`}>{item.badge}</span>}
                  </Link>
                )
              })}
            </div>
          )
        })}
      </nav>
      <div className="sidebar-footer">
        <Link href="/dashboard/settings" className="nav-item">
          <span className="navbar-avatar" style={{ width: 26, height: 26, fontSize: 10, margin: 0 }}>
            {user?.name ? user.name.split(' ').map(s => s[0]).join('').toUpperCase().slice(0, 2) : 'U'}
          </span>
          <span style={{ fontSize: 'var(--text-sm)' }}>{user?.name || user?.username || 'User'}</span>
          <RoleBadge role={role} />
        </Link>
      </div>
    </>
  )
}

export function Navbar({ title, user, onMenuClick }) {
  const initials = user?.name
    ? user.name.split(' ').map(s => s[0]).join('').toUpperCase().slice(0, 2)
    : 'U'
  return (
    <header className="navbar">
      <div className="navbar-left">
        <button className="sidebar-toggle" onClick={onMenuClick}>{I.menu}</button>
        <h4>{title}</h4>
      </div>
      <div className="navbar-right">
        <div className="navbar-search search-desktop">
          {I.search}
          <input type="text" placeholder="Search..." />
        </div>
        <button className="navbar-icon-btn">
          {I.bell}
          <span className="dot" />
        </button>
        <div className="navbar-avatar" title={user?.name || 'User'}>{initials}</div>
      </div>
    </header>
  )
}
