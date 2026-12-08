import { CheckIcon, LaptopIcon, MoonIcon, SunIcon } from 'lucide-react'
import { colorThemes, useColorTheme, useTheme } from '@codexsun/ui/theme'

const modes = [
  { id: 'system', name: 'System', icon: LaptopIcon, description: 'Follow your device' },
  { id: 'light', name: 'Light', icon: SunIcon },
  { id: 'dark', name: 'Dark', icon: MoonIcon },
]

const colors = {
  silver: ["#ffffff", "#323236", "#f5f5f7", "#e9edf5"],
  neutral: ["oklch(1 0 0)", "oklch(0.205 0 0)", "oklch(0.97 0 0)", "oklch(0.97 0 0)"],
  blue: ["oklch(1 0 0)", "oklch(0.55 0.2 260)", "oklch(0.96 0.018 255)", "oklch(0.94 0.03 255)"],
  violet: ["oklch(1 0 0)", "oklch(0.54 0.22 293)", "oklch(0.96 0.018 293)", "oklch(0.94 0.035 293)"],
  emerald: ["oklch(1 0 0)", "oklch(0.52 0.14 160)", "oklch(0.96 0.02 160)", "oklch(0.94 0.035 160)"],
  orange: ["oklch(1 0 0)", "oklch(0.63 0.18 48)", "oklch(0.96 0.025 72)", "oklch(0.94 0.045 72)"],
  studio: ["#191a1c", "#9cd2ae", "#26282c", "#26282c"],
}

export default function Appearance() {
  const { theme, setTheme } = useTheme()
  const { colorTheme, setColorTheme } = useColorTheme()
  return <main className="lx-appearance">
    <header><h1>Appearance</h1><p>Changes apply immediately and are saved on this device.</p></header>
    <fieldset><legend>Appearance mode</legend><div className="lx-modes">
      {modes.map(({ id, name, icon: Icon, description }) =>
        <label key={id}><input type="radio" name="appearance-mode" value={id} checked={theme === id}
          onChange={() => setTheme(id)} aria-label={name} />
          <Icon aria-hidden="true" /><span>{name}{description && <small>{description}</small>}</span>
          {theme === id && <CheckIcon className="lx-selected" aria-hidden="true" />}
        </label>)}
    </div></fieldset>
    <fieldset><legend>Design theme</legend><div className="lx-palettes">
      {colorThemes.map(({ id, name }) =>
        <label key={id}><input type="radio" name="design-theme" value={id} checked={colorTheme === id}
          onChange={() => setColorTheme(id)} aria-label={name} />
          <span className="lx-swatches" aria-hidden="true">{colors[id].map((color, i) =>
            <i key={i} style={{backgroundColor:color}} />)}</span>
          <span>{name}</span>{colorTheme === id && <CheckIcon className="lx-selected" aria-hidden="true" />}
        </label>)}
    </div></fieldset>
  </main>
}
