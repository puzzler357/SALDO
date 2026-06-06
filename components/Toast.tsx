import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';
import { Notification, NotificationType } from '../types';

interface ToastProps {
  notification: Notification;
  onClose: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ notification, onClose }) => {
  const [isExiting, setIsExiting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(1);
  const remainingRef = useRef(notification.duration ?? 5000);
  const hasClosedRef = useRef(false);
  const timersRef = useRef<{ timeoutId?: number; intervalId?: number }>({});

  const autoDismissMs = notification.duration ?? 5000;

  const clearTimers = useCallback(() => {
    if (timersRef.current.timeoutId) {
      window.clearTimeout(timersRef.current.timeoutId);
      timersRef.current.timeoutId = undefined;
    }

    if (timersRef.current.intervalId) {
      window.clearInterval(timersRef.current.intervalId);
      timersRef.current.intervalId = undefined;
    }
  }, []);

  const startExit = useCallback(() => {
    if (hasClosedRef.current) {
      return;
    }

    hasClosedRef.current = true;
    clearTimers();
    setIsExiting(true);
    window.setTimeout(() => {
      onClose(notification.id);
    }, 220);
  }, [clearTimers, notification.id, onClose]);

  useEffect(() => {
    if (isPaused || isExiting) {
      clearTimers();
      return;
    }

    const startTime = Date.now();
    const startRemaining = remainingRef.current;
    setProgress(Math.max(0, Math.min(1, startRemaining / autoDismissMs)));

    timersRef.current.timeoutId = window.setTimeout(() => {
      startExit();
    }, startRemaining);

    timersRef.current.intervalId = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const nextRemaining = Math.max(0, startRemaining - elapsed);
      remainingRef.current = nextRemaining;
      setProgress(Math.max(0, Math.min(1, nextRemaining / autoDismissMs)));

      if (nextRemaining <= 0) {
        clearTimers();
      }
    }, 50);

    return () => {
      const elapsed = Date.now() - startTime;
      remainingRef.current = Math.max(0, startRemaining - elapsed);
      setProgress(Math.max(0, Math.min(1, remainingRef.current / autoDismissMs)));
      clearTimers();
    };
  }, [autoDismissMs, clearTimers, isExiting, isPaused, startExit]);

  const handleAction = () => {
    notification.onAction?.();
    startExit();
  };

  const getStyles = (type: NotificationType) => {
    switch (type) {
      case 'success':
        return 'border-[color:var(--mint)]/30';
      case 'error':
        return 'border-[color:var(--coral)]/30';
      case 'warning':
        return 'border-[color:var(--amber)]/30';
      case 'info':
      default:
        return 'border-[color:var(--iris)]/30';
    }
  };

  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'success': return <Icon name="sunny" className="w-4 h-4" />;
      case 'error': return <Icon name="close" className="w-4 h-4" />;
      case 'warning': return <Icon name="clock" className="w-4 h-4" />;
      default: return <Icon name="document-text" className="w-4 h-4" />;
    }
  };

  const accentClass = {
    success: 'bg-[color:var(--mint-soft)] text-[color:var(--mint)]',
    error: 'bg-[color:var(--coral-soft)] text-[color:var(--coral)]',
    warning: 'bg-[color:var(--amber-soft)] text-[color:var(--amber)]',
    info: 'bg-[color:var(--iris-soft)] text-[color:var(--iris)]',
  }[notification.type];

  const progressColorClass = {
    success: 'bg-[color:var(--mint)]',
    error: 'bg-[color:var(--coral)]',
    warning: 'bg-[color:var(--amber)]',
    info: 'bg-[color:var(--iris)]',
  }[notification.type];

  const role = notification.type === 'error' ? 'alert' : 'status';
  const ariaLive = notification.type === 'error' ? 'assertive' : 'polite';

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className={`group relative pointer-events-auto w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-full border bg-[color:var(--bg-elev)] px-4 py-3 text-[color:var(--text-1)] shadow-[0_1px_0_rgba(255,255,255,0.6)_inset,0_24px_64px_-16px_rgba(15,15,20,0.18)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-200 ease-[var(--ease-standard)] ${getStyles(notification.type)} ${isExiting ? 'translate-x-3 opacity-0' : 'translate-x-0 opacity-100'}`}
      role={role}
      aria-live={ariaLive}
      aria-atomic="true"
    >
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full ${accentClass}`}>
          {getIcon(notification.type)}
        </div>

        <div className="min-w-0 flex-1 pr-2">
          <div className="text-sm font-medium leading-5 text-[color:var(--text-1)]">
            {notification.message}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {notification.onAction && (
            <button
              type="button"
              onClick={handleAction}
              className="rounded-full border border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[color:var(--text-2)] opacity-0 transition-opacity duration-200 hover:text-[color:var(--text-1)] group-hover:opacity-100 focus-visible:opacity-100"
            >
              {notification.actionLabel ?? 'Undo'}
            </button>
          )}

          <button
            type="button"
            onClick={startExit}
            className="rounded-full p-2 text-[color:var(--text-3)] transition-colors hover:bg-[color:var(--bg-surface)] hover:text-[color:var(--text-1)] focus-visible:bg-[color:var(--bg-surface)] focus-visible:text-[color:var(--text-1)]"
            aria-label="Dismiss notification"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 h-1 bg-[color:var(--border-hair)]/30">
        <div
          className={`h-full origin-left ${progressColorClass}`}
          style={{ transform: `scaleX(${progress})`, transition: 'transform 50ms linear' }}
        />
      </div>
    </div>
  );
};

interface ToastContainerProps {
  notifications: Notification[];
  removeNotification: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ notifications, removeNotification }) => {
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col-reverse items-end gap-2 pointer-events-none">
      {notifications.slice(-4).map(n => (
        <Toast key={n.id} notification={n} onClose={removeNotification} />
      ))}
    </div>
  );
};