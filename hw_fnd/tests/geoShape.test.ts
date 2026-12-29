import assert from 'node:assert/strict'
import { test } from 'node:test'
import { borderOf, outerBorder } from '../src/utils/geoShape.ts'

const square = (x: number, y: number, clockwise = false): GeoJSON.Polygon => {
  const ring = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]
  return { type: 'Polygon', coordinates: [clockwise ? ring.reverse() : ring] }
}

test('붙은 두 칸을 합치면 사이의 변이 사라지고 한 바퀴로 이어진다', () => {
  for (const clockwise of [false, true]) {
    const border = outerBorder([square(0, 0), square(1, 0, clockwise)])
    assert.equal(border?.coordinates.length, 1)
    const [line] = border!.coordinates
    assert.equal(line.length, 7)
    assert.deepEqual(line[0], line[6])
    const has = (a: number[], b: number[]) => line.some((p, i) => i > 0 && [line[i - 1], p].every((q) => [a, b].some((r) => r[0] === q[0] && r[1] === q[1])))
    assert.equal(has([1, 0], [1, 1]), false)
  }
})

test('떨어진 칸(섬)은 따로 두른다', () => {
  assert.equal(outerBorder([square(0, 0), square(5, 5)])?.coordinates.length, 2)
})

test('면이 없으면 테두리도 없다', () => {
  assert.equal(outerBorder([]), null)
  assert.equal(outerBorder([null, { type: 'Point', coordinates: [0, 0] }]), null)
  assert.equal(borderOf(null), null)
  assert.equal(borderOf(square(0, 0))?.coordinates.length, 1)
})
