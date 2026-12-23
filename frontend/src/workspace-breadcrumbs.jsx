import { ChevronRightIcon, HouseIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function WorkspaceBreadcrumbs({ label, listPath, action }) {
  return <span role="navigation" aria-label="Breadcrumb" className="lx-breadcrumbs">
    <Link to="/" aria-label="Home" title="Home"><HouseIcon aria-hidden="true" /></Link>
    <ChevronRightIcon aria-hidden="true" />
    {action ? <>
      <Link to={listPath} title={label}>{label}</Link>
      <ChevronRightIcon aria-hidden="true" />
      <span aria-current="page">{action}</span>
    </> : <span aria-current="page">{label}</span>}
  </span>
}
