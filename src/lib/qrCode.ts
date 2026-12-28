/**
 * A QR code for a short link: bytes, medium error correction (survives a
 * smudge or a glare), versions 1 to 10 (up to 213 bytes). Returns the rows of
 * dark modules, without the quiet border.
 */

// Per version: error correction bytes per block, then [blocks, data bytes] groups.
const BLOCKS: { size: number; groups: [number, number][] }[] = [
  { size: 10, groups: [[1, 16]] }, { size: 16, groups: [[1, 28]] }, { size: 26, groups: [[1, 44]] }, { size: 18, groups: [[2, 32]] },
  { size: 24, groups: [[2, 43]] }, { size: 16, groups: [[4, 27]] }, { size: 18, groups: [[4, 31]] }, { size: 22, groups: [[2, 38], [2, 39]] },
  { size: 22, groups: [[3, 36], [2, 37]] }, { size: 26, groups: [[4, 43], [1, 44]] },
]
const ALIGNMENT = [[], [18], [22], [26], [30], [34], [22, 38], [24, 42], [26, 46], [28, 50]]

// Multiplication in the field QR codes compute in (x^8 + x^4 + x^3 + x^2 + 1).
function multiply(a: number, b: number): number {
  let product = 0
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d)
    product ^= ((b >>> bit) & 1) * a
  }
  return product
}

function errorCorrection(data: number[], size: number): number[] {
  const generator = new Array<number>(size).fill(0)
  generator[size - 1] = 1
  for (let i = 0, root = 1; i < size; i++, root = multiply(root, 2)) {
    for (let j = 0; j < size; j++) generator[j] = multiply(generator[j], root) ^ (generator[j + 1] ?? 0)
  }
  const rest = new Array<number>(size).fill(0)
  for (const byte of data) {
    const factor = byte ^ rest.shift()!
    rest.push(0)
    generator.forEach((value, index) => { rest[index] ^= multiply(value, factor) })
  }
  return rest
}

/** Data and its error correction, in the order the code holds them. */
function codewords(text: string): { version: number; bytes: number[] } {
  const input = [...new TextEncoder().encode(text)]
  const capacity = (version: number) => BLOCKS[version - 1].groups.reduce((sum, [count, length]) => sum + count * length, 0)
  let version = 1
  while (version <= 10 && input.length + (version < 10 ? 2 : 3) > capacity(version)) version++
  if (version > 10) throw new Error('Too long for a QR code')

  const bits: number[] = []
  const add = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  add(4, 4) // bytes
  add(input.length, version < 10 ? 8 : 16)
  input.forEach(byte => add(byte, 8))
  add(0, Math.min(4, capacity(version) * 8 - bits.length))
  while (bits.length % 8) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let pad = 0xec; data.length < capacity(version); pad ^= 0xec ^ 0x11) data.push(pad)

  const { size, groups } = BLOCKS[version - 1]
  const blocks: number[][] = []
  for (const [count, length] of groups) for (let i = 0; i < count; i++) blocks.push(data.splice(0, length))
  const corrections = blocks.map(block => errorCorrection(block, size))
  const bytes: number[] = []
  for (const list of [blocks, corrections]) {
    const longest = Math.max(...list.map(block => block.length))
    for (let i = 0; i < longest; i++) for (const block of list) if (i < block.length) bytes.push(block[i])
  }
  return { version, bytes }
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
]

/** How hard a pattern is to scan: long runs, solid squares, false corners, imbalance. */
function penalty(rows: boolean[][]): number {
  const size = rows.length
  let total = 0
  let dark = 0
  for (const at of [(a: number, b: number) => rows[a][b], (a: number, b: number) => rows[b][a]]) {
    for (let a = 0; a < size; a++) {
      let line = ''
      for (let b = 0; b < size; b++) line += at(a, b) ? '1' : '0'
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) total += run.length - 2
      for (const corner of ['10111010000', '00001011101']) {
        for (let from = line.indexOf(corner); from >= 0; from = line.indexOf(corner, from + 1)) total += 40
      }
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (rows[y][x]) dark++
    if (x && y && rows[y][x] === rows[y - 1][x] && rows[y][x] === rows[y][x - 1] && rows[y][x] === rows[y - 1][x - 1]) total += 3
  }
  return total + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10
}

export function qrCode(text: string): boolean[][] {
  const { version, bytes } = codewords(text)
  const size = version * 4 + 17
  const rows = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    rows[y][x] = dark
    fixed[y][x] = true
  }

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy))
      set(cx + dx, cy + dy, ring !== 2 && ring !== 4)
    }
  }
  const centers = version === 1 ? [] : [6, ...ALIGNMENT[version - 1]]
  const last = centers.at(-1)
  for (const cx of centers) for (const cy of centers) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === last) || (cx === last && cy === 6)) continue
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }
  const format = (mask: number) => {
    let rest = mask // medium correction is 00
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537)
    const bits = ((mask << 10) | rest) ^ 0x5412
    const bit = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)
  if (version >= 7) {
    let rest = version
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25)
    const bits = (version << 12) | rest
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1
      const a = size - 11 + i % 3
      const b = Math.floor(i / 3)
      set(a, b, dark); set(b, a, dark)
    }
  }

  // Two columns at a time from the right, up and down in turn, past the timing column.
  let index = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
      const x = right - j
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
      if (fixed[y][x] || index >= bytes.length * 8) continue
      rows[y][x] = ((bytes[index >>> 3] >>> (7 - (index & 7))) & 1) === 1
      index++
    }
  }

  const flip = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) rows[y][x] = !rows[y][x]
  }
  let best = 0
  let lowest = Infinity
  for (let mask = 0; mask < 8; mask++) {
    format(mask); flip(mask)
    const score = penalty(rows)
    if (score < lowest) { best = mask; lowest = score }
    flip(mask) // back
  }
  format(best); flip(best)
  return rows
}
