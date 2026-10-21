/**
 * Error Monitoring and Logging Utilities
 * 
 * Provides centralized error tracking, logging, and monitoring capabilities.
 * Ready for integration with services like Sentry, LogRocket, or custom backends.
 */

import { newId } from './id';
import { todayISO } from './dates';

export interface ErrorLog {
  id: string;
  timestamp: string;
  message: string;
  stack?: string;
  componentStack?: string;
  module?: string;
  userAgent: string;
  url: string;
  severity: 'error' | 'warning' | 'info';
  context?: Record<string, any>;
}

export interface ErrorStats {
  totalErrors: number;
  errorsByModule: Record<string, number>;
  errorsByType: Record<string, number>;
  recentErrors: ErrorLog[];
}

const ERROR_STORAGE_KEY = 'saldo_errors';
const MAX_STORED_ERRORS = 50;
/** Cap on one stringified console argument, so a big object cannot fill the store. */
const MAX_LOGGED_VALUE = 500;

/**
 * Log an error to local storage and console
 */
export function logError(
  error: Error | string,
  context?: {
    module?: string;
    componentStack?: string;
    severity?: 'error' | 'warning' | 'info';
    additionalContext?: Record<string, any>;
  }
): void {
  const errorLog: ErrorLog = {
    id: generateErrorId(),
    timestamp: new Date().toISOString(),
    message: typeof error === 'string' ? error : error.message,
    stack: typeof error === 'object' ? error.stack : undefined,
    componentStack: context?.componentStack,
    module: context?.module || 'Unknown',
    userAgent: navigator.userAgent,
    url: window.location.href,
    severity: context?.severity || 'error',
    context: context?.additionalContext,
  };

  // Log to console
  if (errorLog.severity === 'error') {
    console.error('[Error Monitor]', errorLog);
  } else if (errorLog.severity === 'warning') {
    console.warn('[Error Monitor]', errorLog);
  } else {
    console.info('[Error Monitor]', errorLog);
  }

  // Store in localStorage
  storeError(errorLog);

  // Send to monitoring service (if configured)
  sendToMonitoringService(errorLog);
}

/**
 * Generate a unique error ID
 */
function generateErrorId(): string {
  return newId('err');
}

/**
 * Store error in localStorage
 */
function storeError(errorLog: ErrorLog): void {
  try {
    const errors = getStoredErrors();
    errors.push(errorLog);

    // Keep only the most recent errors
    const recentErrors = errors.slice(-MAX_STORED_ERRORS);

    localStorage.setItem(ERROR_STORAGE_KEY, JSON.stringify(recentErrors));
  } catch (e) {
    console.error('Failed to store error:', e);
  }
}

/**
 * Get all stored errors from localStorage.
 *
 * Whatever sits under the storage key was written by some earlier build of the
 * app, so it cannot be trusted to match ErrorLog. Entries predating the id
 * field have none, and entries from the Date.now() generator can share one with
 * a sibling logged in the same millisecond. React renders this list keyed by
 * id, and either flaw makes it report the rows as unkeyed, so ids are repaired
 * here rather than in the view: every caller - the list, the export, the
 * selected-error dialog - then gets entries it can rely on.
 */
export function getStoredErrors(): ErrorLog[] {
  try {
    const stored = localStorage.getItem(ERROR_STORAGE_KEY);
    if (!stored) return [];

    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    return parsed.map((entry): ErrorLog => {
      const id =
        typeof entry?.id === 'string' && entry.id !== '' && !seen.has(entry.id)
          ? entry.id
          : newId('err');
      seen.add(id);
      return { ...entry, id };
    });
  } catch (e) {
    console.error('Failed to retrieve errors:', e);
    return [];
  }
}

/**
 * Clear all stored errors
 */
export function clearStoredErrors(): void {
  try {
    localStorage.removeItem(ERROR_STORAGE_KEY);
  } catch (e) {
    console.error('Failed to clear errors:', e);
  }
}

/**
 * Get error statistics
 */
export function getErrorStats(): ErrorStats {
  const errors = getStoredErrors();

  const errorsByModule: Record<string, number> = {};
  const errorsByType: Record<string, number> = {};

  errors.forEach((error) => {
    // Count by module
    const module = error.module || 'Unknown';
    errorsByModule[module] = (errorsByModule[module] || 0) + 1;

    // Count by type (extract from message)
    const errorType = extractErrorType(error.message);
    errorsByType[errorType] = (errorsByType[errorType] || 0) + 1;
  });

  return {
    totalErrors: errors.length,
    errorsByModule,
    errorsByType,
    recentErrors: errors.slice(-10),
  };
}

/**
 * Extract error type from message
 */
