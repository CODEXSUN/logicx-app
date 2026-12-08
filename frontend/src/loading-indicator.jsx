import './loading-indicator.css'

export default function LoadingIndicator({ label, workspace = false }) {
  return <div className={workspace ? 'lx-loader lx-loader-workspace' : 'lx-loader'} role="status">
    <img src="/assets/logicx_app/images/logicx-logo.svg?v=3" alt="" width="32" height="25" />
    <span className="sr-only">{label}</span>
  </div>
}
