import LoadingIndicator from './loading-indicator'
import HeaderMenus, { sessionName } from './header-menus'
import Appearance from './appearance'
import WorkspaceBreadcrumbs from './workspace-breadcrumbs'
import { useEntryActions } from './entry-guard'
import { buildMetadata, buildLabel } from './build-metadata'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { HouseIcon, SaveIcon, PlusIcon, PencilIcon, BoxesIcon, BookOpenIcon, NetworkIcon, ReceiptTextIcon, CogIcon, HardHatIcon,
  CalendarRangeIcon, GanttChartSquareIcon, PackageOpenIcon, ListTodoIcon, ShirtIcon, ChartColumnIcon,
  FactoryIcon, ClipboardListIcon, MonitorIcon, GaugeIcon } from 'lucide-react'
import { MainWorkspace } from '@codexsun/ui/layouts/main-workspace'
import { sessionApi } from './api'
import { legacyMasterTypes, typeQuery } from './typed-masters'
import GeneralMasterRoutes from './general-master'
import LineMasterRoutes from './line-master'
import ProductionMasterRoutes from './production-master-routes'
import { productionMasters } from './production-masters'
import { Dashboard, dashboardRoutes } from './production-dashboard'
import { DashboardReports, ProductionReport, reports, reportsForRole } from './production-reports'
import { accessUrl, parseAccess } from './dashboard-data'
import { useLiveResource } from './dashboard-live'
import { transactions } from './production-workflows'
import './master-lists.css'
import { Button } from '@codexsun/ui/components/button'
import LogicXNavigation, { NavigationBrand } from './logicx-navigation'
import './logicx-desk.css'

const dashboardIcons = { Owner: GaugeIcon, Manager: ChartColumnIcon, Supervisor: ClipboardListIcon, 'Line Monitor': MonitorIcon }
const recordIcons = {
  orders: ReceiptTextIcon, machines: CogIcon, labours: HardHatIcon,
  'production-plans': CalendarRangeIcon, 'line-plannings': GanttChartSquareIcon, 'bundle-inwards': PackageOpenIcon,
  'production-tasks': ListTodoIcon, productions: ShirtIcon,
}
const dashboardLabels = { Owner: 'Dashboard 1', Manager: 'Dashboard 2', Supervisor: 'Dashboard 3', 'Line Monitor': 'Dashboard 4' }
function LogicXMark({ className }) {
  return <img alt="" className={className} src="/assets/logicx_app/images/logicx-logo.svg" />
}

