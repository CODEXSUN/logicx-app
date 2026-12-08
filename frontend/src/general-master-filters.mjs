export function filterGeneralMasters(records, type = '', status = '') {
  return records.filter(record => (!type || record.type === type) &&
    (!status || (status === 'active' ? Boolean(record.active) : !record.active)))
}

export function buildGeneralMasterFilterOptions(records, heads, type, status) {
  const statusLabel = value => value === 'active' ? 'Active' : value === 'inactive' ? 'Inactive' : 'All'
  const countFor = (head, filterStatus) => filterGeneralMasters(records, head, filterStatus).length
  return [
    { heading: 'Master Head', label: 'All heads', value: '', checked: !type, count: countFor('', status) },
    ...heads.map(head => ({ heading: 'Master Head', label: head, value: head, checked: type === head, count: countFor(head, status) })),
    ...['', 'active', 'inactive'].map(value => ({
      heading: 'Status', label: statusLabel(value), value: `status:${value}`, checked: status === value,
      count: countFor(type, value),
    })),
  ]
}
