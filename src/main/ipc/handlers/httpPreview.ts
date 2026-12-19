import type { HttpSnippetPayload } from '../../../shared/httpPreview'
import { generateHttpSnippet } from '../../http/preview'
import { handleTrustedIpc } from '../trustedSender'

export function registerHttpPreviewHandlers() {
  handleTrustedIpc(
    'spaces:http:generate-code',
    (_, payload: HttpSnippetPayload) => generateHttpSnippet(payload),
    { mainWindowOnly: true },
  )
}
