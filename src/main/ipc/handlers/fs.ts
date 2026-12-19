import type {
  ImportMarkdownFolderResponse,
  NoteExportResponse,
  NoteFolderSiteExportPrepareResponse,
  NoteFolderSiteExportResponse,
} from '../../types/ipc'
import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { extname, join, parse, relative } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import {
  ensureDirSync,
  lstat,
  readdir,
  readFile,
  realpath,
  writeFileSync,
} from 'fs-extra'
import slash from 'slash'
import {
  changeFolderIconWithUndo,
  parseFolderIconSetPayload,
  parseFolderIconWritePayload,
  setFolderIcon,
  undoFolderIconChange,
  writeFolderIcon,
} from '../../folderIcons'
import { pickNoteImage, writeCapturedNoteImage } from '../../noteImagePicker'
import { exportNote, parseNoteExportPayload } from '../../notesExport'
import {
  exportNoteFolderSite,
  parseNoteFolderSiteExportPayload,
  parseNoteFolderSiteExportPreparePayload,
  prepareNoteFolderSiteExport,
} from '../../notesFolderSiteExport'
import { exportRenderedArtifact } from '../../renderedArtifactExport'
import { parseNotesAssetWritePayload } from '../../storage/providers/markdown/notes/runtime'
import { getVaultPath } from '../../storage/providers/markdown/runtime/paths'
import { handleTrustedIpc } from '../trustedSender'

const ASSETS_DIR = 'assets'

// A short, URL- and filesystem-safe id for asset filenames. Uses the
// built-in crypto module so the main process keeps no dependency on the
// ESM-only nanoid, which cannot be `require`d from the compiled CommonJS
// build.
function generateAssetId() {
  return randomBytes(12).toString('base64url')
}

async function readMarkdownFolder(
  rootPath: string,
): Promise<ImportMarkdownFolderResponse> {
  const files: ImportMarkdownFolderResponse['files'] = []
  const warnings: ImportMarkdownFolderResponse['warnings'] = []
  const visitedDirectories = new Set<string>()

  async function visit(dirPath: string) {
    let resolvedDirPath = ''
    let entries: string[] = []

    try {
      resolvedDirPath = await realpath(dirPath)
      if (visitedDirectories.has(resolvedDirPath)) {
        return
      }

      visitedDirectories.add(resolvedDirPath)
      entries = await readdir(dirPath)
    }
    catch {
      warnings.push({
        code: 'fs.folderReadFailed',
        source: slash(relative(rootPath, dirPath)) || '.',
      })
      return
    }

    await Promise.all(
      entries.map(async (entry) => {
        const absolutePath = join(dirPath, entry)
        const relativePath = slash(relative(rootPath, absolutePath))

        try {
          const stat = await lstat(absolutePath)

          if (stat.isSymbolicLink()) {
            return
          }

          if (stat.isDirectory()) {
            await visit(absolutePath)
            return
          }

          if (!stat.isFile() || extname(entry).toLowerCase() !== '.md') {
            return
          }

          files.push({
            content: await readFile(absolutePath, 'utf8'),
            name: entry,
            relativePath,
          })
        }
        catch {
          warnings.push({
            code: 'fs.fileReadFailed',
            source: relativePath,
          })
        }
      }),
    )
  }

  await visit(rootPath)

  return { canceled: false, files, warnings }
}

const ALLOWED_ASSET_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
  '.ico',
])
const MAX_ASSET_BYTES = 20 * 1024 * 1024

