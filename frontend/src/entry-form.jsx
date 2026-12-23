import { useEntryKeyboard } from './entry-keyboard'
import FormLookup from './form-lookup'
import { useRef } from 'react'
import { useInitialEntryFocus } from './entry-focus'
import { MasterForm } from '@codexsun/ui/blocks/master-list'

export default function EntryForm({ title, description, renderField, ...props }) {
  const container = useRef(null)
  useInitialEntryFocus(container)
  useEntryKeyboard(container)
  return <section ref={container} className="lx-entry" aria-label={title}>
    {description && <p className="mb-4 text-sm text-muted-foreground">{description}</p>}
    <MasterForm {...props} title={title} hideSubmitButton renderField={(field, control) =>
      renderField?.(field, control) ?? (field.options ? <FormLookup {...control} label={field.label} required={field.required}
        options={field.options} onValueChange={control.onChange} /> : null)} />
  </section>
}
