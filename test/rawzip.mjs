// A zip assembler for test fixtures that can break any field. Separate from lib/zip-write.js so a
// fixture does not inherit the writer's assumptions.
import { crc32, deflateRawSync } from 'node:zlib'

/**
 * entries: [{ name, data, method = 0, flags = 0, external = 0, extra = Buffer(0),
 *             local: { ...field overrides }, central: { ...field overrides }, body }]
 * end: overrides for the end record; trailer: bytes appended after it.
 */
export function rawZip(entries, { end = {}, trailer = Buffer.alloc(0), gap = 0 } = {}) {
  const parts = []
  const centrals = []
  let offset = 0
  for (const e of entries) {
    const method = e.method ?? 0
    const data = e.data
    const body = e.body ?? (method === 8 ? deflateRawSync(data) : data)
    const name = Buffer.from(e.name, 'latin1')
    const extra = e.extra ?? Buffer.alloc(0)
    const base = {
      flags: e.flags ?? 0, method, crc: crc32(data), compressedSize: body.length,
      uncompressedSize: data.length, nameLength: name.length, extraLength: extra.length,
    }
    const { local: override } = e
    const l = { ...base, ...override }
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(l.flags, 6)
    local.writeUInt16LE(l.method, 8)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(l.crc >>> 0, 14)
    local.writeUInt32LE(l.compressedSize >>> 0, 18)
    local.writeUInt32LE(l.uncompressedSize >>> 0, 22)
    local.writeUInt16LE(l.nameLength, 26)
    local.writeUInt16LE(l.extraLength, 28)
    parts.push(local, name, extra, body)

    const c = { ...base, external: e.external ?? 0, offset, diskStart: 0, ...e.central }
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(c.flags, 8)
    central.writeUInt16LE(c.method, 10)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(c.crc >>> 0, 16)
    central.writeUInt32LE(c.compressedSize >>> 0, 20)
    central.writeUInt32LE(c.uncompressedSize >>> 0, 24)
    central.writeUInt16LE(c.nameLength, 28)
    central.writeUInt16LE(c.extraLength, 30)
    central.writeUInt16LE(c.diskStart, 34)
    central.writeUInt32LE(c.external >>> 0, 38)
    central.writeUInt32LE(c.offset >>> 0, 42)
    centrals.push(central, name, extra)
    offset += 30 + name.length + extra.length + body.length
  }
  if (gap) { parts.push(Buffer.alloc(gap)); offset += gap }
  const cd = Buffer.concat(centrals)
  const r = { disk: 0, cdDisk: 0, onDisk: entries.length, total: entries.length, cdSize: cd.length, cdOffset: offset, commentLength: trailer.length, ...end }
  const record = Buffer.alloc(22)
  record.writeUInt32LE(0x06054b50, 0)
  record.writeUInt16LE(r.disk, 4)
  record.writeUInt16LE(r.cdDisk, 6)
  record.writeUInt16LE(r.onDisk, 8)
  record.writeUInt16LE(r.total, 10)
  record.writeUInt32LE(r.cdSize >>> 0, 12)
  record.writeUInt32LE(r.cdOffset >>> 0, 16)
  record.writeUInt16LE(r.commentLength, 20)
  return Buffer.concat([...parts, cd, record, trailer])
}
