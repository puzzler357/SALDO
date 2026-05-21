import React, { useEffect, useState } from 'react';
import { Icon } from './Icons';
import { Notification, NotificationType } from '../types';

interface ToastProps {
  notification: Notification;
  onClose: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({ notification, onClose }) => {
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      startExit();
    }, notification.duration || 3000);

    return () => clearTimeout(timer);
  }, [notification]);

  const startExit = () => {
    setIsExiting(true);
    setTimeout(() => {
      onClose(notification.id);
    }, 300); // Wait for animation
  };

  const getStyles = (type: NotificationType) => {
    switch (type) {
      case 'success':
        return 'bg-green-500 text-white border-green-600';
      case 'error':
        return 'bg-red-500 text-white border-red-600';
      case 'warning':
        return 'bg-yellow-500 text-white border-yellow-600';
      case 'info':
      default:
        return 'bg-blue-500 text-white border-blue-600';
    }
  };

  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'success': return <div className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center text-xs font-bold">✓</div>;
      case 'error': return <Icon name="close" className="w-5 h-5" />;
      case 'warning': return <div className="w-5 h-5 font-bold text-lg">!</div>;
      default: return <Icon name="document-text" className="w-5 h-5" />;
    }
  };

  return (
    <div 
      className={`
        flex items-center p-4 mb-3 rounded-lg shadow-lg border-l-4 min-w-[300px] max-w-md pointer-events-auto transform transition-all duration-300 ease-in-out
        ${getStyles(notification.type)}
        ${isExiting ? 'translate-x-full opacity-0' : 'translate-x-0 opacity-100'}
      `}
      role="alert"
    >
      <div className="flex-shrink-0 mr-3">
        {getIcon(notification.type)}
      </div>
      <div className="flex-1 text-sm font-medium">
        {notification.message}
      </div>
      <button 
        onClick={startExit}
        className="ml-4 flex-shrink-0 bg-transparent text-white opacity-70 hover:opacity-100 transition-opacity"
      >
        <Icon name="close" className="w-4 h-4" />
      </button>
    </div>
  );
};

interface ToastContainerProps {
  notifications: Notification[];
  removeNotification: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ notifications, removeNotification }) => {
  return (
    <div className="fixed top-4 right-4 z-[60] flex flex-col items-end pointer-events-none space-y-2">
      {notifications.map(n => (
        <Toast key={n.id} notification={n} onClose={removeNotification} />
      ))}
    </div>
  );
};