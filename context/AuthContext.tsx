import React, { createContext, useContext, useState, useEffect } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  isDevMode: boolean;
  /** False in release builds, where the developer bypass does not exist. */
  isDevModeAvailable: boolean;
  login: (input: string) => Promise<boolean>;
  logout: () => void;
  setDevMode: (enabled: boolean) => void;
  changePin: (newPin: string) => void;
  user: { name: string; role: string } | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEFAULT_PIN = '0000';

/**
 * Both bypasses below are development conveniences and are compiled out of
 * release builds.
 *
 * A developer mode switched on by writing to localStorage, and a recovery
 * token identical in every copy that ships, are two ways past the login screen
 * that need no secret at all. In a product sold to customers they are not a
 * fallback, they are the way in.
 *
 * The PIN itself is still stored in the clear, and four digits are guessable
 * whether or not they are hashed; that is a policy question (length, forced
 * change on first run) rather than a storage one, and it is deliberately left
 * open here.
 */
const DEV_BUILD = import.meta.env.DEV;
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
    const session = localStorage.getItem('saldo_auth_session');
    if (session) {
      setIsAuthenticated(true);
      setUser(JSON.parse(session));
    }

    // Load Settings. The stored flag is read only where it can have an effect,
    // so a value left over from a development build cannot switch anything on
    // in a release one.
    if (DEV_BUILD) {
      const storedDevMode = localStorage.getItem('saldo_dev_mode');
      if (storedDevMode) setIsDevMode(JSON.parse(storedDevMode));
    }

    const storedPin = localStorage.getItem('saldo_auth_pin');
    if (storedPin) setCurrentPin(storedPin);

    setIsLoading(false);
  }, []);

  const login = async (input: string): Promise<boolean> => {
    // Simulate network delay for realism
    await new Promise(resolve => setTimeout(resolve, 300));

    // 1. Dev Mode Bypass (development builds only)
    if (DEV_BUILD && isDevMode) {
      const devUser = { name: 'Developer', role: 'Super Admin' };
      localStorage.setItem('saldo_auth_session', JSON.stringify(devUser));
      setIsAuthenticated(true);
      setUser(devUser);
      return true;
    }

    // 2. Recovery Token Check (development builds only)
    if (DEV_BUILD && input === RECOVERY_TOKEN) {
      const adminUser = { name: 'Recovery Admin', role: 'Administrator' };
      localStorage.setItem('saldo_auth_session', JSON.stringify(adminUser));
      setIsAuthenticated(true);
      setUser(adminUser);
      return true;
    }

    // 3. Standard PIN Check
    if (input === currentPin) {
      const stdUser = { name: 'User', role: 'Accountant' };
      localStorage.setItem('saldo_auth_session', JSON.stringify(stdUser));
      setIsAuthenticated(true);
      setUser(stdUser);
      return true;
    }

    return false;
  };

  const logout = () => {
    localStorage.removeItem('saldo_auth_session');
    setIsAuthenticated(false);
    setUser(null);
  };

  const setDevMode = (enabled: boolean) => {
    if (!DEV_BUILD) return;
    setIsDevMode(enabled);
    localStorage.setItem('saldo_dev_mode', JSON.stringify(enabled));
  };

  const changePin = (newPin: string) => {
    setCurrentPin(newPin);
    localStorage.setItem('saldo_auth_pin', newPin);
  };

  if (isLoading) {
    return null; // Or a loading spinner
  }

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isDevMode: DEV_BUILD && isDevMode,
        isDevModeAvailable: DEV_BUILD,
        login,
        logout,
        setDevMode,
        changePin,
        user
      }}
    >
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
