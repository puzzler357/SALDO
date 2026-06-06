import React, { createContext, useContext, useState, useCallback } from 'react';
import { Notification, NotificationType } from '../types';
import { ToastContainer } from '../components/Toast';

interface NotificationContextType {
  notify: (
    message: string,
    type?: NotificationType,
    duration?: number,
    options?: {
      actionLabel?: string;
      onAction?: () => void;
    }
  ) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const notify = useCallback((
    message: string,
    type: NotificationType = 'info',
    duration = 5000,
    options?: {
      actionLabel?: string;
      onAction?: () => void;
    }
  ) => {
    const id = Date.now().toString() + Math.random().toString();
    const newNotification: Notification = {
      id,
      message,
      type,
      duration,
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
    };
    
    setNotifications(prev => [...prev, newNotification].slice(-4));
  }, []);

  const removeNotification = useCallback((id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  return (
    <NotificationContext.Provider value={{ notify }}>
      {children}
      <ToastContainer notifications={notifications} removeNotification={removeNotification} />
    </NotificationContext.Provider>
  );
};

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};