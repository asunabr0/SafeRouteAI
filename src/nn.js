// Policy network of SafeRouteENU7.onnx rebuilt in plain JS: normalise -> 2x256 swish -> LSTM(64) -> mu (2 actions).
function PPOPolicy(buf, off) {
  const f = new Float32Array(buf), g = k => f.subarray(off[k][0], off[k][0] + off[k][1].reduce((a, b) => a * b, 1));
  const P = {mean: g('mean'), std: g('std'), w0: g('w0'), b0: g('b0'), w1: g('w1'), b1: g('b1'), lw: g('lw'), lr: g('lr'), lb: g('lb'), muw: g('muw'), mub: g('mub'), ls: g('ls')};
  const x = new Float32Array(41), h1 = new Float32Array(256), h2 = new Float32Array(256), gate = new Float32Array(256);
  const sig = v => 1 / (1 + Math.exp(-v));
  this.sigma = [Math.exp(P.ls[0]), Math.exp(P.ls[1])];
  this.reset = () => ({h: new Float32Array(64), c: new Float32Array(64)});
  // returns mu (unclipped); state is updated in place
  this.forward = (obs, st) => {
    for (let i = 0; i < 41; i++) x[i] = Math.max(-5, Math.min(5, (obs[i] - P.mean[i]) / P.std[i]));
    for (let o = 0; o < 256; o++) { let s = P.b0[o]; const r = o * 41; for (let i = 0; i < 41; i++) s += P.w0[r + i] * x[i]; h1[o] = s * sig(s); }
    for (let o = 0; o < 256; o++) { let s = P.b1[o]; const r = o * 256; for (let i = 0; i < 256; i++) s += P.w1[r + i] * h1[i]; h2[o] = s * sig(s); }
    for (let o = 0; o < 256; o++) { let s = P.lb[o] + P.lb[256 + o]; const r = o * 256, q = o * 64; for (let i = 0; i < 256; i++) s += P.lw[r + i] * h2[i]; for (let i = 0; i < 64; i++) s += P.lr[q + i] * st.h[i]; gate[o] = s; }
    for (let k = 0; k < 64; k++) { const i = sig(gate[k]), o = sig(gate[64 + k]), fg = sig(gate[128 + k]), c = Math.tanh(gate[192 + k]);
      const cn = fg * st.c[k] + i * c; st.c[k] = cn; st.h[k] = o * Math.tanh(cn); }
    const mu = [P.mub[0], P.mub[1]]; for (let a = 0; a < 2; a++) for (let k = 0; k < 64; k++) mu[a] += P.muw[a * 64 + k] * st.h[k];
    return mu;
  };
}
if (typeof module !== 'undefined') module.exports = {PPOPolicy};
