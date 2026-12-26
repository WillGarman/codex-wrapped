// The same orthographic projection is used on the page and on exported recap images.
type Pen = CanvasRenderingContext2D
export const keyWidth = 900
export const keyHeight = 348
export function drawKeys(c: Pen, year: number, time: number, hovered = -1, guides = true) {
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
  const originY = 260
  if (guides) {
    c.save()
    const fade = c.createRadialGradient(0, 0, 52, 0, 0, 415)
    fade.addColorStop(0, '#9aadc6ab')
    fade.addColorStop(0.72, '#b3c0d686')
    fade.addColorStop(1, '#a3b3cc00')
    c.strokeStyle = fade
    c.lineWidth = 1.05
    plane(450, originY - 43, () => {
      for (let i = -4; i <= 4; i++) {
        c.beginPath()
        c.moveTo(-470, i * 104 - 52)
        c.lineTo(470, i * 104 - 52)
        c.stroke()
        c.beginPath()
        c.moveTo(i * 118 - 59, -280)
        c.lineTo(i * 118 - 59, 280)
        c.stroke()
      }
    })
    c.restore()
    for (let x of [-295, 295])
      for (let y of [-52, 52]) {
        const X = 450 + x + y * 0.39,
          Y = originY - 43 + y * 0.705 - 0.18 * x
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
    // The round corners continue down the vertical edges.
    const size = s / 2
    const corner = (a: number, b: number) => [x + a + 0.39 * b, y - a * 0.18 + b * 0.705]
    const edge = [
      corner(-size + r, -size),
      corner(-size, -size),
      corner(-size, -size + r),
      corner(-size, size - r),
      corner(-size, size),
      corner(-size + r, size),
      corner(size - r, size),
      corner(size, size),
      corner(size, size - r),
    ]
    c.beginPath()
    const move = (i: number, dy = 0) => c.lineTo(edge[i][0], edge[i][1] + dy)
    const turn = (i: number, j: number, dy = 0) =>
      c.quadraticCurveTo(edge[i][0], edge[i][1] + dy, edge[j][0], edge[j][1] + dy)
    move(0)
    turn(1, 2)
    move(3)
    turn(4, 5)
    move(6)
    turn(7, 8)
    move(8, h)
    turn(7, 6, h)
    move(5, h)
    turn(4, 3, h)
    move(2, h)
    turn(1, 0, h)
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
    if (i === hovered) return 0.92
    if (time < 0) return 0
    const t = (phase - 0.65 - 0.245 * i) / 0.42
    return t < 0 || t > 1 ? 0 : Math.sin(Math.PI * t) ** 2
  }
  // Shadows stay on the switch plate when a key moves.
  for (let i = 0; i < 5; i++) {
    const x = 450 + (i - 2) * 118,
      y = originY - i * 21.24
    plane(x, y + 4, () => {
      c.shadowColor = 'rgba(24,47,83,.23)'
      c.shadowOffsetY = 6
      c.shadowBlur = 13
      square(102, 14)
      draw('#b1bfce')
    })
    plinth(x, y - 10, 106, 8, 13, '#f1f5fa', '#d4dce9', '#a5b1c2')
    if (i === 4) {
      plinth(x, y - 22, 72, 13, 9, '#dfecff', '#77a3e3', '#5182c6')
      plinth(x, y - 36, 42, 15, 6, '#91bdff', '#497ddb', '#2863b7')
      plane(x, y - 36, () => {
        c.fillStyle = '#2466d1'
        c.fillRect(-14, -5, 28, 10)
        c.fillRect(-5, -14, 10, 28)
      })
    }
  }
  for (let i = 4; i >= 0; i--) {
    const blue = i === 4,
      x = 450 + (i - 2) * 118,
      y = originY - i * 21.24
    const rise = blue ? 28 + (time >= 0 ? 9 * Math.sin(time * 2.05) : 0) : 0
    const top = y - 53 - rise + pressed(i) * (blue ? rise + 9 : 11)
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
    plinth(x, top, 108, 34, 16, face, wall, blue ? '#1559ca' : '#8f9eb2', true)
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
        c.fillStyle = '#1e293b'
        c.font = '510 58px Inter, sans-serif'
        c.textAlign = 'center'
        c.textBaseline = 'alphabetic'
        c.fillText(String(year)[i], 0, 21)
      }
    })
  }
}
