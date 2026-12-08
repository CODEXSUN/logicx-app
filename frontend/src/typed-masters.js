export const legacyMasterTypes = {
  colours: 'Colour', sizes: 'Size', 'production-processes': 'Production Process',
  'machine-types': 'Machine Type', buyers: 'Buyer',
}

export const lookupTypes = {
  buyers: 'Buyer', colours: 'Colour', sizes: 'Size', processes: 'Production Process', machineTypes: 'Machine Type',
}

export function typeQuery(type) {
  return type ? '?' + new URLSearchParams({ type }) : ''
}

export function selectableOptions(options = [], value) {
  return options.filter(option => !option.inactive || option.value === value)
}
