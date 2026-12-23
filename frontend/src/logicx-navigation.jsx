import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from 'lucide-react'
import { useSidebar } from '@codexsun/ui/components/sidebar'

const sectionId = 'logicx-section-menu'

// MainWorkspace owns the header button and its click handler.
export function NavigationBrand({ goHome }) {
  const [slot, setSlot] = useState(null)
  const { open, openMobile, isMobile } = useSidebar()
  const drawerWasOpen = useRef(false)
  useLayoutEffect(() => {
    const toggle = document.querySelector('.logicx-shell [data-ito-section="01.1"] button[aria-label="Toggle application navigation"]')
    if (!toggle) return
    setSlot(toggle.parentElement)
    toggle.setAttribute('aria-expanded', String(isMobile ? openMobile : open))
    if (!isMobile || openMobile) toggle.setAttribute('aria-controls', sectionId)
    else toggle.removeAttribute('aria-controls')
    if (isMobile && drawerWasOpen.current && !openMobile) toggle.focus()
    drawerWasOpen.current = isMobile && openMobile
  }, [open, openMobile, isMobile])
  return slot && createPortal(<button type="button" className="lx-header-brand"
    title="LogicX home" aria-label="LogicX home" onClick={goHome}>
    <img alt="" src="/assets/logicx_app/images/logicx-logo.svg" />
  </button>, slot)
}

export default function LogicXNavigation({ navigation }) {
  const { open, isMobile, setOpen, setOpenMobile } = useSidebar()
  const [mobileSection, setMobileSection] = useState(null)
  const sections = navigation
  const home = sections[0]
  const active = sections.find(section => section.items.some(item => item.active))
    || home
  const current = isMobile ? sections.find(section => section.label === mobileSection) || active : active

  function select(item) {
    if (item.onSelect() !== false && isMobile) setOpenMobile(false)
  }
  function enter(section) {
    if (isMobile) {
      setMobileSection(section.label)
    } else if (section === active || section.items[0].onSelect() !== false) {
      setOpen(true)
    }
  }

  return <div className="lx-navigation">
    <nav className="lx-section-rail" aria-label="LogicX sections">
      {sections.map(section => <button type="button" key={section.label} title={section.label} aria-label={section.label}
        aria-pressed={current === section} onClick={() => enter(section)}><section.icon aria-hidden="true" /></button>)}
    </nav>
    <nav id={sectionId} className="lx-section-menu" aria-label={current.label + ' menu'} hidden={!isMobile && !open}>
      {(current !== home || isMobile) && <header>
        {current !== home && <strong>{current.label}</strong>}
        {isMobile && <button type="button" className="ml-auto" aria-label="Close navigation"
          onClick={() => setOpenMobile(false)}><XIcon /></button>}
      </header>}
      {current.items.map(item => <button type="button" key={item.label} aria-current={item.active ? 'page' : undefined}
        onClick={() => select(item)}><item.icon aria-hidden="true" /><span>{item.label}</span></button>)}
    </nav>
  </div>
}
