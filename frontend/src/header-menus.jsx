import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BellIcon, CheckIcon, PaletteIcon, RotateCwIcon, LogOutIcon, UserRoundIcon, XIcon } from 'lucide-react'
import { Button, buttonVariants } from '@codexsun/ui/components/button'
import { Avatar, AvatarFallback } from '@codexsun/ui/components/avatar'
import { cn } from '@codexsun/ui/lib/utils'
import { mdiTopMenuButtonClassName } from '@codexsun/ui/layouts/mdi-main/mdi-top-menu-control'
import { notificationApi } from './api'

function meta(name) {
  return document.querySelector('meta[name="logicx-' + name + '"]')?.content || ''
}

export function sessionName(user) {
  return (user === meta('user') && meta('display-name').trim()) || user || 'LogicX user'
}

const home = { label: 'LogicX', href: '/logicx-app', logo: '/assets/logicx_app/images/logicx-logo.svg' }
function launcherApps(user) {
  if (user !== meta('user')) return [home]
  try {
    return [home, ...JSON.parse(meta('apps')).filter(app =>
      /^\/desk\//.test(app.href) && /^\/assets\/(erpnext|frappe)\//.test(app.logo))]
  } catch { return [home] }
}

function Notifications() {
  const [result, setResult] = useState(null)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    notificationApi.list().then(data => {
      if (current) setResult({ rows: data.notification_logs })
    }).catch(() => { if (current) setResult({ error: true }) })
    return () => { current = false }
  }, [attempt])
  if (!result) return <p role="status">Loading notifications…</p>
  if (!Array.isArray(result.rows)) return <p role="alert">Couldn’t load notifications. <button className="inline-flex items-center gap-1" onClick={() => { setResult(null); retry(n => n + 1) }}><RotateCwIcon aria-hidden="true" className="size-4" />Retry</button></p>
  if (!result.rows.length) return <p>No notifications</p>
  return <ul>{result.rows.map(row => <li key={row.name}>{row.subject?.replace(/<[^>]*>/g, '')}</li>)}</ul>
}

function DotGrid() {
  return <span className="grid size-4 grid-cols-3 place-items-center gap-px" aria-hidden="true">
    {Array.from({length: 9}, (_, i) => <span key={i} className="size-1 rounded-full bg-current" />)}
  </span>
}

function ProfileAvatar({ name, large = false }) {
  return <Avatar className={large ? 'size-20 border-4 border-background ring-2 ring-border' : 'size-full'}>
    <AvatarFallback className={cn('bg-foreground/10 text-foreground', large ? 'text-2xl' : 'text-sm font-medium')}>
      {name.trim().charAt(0).toUpperCase() || '—'}
    </AvatarFallback>
  </Avatar>
}

const menus = [
  ['notifications', 'Notifications', BellIcon],
  ['appSwitcher', 'Open applications', DotGrid],
  ['profileMenu', 'Open profile', UserRoundIcon],
]

export default function HeaderMenus({ features, session, goHome, openAppearance, leave, signOut }) {
  const [open, setOpen] = useState(null)
  const root = useRef(null)
  const panel = useRef(null)
  const trigger = useRef(null)
  function close(restore = false) {
    setOpen(null)
    if (restore) trigger.current?.focus()
  }
  useLayoutEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (!open) return
    const outside = e => { if (!root.current?.contains(e.target)) close() }
    const escape = e => { if (e.key === 'Escape') { e.preventDefault(); close(true) } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  function destination(event, href) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    close(true)
    if (href === home.href) goHome()
    else leave(() => window.location.assign(href))
  }
  return <div className="lx-header-menus" ref={root}>
    {menus.filter(([key]) => features[key]).map(([key, label, Icon]) =>
      <button key={key} type="button" aria-label={label}
        className={cn(buttonVariants({ variant: key === 'notifications' ? 'ghost' : 'outline', size: 'icon' }),
          key === 'notifications' ? 'relative size-10 p-0 text-foreground' : mdiTopMenuButtonClassName,
          key === 'profileMenu' && 'p-0.5')}
        aria-expanded={open === key} aria-controls={open === key ? 'lx-header-popup' : undefined}
        onClick={e => { trigger.current = e.currentTarget; setOpen(current => current === key ? null : key) }}>
        {key === 'profileMenu' ? <ProfileAvatar name={sessionName(session)} /> : <Icon aria-hidden="true" />}
      </button>)}
    {open && features[open] && <section key={open} id="lx-header-popup"
      className={cn('lx-header-popup flex flex-col rounded-3xl bg-popover text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10',
        open === 'profileMenu' ? 'gap-4 p-3' : 'gap-3 p-4')}
      style={{ '--lx-menu-offset': (root.current?.clientWidth || 0) - (trigger.current?.offsetLeft || 0) - (trigger.current?.offsetWidth || 0) + 'px' }}
      ref={panel} tabIndex={-1} aria-labelledby="lx-popup-title">
      <div className="flex items-center justify-between gap-3 px-2">
        {open === 'profileMenu' ? <span className="truncate text-muted-foreground">{session}</span> :
          <h2 id="lx-popup-title" className="text-base font-semibold">{open === 'appSwitcher' ? 'Apps' : 'Notifications'}</h2>}
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => close(true)}><XIcon /></Button>
      </div>
      {open === 'appSwitcher' && <div className="grid grid-cols-3 gap-x-3 gap-y-5 rounded-2xl border p-5">
        {launcherApps(session).map(app => <a href={app.href} key={app.label} onClick={e => destination(e, app.href)}
          className="flex min-w-0 flex-col items-center gap-2 rounded-xl p-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <span className={cn('relative grid size-11 place-items-center rounded-xl border bg-background shadow-sm',
            app === home && 'border-foreground/50 bg-muted')}>
            <img className="size-5" alt="" src={app.logo} />
            {app === home && <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-foreground text-background">
              <CheckIcon aria-hidden="true" className="size-2.5" /></span>}
          </span><span className="text-sm font-medium">{app.label}</span>
        </a>)}
      </div>}
      {open === 'profileMenu' && <>
        <div className="flex flex-col items-center gap-3 px-3"><ProfileAvatar name={sessionName(session)} large />
          <h2 id="lx-popup-title" className="text-xl font-semibold">Hi, {sessionName(session)}!</h2>
          <a href="/me" onClick={e => destination(e, '/me')} className={cn(buttonVariants({variant:'outline'}),'rounded-full px-5')}>
            <UserRoundIcon />Manage your profile</a></div>
        <a href="/logicx-app/settings/appearance" className={cn(buttonVariants({variant:'outline'}),'h-12 justify-start rounded-xl px-4')}
          onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); close(true); openAppearance() }}>
          <PaletteIcon aria-hidden="true" />Appearance</a>
        <Button variant="outline" className="h-12 justify-start rounded-xl px-4" onClick={() => { close(true); leave(signOut) }}><LogOutIcon />Log out</Button>
      </>}
      {open === 'notifications' && <Notifications />}
    </section>}
  </div>
}