export default function LogicXWorkspace() {
  const entryActions = useEntryActions()
  const location = useLocation()
  const navigate = useNavigate()
  const [user, setUser] = useState({ email: '', name: '', initials: '' })
  const [masterAction, setMasterAction] = useState(null)
  const grants = useLiveResource(accessUrl)
  const permission = useLiveResource('/api/method/frappe.client.has_permission?doctype=LogicX%20Order&docname=&perm_type=read')
  const access = grants.data && Array.isArray(grants.data.views) ? parseAccess(grants.data) : null
  if (access) access.workspace = Boolean(permission.data?.has_permission)
  const dashboardRole = Object.keys(dashboardRoutes).find(key => location.pathname === '/dashboards/' + dashboardRoutes[key])
  const dashboardHome = location.pathname === '/dashboards'
  const appearance = location.pathname === '/settings/appearance'
  const overview = location.pathname === '/'
  const report = reports.find(item => location.pathname === '/reports/' + item.path)

  function goTo(path) {
    navigate(path)
    return true
  }

  useEffect(() => {
    if (!permission.data?.has_permission) return
    let current = true
    sessionApi.currentUser().then(currentUser => {
      if (current) setUser({ ...currentUser, initials: currentUser.fallback })
    }).catch(() => {})
    return () => { current = false }
  }, [permission.data?.has_permission, access?.user])

  async function signOut() {
    await sessionApi.logout()
    window.location.assign('/login?redirect-to=/logicx-app')
  }
  // A dashboard-only session never mounts management forms or calls their resource APIs.
  // Keep an existing editor mounted during a background refresh to preserve unsaved input.
  const [workspaceAllowed, setWorkspaceAllowed] = useState(null)
  useEffect(() => {
    if (permission.data) setWorkspaceAllowed(Boolean(permission.data.has_permission))
    if (permission.error) setWorkspaceAllowed(false)
  }, [permission.data, permission.error])
  if (!workspaceAllowed || overview || dashboardRole || dashboardHome || report) {
    if (permission.error || grants.error) return <div className="p-6" role="alert">Access check failed. {permission.error || grants.error}
      <Button onClick={() => { permission.refresh(); grants.refresh() }}>Retry</Button></div>
    if (workspaceAllowed == null || !access) return <LoadingIndicator workspace label="Loading workspace access…" />
    if (dashboardRole && !access.roles.includes(dashboardRole)) {
      return <div className="p-6" role="alert">Dashboard access denied. <Button onClick={() => navigate('/')}>Back to workspace</Button></div>
    }
    if (report && !access.reports.includes(report.id)) {
      return <div className="p-6" role="alert">Report access denied. <Button onClick={() => navigate('/')}>Back to Overview</Button></div>
    }
    if (report) {
      const role = access.roles.find(item => reportsForRole(item).includes(report.id))
      if (role) {
        const params = new URLSearchParams(location.search)
        params.set('report', report.path)
        return <Navigate replace to={'/dashboards/' + dashboardRoutes[role] + '?' + params + '#reports'} />
      }
    }
    if (dashboardHome && access.roles.length === 1) return <Navigate replace to={'/dashboards/' + dashboardRoutes[access.roles[0]]} />
    if (dashboardRole === 'Line Monitor') {
      return <Dashboard key={dashboardRole} role={dashboardRole} access={access} standalone signOut={signOut} />
    }
    if (overview && access.roles.length === 1 && access.roles[0] === 'Line Monitor') {
      return <Navigate replace to="/dashboards/line-monitor" />
    }
    if (!workspaceAllowed && !appearance && !overview && !dashboardRole && !dashboardHome && !report) return <Navigate replace to="/" />
  }

  const productionPages = [...productionMasters, ...transactions]
  const activeProductionMaster = productionPages.find(master => location.pathname.split('/')[1] === master.path)
  const [section, record, operation] = location.pathname.split('/').filter(Boolean)
  const docLabel = activeProductionMaster?.label || {
    'general-masters': 'General Master', 'line-masters': 'Line Master',
  }[section]
  const action = operation === 'edit' ? 'Edit' : record === 'new' ? 'New' : record ? 'View' : null
  const showMasterHeader = Boolean(docLabel)
  const crumbs = docLabel ? { label: docLabel, listPath: '/' + section + (section === 'general-masters' ? typeQuery(new URLSearchParams(location.search).get('type')) : ''), action } :
    dashboardRole || dashboardHome ? { label: 'Dashboard', listPath: '/dashboards', action: dashboardRole } :
    appearance ? { label: 'Appearance' } : report ? { label: report.label } : null
  const navigation = [
    { label: 'Overview', icon: HouseIcon, items: [
      { label: 'Overview', icon: HouseIcon, active: overview, onSelect: () => goTo('/') },
      ...(access?.roles || []).map(role => ({
      label: dashboardLabels[role], icon: dashboardIcons[role], active: dashboardRole === role,
      onSelect: () => goTo('/dashboards/' + dashboardRoutes[role]),
    }))] },
    ...(workspaceAllowed ? [{
      label: 'Master', icon: BoxesIcon,
      items: [{ label: 'General Master', icon: BookOpenIcon,
        active: location.pathname.startsWith('/general-masters'),
        onSelect: () => goTo('/general-masters') },
        { label: 'Line Master', icon: NetworkIcon,
          active: location.pathname.startsWith('/line-masters'),
          onSelect: () => goTo('/line-masters') },
        ...productionMasters.map(master => ({
          label: master.label, icon: recordIcons[master.path], active: activeProductionMaster === master,
          onSelect: () => goTo('/' + master.path),
        }))],
    },
    {
      label: 'Production', icon: FactoryIcon,
      items: transactions.map(page => ({
        label: page.label, icon: recordIcons[page.path], active: activeProductionMaster === page,
        onSelect: () => goTo('/' + page.path),
      })),
    },
  ] : []),
  ]

  return (
    <MainWorkspace inheritTheme
      applicationIcon={LogicXMark}
      applicationId="logicx"
      applicationLogoUrl="/assets/logicx_app/images/logicx-logo.svg?v=3"
      applicationName={buildMetadata.appName}
      defaultFeatures={{ primaryActivityRail: false, secondaryUtilityRail: false }}
      apps={[{ active: true, onSelect: () => goTo('/'), icon: LogicXMark, label: 'LogicX' }]}
      contentClassName="min-h-0 min-w-0 overflow-y-auto"
      navigation={navigation}
      renderHeaderMenus={features => <HeaderMenus key={access?.user || user.email} features={features} session={access?.user || user.email}
        goHome={() => goTo('/')} openAppearance={() => goTo('/settings/appearance')} leave={entryActions.leave} signOut={signOut} />}
      notificationCount={0}
      onSearchChange={() => {}}
      primaryAction={null}
      sidebarContentClassName="lx-nav-host"
      sidebarContent={<LogicXNavigation navigation={navigation} />}
      showTopologyTools={false}
      statusLabel="Connected"
      statusEnd={buildLabel}
      user={{
        email: user.email || access?.user || '',
        initials: user.initials || access?.user?.slice(0, 1).toUpperCase() || '',
        name: user.name || access?.user || '',
        onSignOut: () => entryActions.leave(signOut),
      }}
      workspaceTitle="LogicX workspace"
      showWorkspaceTitleInHeader={false}
      showApplicationIdentity={false}
      showApplicationHeader={Boolean(crumbs)}
      applicationHeaderStart={crumbs && <WorkspaceBreadcrumbs {...crumbs} />}
      applicationHeaderEnd={showMasterHeader && masterAction ? <div className="flex gap-2">
        <Button size="sm" data-entry-save={masterAction.entry || undefined}
          disabled={masterAction.disabled} onClick={masterAction.onSelect}>
          {masterAction.entry ? <SaveIcon aria-hidden="true" /> : action === 'View' ? <PencilIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
          {masterAction.entry ? <span className="lx-save-label">{masterAction.label}</span> : masterAction.label}</Button>
      </div> : undefined}
    >
      <NavigationBrand goHome={() => goTo('/')} />
      <Routes>
        <Route path="/settings/appearance" element={<Appearance />} />
        {access && <Route path="/dashboards" element={<main className="lx-board"><header><h1>Dashboards</h1><div className="board-tools">
        <Button variant="outline" onClick={() => navigate('/')}>Overview</Button>
        <Button variant="ghost" onClick={signOut}>Sign out</Button></div></header>
        {access.roles.length ? <div className="board-metrics">{access.roles.map(role =>
          <Button variant="outline" key={role} title={role} onClick={() => goTo('/dashboards/' + dashboardRoutes[role])}>{dashboardLabels[role]}</Button>)}</div> :
          <p className="board-note">No dashboard assigned to this account.</p>}</main>} />}
        {access?.roles.map(role => <Route key={role} path={'/dashboards/' + dashboardRoutes[role]}
          element={<Dashboard Reports={DashboardReports} key={role} role={role} access={access} signOut={signOut} />} />)}
        {access && reports.filter(item => access.reports.includes(item.id)).map(item =>
          <Route key={item.id} path={'/reports/' + item.path} element={<ProductionReport key={access.user + item.id} report={item} access={access} />} />)}
        {Object.entries(legacyMasterTypes).map(([path, type]) => <Route key={path} path={'/' + path + '/*'}
          element={<Navigate replace to={'/general-masters' + (record ? record === 'new' ? '/new' : '/' + record + '/edit' : '') + typeQuery(type)} />} />)}
        {productionPages.map(master => <Route key={master.path} path={'/' + master.path + '/*'}
          element={<ProductionMasterRoutes key={master.path} master={master} setHeaderAction={setMasterAction} />} />)}
        <Route path="/line-masters/*" element={<LineMasterRoutes setHeaderAction={setMasterAction} />} />
        <Route path="/general-masters/workspace" element={<Navigate replace to="/general-masters" />} />
        <Route path="/general-masters/*" element={<GeneralMasterRoutes setHeaderAction={setMasterAction} />} />
        <Route path="/" element={access?.roles.length ? <Dashboard key={access.user + access.roles[0]} overview welcomeName={sessionName(access.user)} role={access.roles[0]} access={access} /> :
          <main className="lx-board"><header><h1>Welcome, {sessionName(access?.user)}</h1></header><p className="board-note">No live dashboard assigned to this account.</p></main>} />
        <Route path="/products/*" element={<Navigate replace to="/" />} />
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes>
    </MainWorkspace>
  )
}