function extractErrorType(message: string): string {
  // Common error patterns
  if (message.includes('TypeError')) return 'TypeError';
  if (message.includes('ReferenceError')) return 'ReferenceError';
  if (message.includes('SyntaxError')) return 'SyntaxError';
  if (message.includes('NetworkError') || message.includes('fetch')) return 'NetworkError';
  if (message.includes('Unauthorized') || message.includes('401')) return 'AuthError';
  if (message.includes('404')) return 'NotFound';
  if (message.includes('500')) return 'ServerError';
  
  return 'Unknown';
}

/**
 * Send error to monitoring service (Sentry, LogRocket, etc.)
 */
function sendToMonitoringService(errorLog: ErrorLog): void {
  // TODO: Integrate with monitoring service
  
  // Example Sentry integration:
  // if (window.Sentry) {
  //   window.Sentry.captureException(new Error(errorLog.message), {
  //     level: errorLog.severity,
  //     tags: {
  //       module: errorLog.module,
  //     },
  //     extra: {
  //       ...errorLog.context,
  //       componentStack: errorLog.componentStack,
  //     },
  //   });
  // }

  // Example custom backend:
  // fetch('/api/errors', {
  //   method: 'POST',
  //   headers: { 'Content-Type': 'application/json' },
  //   body: JSON.stringify(errorLog),
  // }).catch(console.error);
}

/**
 * Set up global error handlers
 */
/**
 * Render one console argument as text.
 *
 * `String(value)` turns every object into "[object Object]", which is what the
 * stored log used to hold in place of the detail the console was showing.
 */
function describeConsoleArg(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;

  if (typeof value === 'object' && value !== null) {
    try {
      const json = JSON.stringify(value);
      if (json === undefined) return String(value);
      return json.length > MAX_LOGGED_VALUE ? `${json.slice(0, MAX_LOGGED_VALUE)}...` : json;
    } catch {
      // Circular, or a getter that throws.
      return String(value);
    }
  }

  return String(value);
}

/**
 * Apply the substitution the console itself performs.
 *
 * `console.error('unique "key" prop.%s%s See ...', stack, info)` prints the
 * arguments where the markers sit. Joining the arguments instead left the
 * markers in the text and stranded the values behind the closing sentence,
 * which is why every stored React warning read as `prop.%s%s See ...` with the
 * component name far from the complaint. Substituting first keeps the stored
 * copy identical to what the console displays.
 */
function formatConsoleArgs(args: unknown[]): string {
  const [template, ...rest] = args;

  if (typeof template !== 'string' || !/%[sdifoOc%]/.test(template)) {
    return args.map(describeConsoleArg).join(' ');
  }

  let used = 0;
  const filled = template.replace(/%([sdifoOc%])/g, (marker, spec: string) => {
    if (spec === '%') return '%';
    if (used >= rest.length) return marker; // more markers than arguments

    const value = rest[used++];
    switch (spec) {
      case 'd':
      case 'i': {
        const n = Number(value);
        return Number.isFinite(n) ? String(Math.trunc(n)) : 'NaN';
      }
      case 'f': {
        const n = Number(value);
        return Number.isFinite(n) ? String(n) : 'NaN';
      }
      case 'c':
        return ''; // a CSS directive: consumes its argument and prints nothing
      default:
        return describeConsoleArg(value);
    }
  });

  // Arguments past the last marker are appended, exactly as the console does.
  return [filled, ...rest.slice(used).map(describeConsoleArg)].join(' ');
}

export function setupGlobalErrorHandlers(): void {
  // Handle unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    logError(
      event.reason instanceof Error ? event.reason : new Error(String(event.reason)),
      {
        module: 'Global',
        severity: 'error',
        additionalContext: {
          type: 'UnhandledPromiseRejection',
          promise: event.promise,
        },
      }
    );
  });

  // Handle global errors
  window.addEventListener('error', (event) => {
    logError(event.error || event.message, {
      module: 'Global',
      severity: 'error',
      additionalContext: {
        type: 'UncaughtError',
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      },
    });
  });

  // Handle console errors (optional)
  const originalConsoleError = console.error;
  console.error = (...args: any[]) => {
    // Call original console.error
    originalConsoleError.apply(console, args);

    // Log to monitoring (but avoid infinite loops)
    if (args[0] !== '[Error Monitor]') {
      logError(formatConsoleArgs(args), {
        module: 'Console',
        severity: 'error',
      });
    }
  };
}

/**
 * Export error logs as JSON for debugging
 */
export function exportErrorLogs(): string {
  const errors = getStoredErrors();
  const stats = getErrorStats();

  return JSON.stringify(
    {
      exportDate: new Date().toISOString(),
      statistics: stats,
      errors,
    },
    null,
    2
  );
}

/**
 * Download error logs as a file
 */
export function downloadErrorLogs(): void {
  const data = exportErrorLogs();
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `saldo-errors-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
