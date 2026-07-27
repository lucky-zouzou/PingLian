import React from 'react'

interface Props {
  children: React.ReactNode
  fallback?: React.ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, error: null }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] 捕获到渲染错误:', error.message)
    if (import.meta.env.DEV) {
      console.error('[ErrorBoundary] 组件栈:', info.componentStack)
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback
      }

      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100vh',
            padding: 24,
            background: '#f8fafc',
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          }}
        >
          <div style={{ textAlign: 'center', maxWidth: 480 }}>
            <div
              style={{
                fontSize: 48,
                marginBottom: 16,
              }}
            >
              ⚠️
            </div>
            <h2
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: '#1e293b',
                marginBottom: 8,
              }}
            >
              页面加载异常
            </h2>
            <p
              style={{
                fontSize: 14,
                color: '#64748b',
                marginBottom: 24,
                lineHeight: 1.6,
              }}
            >
              请刷新页面重试，如果问题持续请联系管理员。
            </p>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: '10px 24px',
                fontSize: 14,
                fontWeight: 600,
                color: '#fff',
                background: '#6366f1',
                border: 'none',
                borderRadius: 8,
                cursor: 'pointer',
              }}
            >
              刷新页面
            </button>

            {import.meta.env.DEV && this.state.error && (
              <pre
                style={{
                  textAlign: 'left',
                  marginTop: 24,
                  padding: 16,
                  background: '#f1f5f9',
                  borderRadius: 8,
                  overflow: 'auto',
                  fontSize: 12,
                  color: '#ef4444',
                  maxHeight: 200,
                }}
              >
                {this.state.error.message}
                {'\n\n'}
                {this.state.error.stack}
              </pre>
            )}
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
