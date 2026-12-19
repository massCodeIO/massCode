import os from 'node:os'
import path from 'node:path'
import fs from 'fs-extra'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteEntityFromStateAndDisk } from '../entityStorage'
import {
  isSafeRelativeVaultPath,
  resolveVaultFilePath,
} from '../pathContainment'

let rootDir = ''
let outsideDir = ''

describe('pathContainment', () => {
  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'masscode-vault-root-'))
    outsideDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'masscode-vault-outside-'),
    )
  })

  afterEach(() => {
    fs.removeSync(rootDir)
    fs.removeSync(outsideDir)
  })

  it('accepts safe relative vault paths and rejects traversal or absolute paths', () => {
    expect(isSafeRelativeVaultPath('folder/note.md')).toBe(true)
    expect(isSafeRelativeVaultPath('.masscode/inbox/item.md')).toBe(true)
    expect(isSafeRelativeVaultPath('../outside.md')).toBe(false)
    expect(isSafeRelativeVaultPath('a/../../outside.md')).toBe(false)
    expect(isSafeRelativeVaultPath('/etc/passwd')).toBe(false)
    expect(isSafeRelativeVaultPath('C:\\Windows\\System32')).toBe(false)
    expect(isSafeRelativeVaultPath('note.md\0.png')).toBe(false)
    expect(isSafeRelativeVaultPath('')).toBe(false)

    expect(resolveVaultFilePath(rootDir, 'a/../../outside.md')).toBeNull()
    expect(resolveVaultFilePath(rootDir, '/etc/passwd')).toBeNull()
    expect(resolveVaultFilePath(rootDir, 'notes/a.md')).toBe(
      path.resolve(rootDir, 'notes/a.md'),
    )
  })

  it('refuses to delete a file outside rootPath via poisoned state entry', () => {
    const outsideFile = path.join(outsideDir, 'precious.txt')
    fs.writeFileSync(outsideFile, 'keep me')
    const relativeEscape = path.relative(rootDir, outsideFile)
    const stateEntities = [{ id: 1, filePath: relativeEscape }]

    deleteEntityFromStateAndDisk({
      id: 1,
      rootPath: rootDir,
      runtimeEntities: [{ id: 1, filePath: relativeEscape }],
      stateEntities,
    })

    expect(fs.existsSync(outsideFile)).toBe(true)
    expect(fs.readFileSync(outsideFile, 'utf8')).toBe('keep me')
  })
})
