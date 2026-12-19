import type { DialogOptions } from '../../types/ipc'
import { BrowserWindow, dialog } from 'electron'
import { handleTrustedIpc } from '../trustedSender'

export function registerDialogHandlers() {
  handleTrustedIpc<DialogOptions>(
    'main-menu:open-dialog',
    (event, payload) => {
      return new Promise<string>((resolve) => {
        const { properties, filters } = payload

        const dir = dialog.showOpenDialogSync(BrowserWindow.getFocusedWindow()!, {
          properties: properties || ['openDirectory', 'createDirectory'],
          ...(filters ? { filters } : {}),
        })

        if (dir) {
          resolve(dir[0])
        }
        else {
          resolve('')
        }
      })
    },
    { mainWindowOnly: true },
  )
}
