import { describe, expect, it } from 'vitest'
import {
  getManagedNotesAssetName,
  getWatchPathSpaceId,
  isCodeWatchPath,
  isHttpWatchPath,
  isManagedNotesAssetsPath,
  isMathWatchPath,
  isNotesWatchPath,
  isSpaceSyncRelevantPath,
  normalizeRelativeWatchPath,
  shouldIgnoreWatchPath,
  toCodeRelativePath,
} from '../watcherPaths'

describe('watcher routing', () => {
  const vaultRoot = '/vault'

  it('normalizes relative watch paths under the vault root', () => {
    expect(normalizeRelativeWatchPath(vaultRoot, '/vault/code/demo.md')).toBe(
      'code/demo.md',
    )
    expect(normalizeRelativeWatchPath(vaultRoot, 'notes/note.md')).toBe(
      'notes/note.md',
    )
    expect(normalizeRelativeWatchPath(vaultRoot, '/outside/file.md')).toBe(
      null,
    )
  })

  it('keeps math state file observable after flat layout migration', () => {
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/math/.state.yaml')).toBe(
      false,
    )
    expect(getWatchPathSpaceId('math/.state.yaml')).toBe('math')
  })

  it('keeps http state and request files observable', () => {
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/http/.state.yaml')).toBe(
      false,
    )
    expect(
      shouldIgnoreWatchPath(vaultRoot, '/vault/http/API/List posts.md'),
    ).toBe(false)
    expect(getWatchPathSpaceId('http/API/List posts.md')).toBe('http')
  })

  it('drops unknown vault-root entries from space routing', () => {
    expect(getWatchPathSpaceId('README.md')).toBe(null)
    expect(getWatchPathSpaceId('random-dir/file.md')).toBe(null)
  })

  it('keeps known space roots observable even for dotfiles', () => {
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/code/.gitkeep')).toBe(
      false,
    )
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/notes/.obsidian')).toBe(
      false,
    )
  })

  it('routes managed Notes assets without hiding legacy assets', () => {
    expect(
      getManagedNotesAssetName('notes/.masscode/assets/abcdefghijklmnop.png'),
    ).toBe('abcdefghijklmnop.png')
    expect(
      getManagedNotesAssetName('notes/assets/abcdefghijklmnop.png'),
    ).toBeNull()
    expect(isManagedNotesAssetsPath('notes/.masscode/assets')).toBe(true)
    expect(
      isManagedNotesAssetsPath('notes/.masscode/assets/nested/file.png'),
    ).toBe(true)
    expect(
      shouldIgnoreWatchPath(
        vaultRoot,
        '/vault/notes/assets/abcdefghijklmnop.png',
      ),
    ).toBe(false)
  })

  it('ignores hidden non-space paths', () => {
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/.git/config')).toBe(true)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/random/.cache/file')).toBe(
      true,
    )
  })

  it('recognizes code, notes, math and http space paths', () => {
    expect(isCodeWatchPath('code/demo.md')).toBe(true)
    expect(isCodeWatchPath('notes/demo.md')).toBe(false)
    expect(isNotesWatchPath('notes/demo.md')).toBe(true)
    expect(isMathWatchPath('math/.state.yaml')).toBe(true)
    expect(isHttpWatchPath('http/API/List posts.md')).toBe(true)
    expect(isHttpWatchPath('notes/demo.md')).toBe(false)
  })

  it('extracts code-relative paths only from code space entries', () => {
    expect(toCodeRelativePath('code')).toBe(null)
    expect(toCodeRelativePath('code/folder/demo.md')).toBe('folder/demo.md')
    expect(toCodeRelativePath('notes/demo.md')).toBe(null)
  })

  it('ignores OS, temp, and cloud-stub noise inside space directories', () => {
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/code/.DS_Store')).toBe(true)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/notes/Thumbs.db')).toBe(true)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/http/desktop.ini')).toBe(true)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/code/._demo.md')).toBe(true)
    expect(
      shouldIgnoreWatchPath(vaultRoot, '/vault/notes/.Note.md.abc123.tmp'),
    ).toBe(true)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/code/.demo.md.icloud')).toBe(
      true,
    )
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/notes/.cache.nosync')).toBe(
      true,
    )
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/code/.gitkeep')).toBe(false)
    expect(shouldIgnoreWatchPath(vaultRoot, '/vault/notes/.obsidian')).toBe(
      false,
    )
  })

  it('classifies space-relevant file paths for sync filtering', () => {
    expect(isSpaceSyncRelevantPath('code/demo.md')).toBe(true)
    expect(isSpaceSyncRelevantPath('code/.masscode/state.json')).toBe(true)
    expect(isSpaceSyncRelevantPath('code/Folder/.meta.yaml')).toBe(true)
    expect(isSpaceSyncRelevantPath('code/Folder/.icon.png')).toBe(true)
    expect(isSpaceSyncRelevantPath('code/.gitkeep')).toBe(false)
    expect(isSpaceSyncRelevantPath('notes/.obsidian')).toBe(false)
    expect(isSpaceSyncRelevantPath('notes/note.md')).toBe(true)
    expect(isSpaceSyncRelevantPath('notes/assets/pic.png')).toBe(true)
    expect(isSpaceSyncRelevantPath('notes/stray.txt')).toBe(false)
    expect(isSpaceSyncRelevantPath('http/.state.yaml')).toBe(true)
    expect(isSpaceSyncRelevantPath('http/.history/1/index.yaml')).toBe(true)
    expect(isSpaceSyncRelevantPath('http/API/List.md')).toBe(true)
    expect(isSpaceSyncRelevantPath('http/stray.png')).toBe(false)
    expect(isSpaceSyncRelevantPath('math/.state.yaml')).toBe(true)
    expect(isSpaceSyncRelevantPath('math/other.yaml')).toBe(false)
    expect(isSpaceSyncRelevantPath('drawings/Scene.excalidraw')).toBe(true)
    expect(isSpaceSyncRelevantPath('drawings/.hidden.excalidraw')).toBe(false)
  })
})
