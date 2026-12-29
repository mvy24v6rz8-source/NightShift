// Settings-only profiles. Never swap graphics DLLs, driver profiles, shader packs or pipelines.
import { presets } from './lab.js'
export const names = {
  upscaler: 'Upscaler',
  frameCap: 'Displayed FPS cap',
  ray_reconstruction: 'Ray reconstruction',
  reflex: 'NVIDIA Reflex',
  upscaler_mode: 'Upscaling quality',
  texture_streaming_quality: 'Texture streaming',
  dsTriggers: 'Adaptive triggers',
  dsTriggerStrength: 'Trigger resistance',
  dsHaptics: 'Haptics',
  dsSpeaker: 'Controller speaker',
  dsPs5Feel: 'PS5 feel',
  dsLightbar: 'Light bar',
  dsHapticsGainDb: 'Haptic gain (dB)',
  dsSpeakerGainDb: 'Speaker gain (dB)',
  frame_generation: 'Frame generation',
  hdr_peak_brightness: 'HDR peak (nits)',
}
export function profile(id) {
  if (['test-dlss', 'test-fsr', 'test-xess'].includes(id)) {
    return {
      group: 'scale-test',
      store: 'settings',
      patch: {
        upscaler: id.slice(5),
        upscaler_mode: 'quality',
        frame_generation: 'off',
        ray_reconstruction: 'off',
      },
    }
  }
  if (['reflex-on', 'reflex-boost', 'reflex-off'].includes(id))
    return { group: 'latency', store: 'settings', patch: { reflex: id.slice(7) } }
  if (/^pace-(60|90|120|144|165|180|240|auto)$/.test(id))
    return { group: 'pacing', store: 'launch', patch: { frameCap: id.slice(5) } }
  if (['gentle', 'standard', 'firm'].includes(id)) {
    const i = ['gentle', 'standard', 'firm'].indexOf(id)
    return {
      group: 'pad-feel',
      store: 'launch',
      patch: {
        dsTriggers: true,
        dsTriggerStrength: ['weak', 'medium', 'strong'][i],
        dsHaptics: true,
        dsHapticsGainDb: [-12, -6, 0][i],
        dsLightbar: 'dynamic',
      },
    }
  }
  if (Object.hasOwn(presets, id)) {
    const [, upscaler_mode, texture_streaming_quality] = presets[id]
    return { group: 'experience', store: 'settings', patch: { upscaler_mode, texture_streaming_quality } }
  }
  if (['police', 'all', 'off'].includes(id))
    return {
      group: 'controller',
      store: 'launch',
      patch: {
        dsTriggers: true,
        dsTriggerStrength: 'strong',
        dsLightbar: 'dynamic',
        dsHaptics: true,
        dsPs5Feel: 'on',
        dsHapticsGainDb: 0,
        dsSpeakerGainDb: 0,
        dsSpeaker: id,
      },
    }
  if (/^[234]x$/.test(id)) return { group: 'frames', store: 'settings', patch: { frame_generation: id } }
  if (/^(?:[4-9]00|1\d00|2000|2500|3000|4000)$/.test(id))
    return { group: 'brightness', store: 'settings', patch: { hdr_peak_brightness: id } }
  throw Error('Unknown profile')
}
export function levels(peak) {
  if (!Number.isFinite(peak) || peak <= 0) return []
  const allowed = [
    400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2500,
    3000, 4000,
  ]
  return allowed.sort((a, b) => Math.abs(a - peak) - Math.abs(b - peak)).slice(0, 2)
}
export function issues(s, l, hdr, gpu) {
  const notes = []
  if (['on', 'renodx'].includes(s.hdr) && hdr?.active === false)
    notes.push('The game requests HDR but Windows is using SDR on the main display.')
  if (
    hdr?.peak &&
    s.hdr === 'on' &&
    Math.abs(Number(s.hdr_peak_brightness) - hdr.peak) > Math.max(100, hdr.peak * 0.25)
  )
    notes.push(
      'The HDR setting differs substantially from the display peak. Compare highlights before saving a new value.',
    )
  if (
    s.ray_reconstruction &&
    s.ray_reconstruction !== 'off' &&
    (l.rt === 'off' || (s.upscaler && s.upscaler !== 'dlss'))
  )
    notes.push('Check Ray Reconstruction against the selected ray tracing and upscaler modes.')
  if (s.frame_generator === 'dlss' && /[34]x/.test(s.frame_generation) && gpu && !/RTX\s*50/i.test(gpu))
    notes.push('Confirm multi-frame generation support on this GPU.')
  if (s.frame_generator === 'dlss' && s.frame_generation !== 'off' && s.reflex === 'off')
    notes.push('DLSS frame generation needs Reflex. Check the active runtime mode.')
  if (l.dsSpeaker && l.dsSpeaker !== 'off' && !l.dsHaptics)
    notes.push('Controller audio needs the DualSense haptics mixer.')
  if (l.dsTriggers && l.dsTriggerStrength === 'off')
    notes.push('Trigger effects are enabled but resistance is off.')
  return notes
}
export function split(c) {
  if (c.rendered > 0 && c.generated > 0) return [c.rendered, c.generated, 'Measured frame types']
  if (c.engineFps > 0 && c.fps > c.engineFps && c.seconds >= 50 && c.fg > 1)
    return [c.engineFps, c.fps - c.engineFps, 'Estimated split from game samples and displayed rate']
  return [c.engineFps ?? null, null, 'Driver did not provide a reliable frame split']
}
