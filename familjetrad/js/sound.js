/* Tiny synthesized sounds. Off by default, nothing is downloaded. */
(function () {
  'use strict';
  var FT = (window.FT = window.FT || {});
  var ctx = null, enabled = false;
  function ac() {
    if (!ctx) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ctx = new C(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(f, start, dur, type, vol) {
    var c = ac(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + start;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  var SOUNDS = {
    tap: function () { tone(520, 0, 0.07, 'triangle', 0.07); },
    pop: function () { tone(480, 0, 0.09, 'sine', 0.12); tone(760, 0.06, 0.12, 'sine', 0.1); },
    link: function () { tone(587, 0, 0.1, 'triangle', 0.1); tone(880, 0.09, 0.16, 'triangle', 0.1); },
    del: function () { tone(330, 0, 0.12, 'sawtooth', 0.05); tone(220, 0.1, 0.18, 'sawtooth', 0.05); },
    badge: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.09, 0.28, 'triangle', 0.11); }); tone(1319, 0.38, 0.5, 'sine', 0.08); },
    save: function () { tone(660, 0, 0.08, 'sine', 0.09); tone(990, 0.07, 0.14, 'sine', 0.09); }
  };
  FT.sound = {
    set: function (on, quiet) { enabled = !!on; if (enabled && !quiet) { ac(); SOUNDS.pop(); } },
    play: function (n) { if (enabled && SOUNDS[n]) SOUNDS[n](); }
  };
})();
