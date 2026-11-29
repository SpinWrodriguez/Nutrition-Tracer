import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import '@fontsource-variable/archivo'
import '@fontsource-variable/inter'

/*
 * A render error anywhere used to unmount the whole tree and leave a blank page,
 * with nothing to tap on a home-screen app (2026-11-29: one missing icon in the
 * add sheet did exactly that). This shows what broke and a Reload button instead.
 * Data is safe either way: it lives in localStorage / Supabase, not in React.
 */
class CrashScreen extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('App crashed:', error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight:'100svh', background:'var(--bg)', color:'var(--ink)', padding:'calc(env(safe-area-inset-top, 0px) + 32px) 24px 24px',
        fontFamily:"'Inter Variable','Inter',system-ui,sans-serif", display:'flex', flexDirection:'column', gap:14 }}>
        <div style={{ fontFamily:"'Archivo Variable','Archivo',system-ui,sans-serif", fontWeight:800, fontSize:28, textTransform:'uppercase', lineHeight:1 }}>
          Something broke
        </div>
        <p style={{ fontSize:15, color:'var(--muted)', lineHeight:1.5 }}>
          That screen hit an error. Your meals and weights are safe. Reload to carry on.
        </p>
        <code style={{ fontSize:12, color:'var(--muted)', background:'var(--surface-2)', padding:'8px 10px', borderRadius:10, wordBreak:'break-word' }}>
          {String(this.state.error?.message || this.state.error)}
        </code>
        <button onClick={() => window.location.reload()}
          style={{ alignSelf:'flex-start', padding:'12px 22px', borderRadius:99, border:'none', background:'var(--accent)', color:'var(--accent-ink)', fontSize:15, fontWeight:700, cursor:'pointer' }}>
          Reload
        </button>
      </div>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </React.StrictMode>,
)
