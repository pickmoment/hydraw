const clamp = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))

let audio
let master
let paperNoise
let pencil
let volume = 0

// The same paper noise can sound like a soft wet brush, dry chalk, or a hard
// stamp. Bandwidth, resonant frequency and release time distinguish the tools.
const profiles = {
  pencil: { base: 1300, rise: 2600, q: 0.7, level: 1, release: 0.028 },
  watercolor: { base: 480, rise: 1250, q: 0.52, level: 0.85, release: 0.056 },
  oil: { base: 270, rise: 790, q: 1.6, level: 1.65, release: 0.052 },
  ink: { base: 1050, rise: 920, q: 1.2, level: 0.75, release: 0.024 },
  pastel: { base: 1800, rise: 3400, q: 0.9, level: 1.15, release: 0.03 },
  acrylic: { base: 760, rise: 1680, q: 0.85, level: 1, release: 0.038 },
  gouache: { base: 630, rise: 890, q: 0.65, level: 1.1, release: 0.046 },
  print: { base: 230, rise: 180, q: 1.3, level: 2.1, release: 0.018 },
  spray: { base: 4700, rise: 600, q: 0.55, level: 0.6, release: 0.08 },
  mosaic: { base: 2850, rise: 880, q: 3.1, level: 0.97, release: 0.013 },
}

function chime(time, from, to, level, duration) {
  const tone = audio.createOscillator()
  const gain = audio.createGain()
  tone.type = 'sine'
  tone.frequency.setValueAtTime(from, time)
  tone.frequency.exponentialRampToValueAtTime(to, time + duration * 0.7)
  gain.gain.setValueAtTime(0.001, time)
  gain.gain.exponentialRampToValueAtTime(level, time + 0.009)
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration)
  tone.connect(gain)
  gain.connect(master)
  tone.onended = () => {
    tone.disconnect()
    gain.disconnect()
  }
  tone.start(time)
  tone.stop(time + duration + 0.01)
}

function prepareAudio() {
  if (!audio) {
    try {
      audio = new AudioContext()
      master = audio.createGain()
      master.gain.value = volume
      master.connect(audio.destination)
      paperNoise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.67), audio.sampleRate)
      const samples = paperNoise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    } catch {
      audio = null
      return false
    }
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {})
  return audio.state !== 'closed'
}

export const sound = {
  get volume() {
    return volume
  },

  set volume(value) {
    volume = clamp(value)
    try {
      localStorage.setItem('hydraw-volume', String(volume))
    } catch {
      /* Session only. */
    }
    if (audio && master) master.gain.setTargetAtTime(volume, audio.currentTime, 0.025)
  },

  start(medium) {
    sound.end()
    if (!volume || !prepareAudio()) return
    const profile = profiles[medium] ?? profiles.pencil
    const noise = audio.createBufferSource()
    noise.buffer = paperNoise
    noise.loop = true
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = profile.q
    filter.frequency.value = profile.base
    const gain = audio.createGain()
    gain.gain.value = 0
    noise.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    noise.onended = () => {
      noise.disconnect()
      filter.disconnect()
      gain.disconnect()
    }
    noise.start(0, Math.random() * paperNoise.duration)
    pencil = { noise, filter, gain, profile }
    if (medium === 'print') chime(audio.currentTime, 172, 72, 0.1, 0.1)
    if (medium === 'mosaic') chime(audio.currentTime, 1560, 1160, 0.03, 0.04)
    sound.move(0.2)
  },

  move(speed) {
    if (!pencil) return
    const velocity = clamp(Number.isFinite(speed) ? speed / 3 : 0)
    const time = audio.currentTime
    const amplitude = pencil.gain.gain
    const { base, rise, level, release } = pencil.profile
    amplitude.cancelScheduledValues(time)
    amplitude.setTargetAtTime((0.026 + Math.sqrt(velocity) * 0.105) * level, time, 0.014)
    amplitude.setTargetAtTime(0, time + 0.06, release)
    pencil.filter.frequency.setTargetAtTime(base + velocity * rise, time, 0.024)
  },

  end() {
    if (!pencil) return
    const time = audio.currentTime
    pencil.gain.gain.cancelScheduledValues(time)
    pencil.gain.gain.setTargetAtTime(0, time, 0.018)
    pencil.noise.stop(time + 0.1)
    pencil = null
  },

  pop() {
    if (!volume || !prepareAudio()) return
    chime(audio.currentTime, 410, 118, 0.21, 0.12)
  },

  rinse() {
    if (!volume || !prepareAudio()) return
    const time = audio.currentTime
    chime(time, 390, 760, 0.075, 0.09)
    chime(time + 0.054, 490, 970, 0.064, 0.08)
    chime(time + 0.16, 720, 1380, 0.042, 0.12)
  },
}
