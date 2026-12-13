'use strict';

// Short, synthesized interaction sounds. Start the audio session during a gesture
// so a later server confirmation can play its cue on mobile Safari.
const boardAudio = (() => {
  let context;
  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    if (context.state !== 'running') return context.resume().catch(() => {});
  }
  function tone(frequency, endFrequency, duration, volume, start) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
  function brush(duration, frequency, volume, start) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * t) ** 2 *
        (0.65 + 0.35 * Math.cos(t * 19)) * volume;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.78, start + duration);
    filter.Q.value = 1.2;
    source.connect(filter).connect(context.destination);
    source.start(start);
  }
  function correctTone(start, level) {
    tone(398, 360, 0.035, 0.23 * level, start);
    tone(1480, 1430, 0.028, 0.17 * level, start);
  }
  function playWave(delays) {
    if (localStorage.getItem('duel-sound') === 'off' || context?.state !== 'running') return;
    const start = context.currentTime;
    // The placement sounds the first tile. Closely spaced diagonals share a beat.
    let lastBeat = 0;
    for (const delay of [...delays].sort((a, b) => a - b)) {
      if (delay - lastBeat < 40) continue;
      correctTone(start + delay / 1000, 0.55);
      lastBeat = delay;
    }
  }
  function play(cue) {
    if (localStorage.getItem('duel-sound') === 'off' || context?.state !== 'running') return;
    const t = context.currentTime;
    switch (cue) {
      case 'correct':
        correctTone(t, 1);
        break;
      case 'opponentMiss':
        tone(465, 465, 0.075, 0.16, t);
        tone(698, 698, 0.12, 0.17, t + 0.085);
        break;
      case 'incorrect':
        tone(212, 203, 0.095, 0.26, t);
        tone(635, 611, 0.084, 0.16, t);
        break;
      case 'erase':
        brush(0.19, 9300, 0.27, t);
        break;
      case 'tool':
        tone(505, 435, 0.034, 0.13, t);
        tone(3250, 2940, 0.026, 0.09, t);
        brush(0.025, 3650, 0.23, t);
        break;
    }
  }
  function music(hz){if(context?.state==="running")tone(hz,hz,2.1,.035,context.currentTime);}
  return { unlock, play, playWave, music };
})();
