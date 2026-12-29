// Decode locally to a bounded canvas. Never publish screenshots or retain object URLs.
export const comparison = `<div class="ns-compare">
  <label>Before <input type="file" accept="image/jpeg,image/png,image/webp"></label>
  <label>After <input type="file" accept="image/jpeg,image/png,image/webp"></label>
  <canvas hidden aria-label="Before on the left and after on the right"></canvas>
  <input type="range" min="0" max="100" value="50" aria-label="Comparison split" disabled>
  <span role="status">Choose two screenshots of the same view. Images stay in memory until you leave or refresh this panel.</span>
</div>`
export function attachComparison(host: HTMLElement) {
  const box = host.querySelector<HTMLElement>('.ns-compare')
  if (!box) return
  const canvas = box.querySelector('canvas')!
  const slider = box.querySelector<HTMLInputElement>('[type=range]')!
  const status = box.querySelector('span')!
  const pair: (ImageBitmap | undefined)[] = []
  const draw = () => {
    const [a, b] = pair
    if (!a || !b) return
    const ctx = canvas.getContext('2d')!
    canvas.width = Math.min(1920, a.width)
    canvas.height = Math.round((canvas.width * a.height) / a.width)
    const split = (canvas.width * Number(slider.value)) / 100
    ctx.drawImage(a, 0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(split, 0, canvas.width, canvas.height)
    ctx.clip()
    ctx.drawImage(b, 0, 0, canvas.width, canvas.height)
    ctx.restore()
    ctx.fillStyle = 'white'
    ctx.fillRect(split, 0, 2, canvas.height)
    canvas.hidden = slider.disabled = false
    status.textContent = 'Before ' + slider.value + '% · After ' + (100 - Number(slider.value)) + '%'
  }
  slider.oninput = draw
  box.querySelectorAll<HTMLInputElement>('[type=file]').forEach((el, i) => {
    el.onchange = async () => {
      const file = el.files?.[0]
      if (!file) return
      el.disabled = true
      pair[i]?.close()
      pair[i] = undefined
      canvas.hidden = slider.disabled = true
      try {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 24 * 1024 * 1024)
          throw Error()
        const bitmap = await createImageBitmap(file)
        if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.height > bitmap.width * 3) {
          bitmap.close()
          throw Error()
        }
        pair[i] = bitmap
        const other = pair[1 - i]
        status.textContent = 'Choose the second screenshot.'
        if (other && Math.abs(bitmap.width / bitmap.height - other.width / other.height) > 0.01) {
          status.textContent = 'Choose screenshots with matching aspect ratios.'
          return
        }
        draw()
      } catch {
        status.textContent = 'Use a valid PNG, JPEG or WebP up to 24 MiB and 8192 pixels per side.'
      } finally {
        el.disabled = false
      }
    }
  })
}
