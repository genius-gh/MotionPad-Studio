// Writes the zip subset of contract proposal, Z1–Z11. The reader in zip-read.js is written separately
// and shares none of this code, so one cannot hide a misreading in the other.
import { crc32, deflateRawSync } from 'node:zlib'

// Every entry time is pinned to the start of the DOS calendar, so the bytes never
// depend on file times. DOS date: day in bits 0-4, month in bits 5-8, years since its start above.
const DOS_DATE = (1 << 5) | 1
const DOS_TIME = 0

/**
 * entries: [{ name, data: Buffer, method: 0 | 8 }], written in the given order.
 * Returns the whole archive as one Buffer.
 */
export function writeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data, method } of entries) {
    if (method !== 0 && method !== 8) throw new Error(`unsupported method ${method} for ${name}`)
    const nameBytes = Buffer.from(name, 'ascii')
    const body = method === 8 ? deflateRawSync(data, { level: 9 }) : data
    const crc = crc32(data)
    const versionNeeded = method === 8 ? 20 : 10

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(versionNeeded, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(DOS_TIME, 10)
    local.writeUInt16LE(DOS_DATE, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, nameBytes, body)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(versionNeeded, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt16LE(DOS_TIME, 12)
    central.writeUInt16LE(DOS_DATE, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBytes)

    offset += 30 + nameBytes.length + body.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}
