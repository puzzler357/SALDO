import React, { createContext, useContext, useState, useEffect } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  isDevMode: boolean;
  login: (input: string) => Promise<boolean>;
  logout: () => void;
  setDevMode: (enabled: boolean) => void;
  changePin: (newPin: string) => void;
  user: { name: string; role: string } | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEFAULT_PIN = '0000';
// Hardcoded recovery token for MVP. In production, this would be a generated token or backend logic.
const RECOVERY_TOKEN = 'admin-recovery'; 

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  // Settings
  const [isDevMode, setIsDevMode] = useState(false);
  const [currentPin, setCurrentPin] = useState(DEFAULT_PIN);

  useEffect(() => {
    // Check for existing session
    const session = localStorage.getItem('gas_auth_session');
    if (session) {
      setIsAuthenticated(true);
      setUser(JSON.parse(session));
    }
    
    // Load Settings
    const storedDevMode = localStorage.getItem('gas_dev_mode');
    if (storedDevMode) setIsDevMode(JSON.parse(storedDevMode));
    
    const storedPin = localStorage.getItem('gas_auth_pin');
    if (storedPin) setCurrentPin(storedPin);

    setIsLoading(false);
  }, []);

  const login = async (input: string): Promise<boolean> => {
    // Simulate network delay for realism
    await new Promise(resolve => setTimeout(resolve, 300));

    // 1. Dev Mode Bypass
    if (isDevMode) {
      const devUser = { name: 'Developer', role: 'Super Admin' };
      localStorage.setItem('gas_auth_session', JSON.stringify(devUser));
      setIsAuthenticated(true);
      setUser(devUser);
      return true;
    }

    // 2. Recovery Token Check
    if (input === RECOVERY_TOKEN) {
      const adminUser = { name: 'Recovery Admin', role: 'Administrator' };
      localStorage.setItem('gas_auth_session', JSON.stringify(adminUser));
      setIsAuthenticated(true);
      setUser(adminUser);
      return true;
    }

    // 3. Standard PIN Check
    if (input === currentPin) {
      const stdUser = { name: 'User', role: 'Accountant' };
      localStorage.setItem('gas_auth_session', JSON.stringify(stdUser));
      setIsAuthenticated(true);
      setUser(stdUser);
      return true;
    }

    return false;
  };

  const logout = () => {
    localStorage.removeItem('gas_auth_session');
    setIsAuthenticated(false);
    setUser(null);
  };

  const setDevMode = (enabled: boolean) => {
    setIsDevMode(enabled);
    localStorage.setItem('gas_dev_mode', JSON.stringify(enabled));
  };

  const changePin = (newPin: string) => {
    setCurrentPin(newPin);
    localStorage.setItem('gas_auth_pin', newPin);
  };

  if (isLoading) {
    return null; // Or a loading spinner
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, isDevMode, login, logout, setDevMode, changePin, user }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};