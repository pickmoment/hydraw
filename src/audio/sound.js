const clamp = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))

let audio
let master
let paperNoise
let pencil
let volume = 0

function prepareAudio() {
  if (!audio) {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AudioContext) return false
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
  if (audio.state === 'suspended') audio.resume()?.catch(() => {})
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

  start() {
    sound.end()
    if (!volume || !prepareAudio()) return
    const noise = audio.createBufferSource()
    noise.buffer = paperNoise
    noise.loop = true
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.7
    filter.frequency.value = 1800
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
    noise.start()
    pencil = { noise, filter, gain }
    sound.move(0.2)
  },

  move(speed) {
    if (!pencil) return
    const velocity = clamp(Number.isFinite(speed) ? speed / 3 : 0)
    const time = audio.currentTime
    const amplitude = pencil.gain.gain
    amplitude.cancelScheduledValues(time)
    amplitude.setTargetAtTime(0.026 + Math.sqrt(velocity) * 0.105, time, 0.014)
    amplitude.setTargetAtTime(0, time + 0.06, 0.028)
    pencil.filter.frequency.setTargetAtTime(1300 + velocity * 2600, time, 0.024)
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
    const time = audio.currentTime
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(410, time)
    tone.frequency.exponentialRampToValueAtTime(118, time + 0.085)
    gain.gain.setValueAtTime(0.001, time)
    gain.gain.exponentialRampToValueAtTime(0.21, time + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12)
    tone.connect(gain)
    gain.connect(master)
    tone.onended = () => {
      tone.disconnect()
      gain.disconnect()
    }
    tone.start(time)
    tone.stop(time + 0.13)
  },
}