export function registerFsHandlers() {
  const mainOnly = { mainWindowOnly: true } as const

  handleTrustedIpc(
    'fs:export-rendered-artifact',
    (_, payload: unknown) => exportRenderedArtifact(payload),
    mainOnly,
  )
  handleTrustedIpc(
    'fs:export-note',
    async (_, payload: unknown) => {
      const parsedPayload = parseNoteExportPayload(payload)
      if (!parsedPayload) {
        throw new TypeError('Invalid note export payload')
      }

      return exportNote(parsedPayload) satisfies Promise<NoteExportResponse>
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:prepare-note-folder-site-export',
    (_, payload: unknown) => {
      const parsedPayload = parseNoteFolderSiteExportPreparePayload(payload)
      if (!parsedPayload) {
        throw new TypeError('Invalid Notes folder site export payload')
      }

      return prepareNoteFolderSiteExport(
        parsedPayload,
      ) satisfies NoteFolderSiteExportPrepareResponse
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:export-note-folder-site',
    async (_, payload: unknown) => {
      const parsedPayload = parseNoteFolderSiteExportPayload(payload)
      if (!parsedPayload) {
        throw new TypeError('Invalid Notes folder site export payload')
      }

      return exportNoteFolderSite(
        parsedPayload,
      ) satisfies Promise<NoteFolderSiteExportResponse>
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:folder-icon:write',
    async (_, payload: unknown) => {
      const parsedPayload = parseFolderIconWritePayload(payload)
      if (!parsedPayload)
        throw new TypeError('Invalid folder icon payload')

      return writeFolderIcon(parsedPayload)
    },
    mainOnly,
  )
  handleTrustedIpc(
    'fs:folder-icon:change',
    (event, payload: unknown) =>
      changeFolderIconWithUndo(
        payload,
        BrowserWindow.fromWebContents(event.sender) ?? undefined,
      ),
    mainOnly,
  )
  handleTrustedIpc(
    'fs:folder-icon:undo',
    (_, payload: { id?: unknown }) => undoFolderIconChange(payload?.id),
    mainOnly,
  )

  handleTrustedIpc(
    'fs:folder-icon:set',
    async (_, payload: unknown) => {
      const parsedPayload = parseFolderIconSetPayload(payload)
      if (!parsedPayload)
        throw new TypeError('Invalid folder icon payload')

      await setFolderIcon(parsedPayload)
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:assets',
    (_, { buffer, fileName }: { buffer: ArrayBuffer, fileName: string }) => {
      const storagePath = getVaultPath()
      if (!storagePath) {
        throw new Error('Vault path is not configured')
      }
      if (typeof fileName !== 'string' || !fileName.trim()) {
        throw new TypeError('Invalid asset file name')
      }
      const ext = parse(fileName).ext.toLowerCase()
      if (!ALLOWED_ASSET_EXTENSIONS.has(ext)) {
        throw new Error('Unsupported asset file extension')
      }
      const bytes = Buffer.from(buffer)
      if (bytes.byteLength > MAX_ASSET_BYTES) {
        throw new Error('Asset exceeds maximum allowed size')
      }

      const assetsPath = join(storagePath, ASSETS_DIR)
      const name = `${generateAssetId()}${ext}`
      const dest = join(assetsPath, name)

      ensureDirSync(assetsPath)
      writeFileSync(dest, bytes)

      return slash(join(ASSETS_DIR, name))
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:pick-note-image',
    (event, payload: unknown) =>
      pickNoteImage(
        payload,
        BrowserWindow.fromWebContents(event.sender) ?? undefined,
      ),
    mainOnly,
  )

  handleTrustedIpc(
    'fs:notes-asset',
    async (_, payload: unknown) => {
      const parsedPayload = parseNotesAssetWritePayload(payload)
      if (!parsedPayload) {
        throw new TypeError('Invalid Notes asset payload')
      }

      return writeCapturedNoteImage(
        (payload as { vault?: unknown }).vault,
        parsedPayload.buffer,
        parsedPayload.ext,
      )
    },
    mainOnly,
  )

  handleTrustedIpc(
    'fs:import-markdown-folder',
    async () => {
      return new Promise<ImportMarkdownFolderResponse>((resolve) => {
        const window = BrowserWindow.getFocusedWindow()
        if (!window) {
          resolve({ canceled: true, files: [], warnings: [] })
          return
        }

        const result = dialog.showOpenDialogSync(window, {
          properties: ['openDirectory'],
        })

        if (!result?.[0]) {
          resolve({ canceled: true, files: [], warnings: [] })
          return
        }

        resolve(readMarkdownFolder(result[0]))
      })
    },
    mainOnly,
  )
}
