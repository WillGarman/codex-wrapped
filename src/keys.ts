// The same orthographic projection is used on the page and on exported recap images.
type Pen = CanvasRenderingContext2D
export const keyWidth = 900
export const keyHeight = 348
// Shared by the canvas and the landing page's interactive key surfaces.
export const keyPosition = (i: number) => ({ x: keyWidth / 2 + (i - 2) * 118, y: 254 - i * 21.24 })

export function drawKeys(
  c: Pen,
  year: number,
  time: number,
  pressures: number[] = [],
  guides = true,
) {
  const draw = (color: string | CanvasGradient, edge?: string, weight = 1) => {
    c.fillStyle = color
    c.fill()
    if (edge) {
      c.strokeStyle = edge
      c.lineWidth = weight
      c.stroke()
    }
  }
  const plane = (x: number, y: number, fn: () => void) => {
    c.save()
    c.transform(1, -0.18, 0.39, 0.705, x, y)
    fn()
    c.restore()
  }
  const horizontal = (x: number, y: number, w: number, h: number, colors: string[]) => {
    const g = c.createLinearGradient(x, y, x + w, y + h)
    colors.forEach((value, index) => g.addColorStop(index / (colors.length - 1), value))
    return g
  }
  function square(size: number, r: number, inset = 0) {
    c.beginPath()
    c.roundRect(-size / 2 + inset, -size / 2 + inset, size - 2 * inset, size - 2 * inset, r)
  }
  const originY = 254
  if (guides) {
    c.save()
    const fade = c.createRadialGradient(0, 0, 52, 0, 0, 415)
    fade.addColorStop(0, '#9aadc6ab')
    fade.addColorStop(0.72, '#b3c0d686')
    fade.addColorStop(1, '#a3b3cc00')
    c.strokeStyle = fade
    c.lineWidth = 1.05
    plane(450, originY - 42.48, () => {
      for (let i = -4; i <= 4; i++) {
        c.beginPath()
        c.moveTo(-470, i * 118 - 59)
        c.lineTo(470, i * 118 - 59)
        c.stroke()
        c.beginPath()
        c.moveTo(i * 118 - 59, -280)
        c.lineTo(i * 118 - 59, 280)
        c.stroke()
      }
    })
    c.restore()
    for (let x of [-295, 295])
      for (let y of [-59, 59]) {
        const X = 450 + x + y * 0.39,
          Y = originY - 42.48 + y * 0.705 - 0.18 * x
        c.beginPath()
        c.moveTo(X - 5, Y)
        c.lineTo(X + 5, Y)
        c.moveTo(X, Y - 5)
        c.lineTo(X, Y + 5)
        c.strokeStyle = '#a7b6c9'
        c.lineWidth = 1.15
        c.stroke()
      }
  }
  function plinth(
    x: number,
    y: number,
    s: number,
    h: number,
    r: number,
    top: string | string[],
    wall: string | CanvasGradient,
    line: string,
    inset = false,
  ) {
    // Follow the projected arc between the two outer tangents. Closing the
    // wall at the unprojected corners leaves little bumps as the cap lifts.
    const a = s / 2 - r
    const angle = Math.atan(0.39)
    const tx = a + r * Math.cos(angle)
    const ty = a + r * Math.sin(angle)
    c.beginPath()
    plane(x, y, () => c.moveTo(-tx, -ty))
    plane(x, y + h, () => {
      c.arc(-a, -a, r, Math.PI + angle, Math.PI, true)
      c.arc(-a, a, r, Math.PI, Math.PI / 2, true)
      c.arc(a, a, r, Math.PI / 2, angle, true)
    })
    plane(x, y, () => c.lineTo(tx, ty))
    c.closePath()
    draw(wall, line, 1.25)
    plane(x, y, () => {
      square(s, r)
      draw(typeof top === 'string' ? top : horizontal(-15, -54, 6, 108, top), line, 1.3)
      if (inset) {
        square(s, r - 2, 4)
        draw('#ffffff0c', '#ffffff8a', 1.5)
      }
    })
  }
  const phase = time === -1 ? 0 : time % 6
  const pressed = (i: number) => {
    if (time < 0) return 0
    const t = (phase - 0.65 - 0.245 * i) / 0.42
    const auto = t < 0 || t > 1 ? 0 : Math.sin(Math.PI * t) ** 2
    return auto + (1 - auto) * (pressures[i] ?? 0)
  }
  // Shadows stay on the switch plate when a key moves.
  for (let i = 4; i >= 0; i--) {
    const { x, y } = keyPosition(i)
    plane(x, y + 4, () => {
      c.shadowColor = 'rgba(24,47,83,.23)'
      c.shadowOffsetY = 6
      c.shadowBlur = 13
      square(102, 14)
      draw('#b1bfce')
    })
  }
  for (let i = 4; i >= 0; i--) {
    const blue = i === 4
    const { x, y } = keyPosition(i)
    const rise = blue ? 20 + (time >= 0 ? 5 * Math.sin(time * 2.05) : 0) : 0
    const depth = 25,
      travel = (blue ? rise + 3 : 7) * pressed(i)
    // As the keyboard appears, the switches rise into place in reading order.
    const enter = time < 0 ? 1 : Math.max(0, Math.min(1, (time - i * 0.068) / 0.41))
    const top = y - 42 - rise + travel + (1 - enter) ** 3 * (8 + rise)
    const z = y - top - depth
    // The stem telescopes from the plate to the underside of the moving cap.
    plinth(x, y - 9, 104, 8, 13, '#edf2f8', '#ccd8e7', '#a7b5c8')
    plane(x, y - 9, () => {
      c.shadowColor = 'rgba(20,44,92,.32)'
      c.shadowBlur = 8
      c.shadowOffsetY = 2
      square(91, 10)
      draw(blue ? '#aacafa' : '#c2cedf')
    })
    if (blue) {
      plinth(x, y - 14, 82, 5, 10, '#c0ddff', '#82aeea', '#6998d5')
      if (z > 14)
        plinth(
          x,
          y - z - 1,
          60,
          z - 13,
          8,
          '#96c3ff',
          horizontal(x - 36, 0, 63, 0, ['#507dcc', '#8dbdfd', '#487ed4']),
          '#4072bb',
        )
    } else if (z > 9) {
      plinth(x, y - z - 1, 92, z - 8, 10, '#c4d1e0', '#c1cedf', '#a1afc1')
    }
    const wall = horizontal(
      x - 65,
      0,
      137,
      0,
      blue
        ? ['#136fe2', '#287fff', '#185fef', '#0e47c8', '#0b55d7', '#0e47b8', '#1445ad']
        : ['#e2e8f1', '#f4f7fc', '#d7dfe9', '#d0d8e3', '#c5cfdd', '#c7d2e1', '#c1cbda'],
    )
    const face = blue ? ['#1683ff', '#237cfe', '#0862e9'] : ['#f3f6fb', '#ffffff', '#edf1f8']
    plinth(x, top, 104, depth, 15, face, wall, blue ? '#1559ca' : '#8f9eb2', true)
    plane(x, top, () => {
      c.lineJoin = 'round'
      c.lineCap = 'round'
      if (blue) {
        c.beginPath()
        c.moveTo(-23, -20)
        c.lineTo(-4, 0)
        c.lineTo(-23, 20)
        c.moveTo(4, 20)
        c.lineTo(27, 20)
        c.strokeStyle = '#fff'
        c.lineWidth = 7.6
        c.stroke()
      } else {
        c.fillStyle = (pressures[i] ?? 0) > 0.25 ? '#106ada' : '#1e293b'
        c.font = '510 58px Inter, sans-serif'
        c.textAlign = 'center'
        c.textBaseline = 'alphabetic'
        c.fillText(String(year)[i], 0, 21)
      }
    })
  }
}
