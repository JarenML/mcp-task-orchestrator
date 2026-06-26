'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  label: string;
  href: string;
  icon: string;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: '📊' },
  { label: 'Tasks', href: '/tasks', icon: '✅' },
  { label: 'Notes', href: '/notes', icon: '📝' },
  { label: 'Chat', href: '/chat', icon: '💬' },
];

export default function Sidebar() {
  const pathname = usePathname();

  const isActive = (href: string) => {
    if (href === '/dashboard') {
      return pathname === '/' || pathname === '/dashboard';
    }
    return pathname.startsWith(href);
  };

  return (
    <aside style={styles.sidebar} aria-label="Main navigation">
      <div style={styles.logoArea}>
        <span style={styles.logo}>🤖</span>
        <span style={styles.logoText}>MCP Assistant</span>
      </div>
      <nav aria-label="Application navigation">
        <ul style={styles.navList}>
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <li key={item.href} style={styles.navItem}>
                <Link
                  href={item.href}
                  style={{
                    ...styles.navLink,
                    ...(active ? styles.navLinkActive : {}),
                  }}
                  aria-current={active ? 'page' : undefined}
                >
                  <span style={styles.navIcon}>{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    position: 'fixed',
    top: 0,
    left: 0,
    bottom: 0,
    width: '240px',
    backgroundColor: '#ffffff',
    borderRight: '1px solid #e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    zIndex: 50,
  },
  logoArea: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '20px 16px',
    borderBottom: '1px solid #e2e8f0',
  },
  logo: {
    fontSize: '24px',
  },
  logoText: {
    fontSize: '16px',
    fontWeight: 600,
    color: '#1e293b',
  },
  navList: {
    listStyle: 'none',
    margin: 0,
    padding: '12px 8px',
  },
  navItem: {
    marginBottom: '4px',
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 12px',
    borderRadius: '8px',
    color: '#64748b',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 500,
    transition: 'background-color 0.15s, color 0.15s',
  },
  navLinkActive: {
    backgroundColor: '#f1f5f9',
    color: '#1e293b',
    fontWeight: 600,
  },
  navIcon: {
    fontSize: '18px',
  },
};
