import { EntryFocusBoundary } from './entry-focus'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { EntryGuard } from './entry-guard'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import '@codexsun/ui/globals.css'
import App from './App'
import './logicx-silver.css'
import { ThemeProvider } from '@codexsun/ui/theme'

document.documentElement.classList.add('logicx-shell')
const router = createBrowserRouter([{ path: '*', element: <EntryGuard><EntryFocusBoundary><App /></EntryFocusBoundary></EntryGuard> }], { basename: '/logicx-app' })
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider defaultTheme="system" defaultColorTheme="silver" storageKey="logicx.theme" colorStorageKey="logicx.color-theme">
      <RouterProvider router={router} />
    </ThemeProvider>
  </React.StrictMode>,
)
