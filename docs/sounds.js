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
  // Still Water — 48 bars in D. Bass and two sustained voices under a
  // pentatonic melody. Each eight-bar phrase has its own cadence.
  const beat = 60 / 72;
  const chords = {
    D: [38, 57, 64], G: [43, 59, 62], Bm: [35, 54, 62],
    A: [45, 59, 64], Em: [40, 55, 62], FsharpMinor: [42, 57, 64]
  };
  const phrases = [
    ['D G Bm A D G Em A', [
      [69,74,76], [78,76,74], [71,69], [64,69,71],
      [74,69,66], [67,71,74], [76,71,67], [69]
    ]],
    ['Bm G D A Bm FsharpMinor G A', [
      [66,69,71,74], [71,69], [64,66,69], [76,74,71],
      [74,78,81], [78,76], [74,71,69,67], [64,69]
    ]],
    ['G A FsharpMinor Bm G D Em A', [
      [71,74,78], [81,76,74,71], [69,66], [71,74,76],
      [78,74,71,69], [66,64,62], [64,67,71], [69,76]
    ]],
    ['D FsharpMinor G A Em Bm G A', [
      [78,76,74,69], [66,69], [71,74,81], [76,71],
      [67,71,74,76], [78,74,69], [71,67], [64]
    ]],
    ['Bm A G D Em G Bm A', [
      [59,66,69], [64,69], [67,71,74], [69,66],
      [64,67,71], [74,78,76], [74,71,66], [69,71]
    ]],
    ['G D Em Bm G A D D', [
      [74,71,69,67], [66,69,74], [76,74,71], [78,81,78],
      [74,71], [69,64,69], [66,64,62], []
    ]]
  ].map(([harmony, melody]) => [harmony.split(' '), melody]);

  function voice(bus, midi, start, attack, length, level) {
    const osc = context.createOscillator(), envelope = context.createGain();
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + attack);
    envelope.gain.exponentialRampToValueAtTime(level * .01, start + length);
    envelope.gain.linearRampToValueAtTime(0, start + length + .04);
    osc.connect(envelope).connect(bus);
    osc.start(start);
    osc.stop(start + length + .05);
  }
  function playBar(bus, index, start) {
    const [harmony, melody] = phrases[Math.floor(index / 8)];
    const bar = index % 8;
    const [bass, low, high] = chords[harmony[bar]];
    voice(bus, bass, start, .48, 5.2, .019);
    voice(bus, low, start + .06, .85, 5.6, .011);
    voice(bus, high, start + .14, 1.1, 5.8, .008);
    const rhythm = [[0, 1.5, 2.5, 3], [.5, 2, 3, 3.5], [0, 1, 2.5, 3.5], [0, 2, 3, 3.5]][index % 4];
    melody[bar].forEach((note, i) => {
      const t = start + rhythm[i] * beat;
      const level = (i ? .021 : .026) * (note > 74 ? .75 : 1);
      voice(bus, note, t, .055, 2.9, level);
      voice(bus, note + 12, t, .024, .85, level * .15);
      if (!i) voice(bus, note, t + .75 * beat, .09, 2.2, level * .19);
    });
  }

  let musicTimer, musicBus, nextBar = 0, nextTime = 0;
  function scheduleMusic() {
    if (context?.state !== 'running') return;
    if (nextTime > context.currentTime + .45) return;
    if (!musicBus) {
      musicBus = context.createGain();
      musicBus.connect(context.destination);
    }
    // Use the audio clock for timing. Skip missed time after a suspended tab.
    nextTime = Math.max(nextTime, context.currentTime + .035);
    playBar(musicBus, nextBar, nextTime);
    nextBar = (nextBar + 1) % (phrases.length * 8);
    nextTime += 4 * beat;
  }
  function music(on) {
    if (on) {
      if (musicTimer == null) musicTimer = setInterval(scheduleMusic, 200);
      scheduleMusic();
      return;
    }
    clearInterval(musicTimer);
    musicTimer = undefined;
    nextTime = 0;
    if (musicBus) {
      const bus = musicBus;
      musicBus = null;
      bus.gain.setValueAtTime(1, context.currentTime);
      bus.gain.linearRampToValueAtTime(0, context.currentTime + .18);
      setTimeout(() => bus.disconnect(), 220);
    }
  }
  return { unlock, play, playWave, music };
})();
