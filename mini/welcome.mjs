import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

// Each oscillator completes a whole number of periods before the first frame repeats.
const width = 800, pageHeight = 350, frames = 120, delay = 40
const pulse = angle => (1 + Math.cos(angle)) / 2

function frame(svg, angle) {
  let star = 0, flare = 0
  const y = 225 + 24 * Math.sin(angle)
  return svg
    .replace('id="orbit" transform="translate(960 225)', `id="orbit" transform="translate(960 ${y})`)
    .replace(/<pattern id="stars"[\s\S]*?<\/pattern>/, pattern =>
      pattern.replace(/<circle /g, () => {
        const i = star++
        const light = pulse(angle * (2 + i % 3) + i * 2.4)
        return `<circle opacity="${0.18 + 0.82 * light}" `
      }))
    .replace(/<use href="#flare" x="(\d+)" y="(\d+)"\/>/g, (_, x, y) => {
      const i = flare++
      const light = pulse(angle * (2 + i % 2) + i * 1.65)
      const size = 0.58 + 0.65 * light
      return `<g transform="translate(${x} ${y}) scale(${size})" opacity="${0.32 + 0.68 * light}">
        <circle r="13" fill="#ddd5ff" opacity="${light * 0.11}"/>
        <use href="#flare"/>
      </g>`
    })
}

export async function buildWelcome(output) {
  const svg = await readFile(new URL('./welcome.svg', import.meta.url), 'utf8')
  const stride = width * pageHeight * 3
  const pixels = Buffer.allocUnsafe(stride * frames)
  for (let i = 0; i < frames; i++) {
    const source = frame(svg, i * 2 * Math.PI / frames)
    const rgb = await sharp(Buffer.from(source)).resize(width, pageHeight).removeAlpha().raw().toBuffer()
    if (rgb.length !== stride) throw new Error('Unexpected welcome frame dimensions')
    rgb.copy(pixels, i * stride)
  }
  // Reuse a palette to keep the static gradients and lettering steady.
  await sharp(pixels, { raw: { width, height: pageHeight * frames, pageHeight, channels: 3 } })
    .gif({ loop: 0, delay: Array(frames).fill(delay), dither: 0.72, interPaletteMaxError: 256, effort: 5 })
    .toFile(output)
  const info = await sharp(output, { animated: true }).metadata()
  if (info.pages !== frames || info.loop !== 0 || info.delay?.length !== frames ||
      info.delay.some(ms => ms !== delay)) throw new Error('Invalid welcome GIF timing')
}
