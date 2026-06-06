import { useNavigate, useLocation } from 'react-router-dom';
import { Icon } from '../Icons';
import { cn } from '../primitives/utils';
import { SyncOrb } from '../SyncOrb';

interface BottomNavItem {
  id: string;
  path: string;
  icon: string;
  label: string;
}

const items: BottomNavItem[] = [
  { id: 'dash', path: '/', icon: 'grid', label: 'Home' },
  { id: 'inv', path: '/invoices', icon: 'clipboard', label: 'Invoices' },
  { id: 'acc', path: '/accounting', icon: 'calculator', label: 'Accounts' },
  { id: 'pos', path: '/pos', icon: 'cart', label: 'POS' },
  { id: 'more', path: '/settings', icon: 'settings', label: 'More' },
];

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <nav
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-hair)]',
        'bg-[var(--bg-surface)] safe-bottom',
        'flex items-center justify-around',
        'h-14 pb-[env(safe-area-inset-bottom,0px)]',
        'md:hidden'
      )}
      aria-label="App navigation"
    >
      {items.map(item => {
        const active = location.pathname === item.path;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.path)}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 min-w-[48px] min-h-[48px]',
              'text-[11px] font-medium transition-colors',
              active
                ? 'text-[var(--iris)]'
                : 'text-[var(--text-2)] active:text-[var(--text-1)]'
            )}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
          >
            <Icon name={item.icon} className="h-5 w-5" />
            <span className="leading-none">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
