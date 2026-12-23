export function filterGeneralMasters(records, type = '', status = '') {
  return records.filter(record => (!type || record.type === type) &&
    (!status || (status === 'active' ? Boolean(record.active) : !record.active)))
}

export function buildGeneralMasterFilterOptions(records, heads, type, status) {
  const statusLabel = value => value === 'active' ? 'Active' : value === 'inactive' ? 'Inactive' : 'All'
  const countFor = (head, filterStatus) => filterGeneralMasters(records, head, filterStatus).length
  return [
    { label: 'All heads', value: '', checked: !type, count: countFor('', status) },
    ...heads.map(head => ({ label: head, value: head, checked: type === head, count: countFor(head, status) })),
    ...['', 'active', 'inactive'].map((value, index) => ({
      ...(index === 0 ? { dividerBefore: true } : {}),
      label: statusLabel(value), value: `status:${value}`, checked: status === value,
      count: countFor(type, value),
    })),
  ]
}
