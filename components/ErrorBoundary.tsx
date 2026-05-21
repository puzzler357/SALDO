import React, { Component, ErrorInfo, ReactNode } from "react";
import { Icon } from "./Icons";

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  module?: string;
  showDetails?: boolean;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    
    this.setState({ errorInfo });
    
    // Call optional error handler
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }
    
    // Log to error monitoring service
    this.logErrorToService(error, errorInfo);
  }

  private logErrorToService(error: Error, errorInfo: ErrorInfo): void {
    const errorData = {
      message: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
      module: this.props.module || 'Unknown',
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      url: window.location.href,
    };

    // Store in localStorage for debugging
    try {
      const errors = JSON.parse(localStorage.getItem('gas_errors') || '[]');
      errors.push(errorData);
      // Keep only last 10 errors
      localStorage.setItem('gas_errors', JSON.stringify(errors.slice(-10)));
    } catch (e) {
      console.error('Failed to log error:', e);
    }

    // TODO: Integrate with Sentry or similar service
    // Sentry.captureException(error, { contexts: { react: errorInfo } });
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: undefined, errorInfo: undefined });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleHardReset = () => {
    if (window.confirm("Это удалит все данные приложения. Вы уверены? / This will wipe all app data. Sure?")) {
      localStorage.clear();
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default fallback UI
      return (
        <div className="min-h-screen bg-light-bg dark:bg-dark-bg flex flex-col items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-800 p-8 rounded-xl shadow-xl max-w-2xl w-full border border-gray-200 dark:border-gray-700">
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0">
                <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
                  <Icon name="warning" className="w-6 h-6 text-red-600 dark:text-red-400" />
                </div>
              </div>
              
              <div className="flex-1">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                  Something went wrong
                </h1>
                <p className="text-gray-600 dark:text-gray-300 mb-4">
                  {this.props.module 
                    ? `Произошла ошибка в модуле ${this.props.module}. / An error occurred in the ${this.props.module} module.`
                    : 'Произошла непредвиденная ошибка. / An unexpected error occurred.'}
                </p>

                {/* Error details */}
                {(this.props.showDetails || process.env.NODE_ENV === 'development') && this.state.error && (
                  <details className="mb-4" open={process.env.NODE_ENV === 'development'}>
                    <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Technical Details {process.env.NODE_ENV === 'development' && '(Development Only)'}
                    </summary>
                    <div className="bg-gray-100 dark:bg-gray-900 rounded p-4 text-sm font-mono overflow-auto max-h-96">
                      <p className="text-red-600 dark:text-red-400 font-bold mb-2">
                        {this.state.error.message}
                      </p>
                      <pre className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                        {this.state.error.stack}
                      </pre>
                      {this.state.errorInfo && (
                        <>
                          <p className="text-gray-700 dark:text-gray-300 font-bold mt-4 mb-2">
                            Component Stack:
                          </p>
                          <pre className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                            {this.state.errorInfo.componentStack}
                          </pre>
                        </>
                      )}
                    </div>
                  </details>
                )}

                {/* Action buttons */}
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={this.handleReset}
                    className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-blue-600 transition-colors flex items-center gap-2"
                  >
                    <Icon name="refresh" className="w-4 h-4" />
                    Try Again
                  </button>
                  
                  <button
                    onClick={this.handleReload}
                    className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors flex items-center gap-2"
                  >
                    <Icon name="refresh" className="w-4 h-4" />
                    Reload Page
                  </button>

                  <a
                    href="/"
                    className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors flex items-center gap-2"
                  >
                    <Icon name="home" className="w-4 h-4" />
                    Go Home
                  </a>

                  <button
                    onClick={this.handleHardReset}
                    className="px-4 py-2 bg-white dark:bg-gray-800 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                  >
                    Emergency Reset
                  </button>
                </div>

                {/* Help text */}
                <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
                  If this problem persists, please check the browser console for more details.
                </p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * HOC to wrap components with Error Boundary
 */
export function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  moduleName?: string
): React.FC<P> {
  const WrappedComponent: React.FC<P> = (props) => (
    <ErrorBoundary module={moduleName}>
      <Component {...props} />
    </ErrorBoundary>
  );

  WrappedComponent.displayName = `withErrorBoundary(${Component.displayName || Component.name || 'Component'})`;

  return WrappedComponent;
}