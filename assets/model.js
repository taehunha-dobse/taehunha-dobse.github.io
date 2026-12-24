/* dobse.com — concrete models behind the example calculation and the creep chart */
window.DModel = (() => {
  'use strict';
  // fib Model Code 2010, normal-weight concrete, cement class 42.5N / 32.5R. Ages in days, h0 in mm, RH in %.
  const mc2010 = {
    Eci: fcm => 21500 * Math.cbrt(fcm / 10),
    E: (fcm, age) => mc2010.Eci(fcm) * Math.sqrt(Math.exp(.25 * (1 - Math.sqrt(28 / age)))),
    phi(fcm, age, age0, h0, RH) {
      const dt = age - age0;
      if (dt <= 0) return 0;
      const basic = 1.8 / Math.pow(fcm, .7) * Math.log(Math.pow(30 / age0 + .035, 2) * dt + 1);
      const a = Math.sqrt(35 / fcm);
      const bh = Math.min(1.5 * h0 + 250 * a, 1500 * a);
      const gamma = 1 / (2.3 + 3.5 / Math.sqrt(age0));
      const drying = 412 / Math.pow(fcm, 1.4) * (1 - RH / 100) / Math.cbrt(.1 * h0 / 100) /
        (.1 + Math.pow(age0, .2)) * Math.pow(dt / (bh + dt), gamma);
      return basic + drying;
    },
    shrink(fcm, age, ts, h0, RH) {                     // shortening strain, taken positive
      const basic = 700e-6 * Math.pow(.1 * fcm / (6 + .1 * fcm), 2.5) * (1 - Math.exp(-.2 * Math.sqrt(age)));
      const bs1 = Math.min(1, Math.pow(35 / fcm, .1));
      const d = Math.max(0, age - ts);
      const drying = 660e-6 * Math.exp(-.012 * fcm) * 1.55 * (1 - Math.pow(RH / (99 * bs1), 3)) *
        Math.sqrt(d / (.035 * h0 * h0 + d));
      return basic + drying;
    }
  };
  // ACI 209R-92, moist cured, standard slump, fines and air. dt and t0 in days, V/S in mm.
  const aci209 = (dt, t0, RH, vs) => {
    const gamma = 1.25 * Math.pow(t0, -.118) * (1.27 - .0067 * RH) * (2 / 3) * (1 + 1.13 * Math.exp(-.0213 * vs));
    const p = Math.pow(dt, .6);
    return 2.35 * gamma * p / (10 + p);
  };
  // GL2000 (Gardner & Lockman), drying from tc. V/S in mm.
  const gl2000 = (dt, t0, tc, RH, vs) => {
    const h = RH / 100, v2 = .12 * vs * vs;
    const pre = t0 > tc ? Math.sqrt(1 - Math.sqrt((t0 - tc) / (t0 - tc + v2))) : 1;
    const p3 = Math.pow(dt, .3);
    return pre * (2 * p3 / (p3 + 14) + Math.sqrt(7 / t0) * Math.sqrt(dt / (dt + 7)) +
      2.5 * (1 - 1.086 * h * h) * Math.sqrt(dt / (dt + v2)));
  };

  /* Example: how much the columns below each floor shorten after that floor is cast, for a hypothetical RC tower.
     4 m storeys, one floor every 6 days, superimposed dead load 90 days behind the frame, completion 370 days after
     the frame tops out. Columns change size and strength at each third of the height and are sized for 15 MPa in the
     bottom storey under the full load, whatever the number of floors. Reinforcement is simplified. */
  const HS = 4000, CYC = 6, LAG = 90, RH = 70, ES = 200000, PF = .36, FIT = 370;
  const ZONE = [[68, 600, 1, .02], [58, 500, 1 / 1.44, .015], [48, 400, .64 / 1.44, .01]].map(([fcm, h0, a, rho]) => {   // fcm, h0, share of the base area, steel ratio
    const Ec = mc2010.Eci(fcm), n = ES / Ec;
    return { fcm, h0, a, Ec, kE: HS / (1 + n * rho), kT: HS / (1 + n * rho * 2.6) };
  });
  const zoneOf = (j, N) => (3 * j <= N ? 0 : 3 * j <= 2 * N ? 1 : 2);
  // effect of unit stress applied at age a0 on a column of age `age`: [elastic, creep]
  const unit = (z, age, a0) => [z.kE / mc2010.E(z.fcm, a0), z.kT * mc2010.phi(z.fcm, age, a0, z.h0, RH) / z.Ec];
  // what a storey has already done when the floor m storeys above it is cast; depends on m and zone only
  const past = ZONE.map(() => []);
  const before = (zi, m) => {
    if (past[zi][m]) return past[zi][m];
    const z = ZONE[zi], age = CYC * m + 3;
    let e = 0, c = 0;
    for (let p = 0; p < m; p++) { const u = unit(z, age, CYC * p + 3); e += .75 * u[0]; c += .75 * u[1]; }
    for (let p = 0; CYC * p + LAG < CYC * m; p++) { const u = unit(z, age, CYC * p + LAG + 3); e += .25 * u[0]; c += .25 * u[1]; }
    return (past[zi][m] = [e, c, z.kT * mc2010.shrink(z.fcm, age, 3, z.h0, RH)]);
  };
  // floors 0..N at time t (days from the start of the frame): elastic, creep, shrinkage in mm; null above the floor being cast
  function shortening(N, t) {
    const Ab = N * PF / 15, top = Math.min(N, Math.floor(t / CYC)), rows = [[0, 0, 0]];
    const now = [];
    for (let j = 1; j <= top; j++) {
      const z = ZONE[zoneOf(j, N)], s = PF / (Ab * z.a), age = t - CYC * j + 3;
      let e = 0, c = 0;
      for (let i = j; i <= N; i++) {
        const T = CYC * i;
        if (T > t) break;
        let u = unit(z, age, T - CYC * j + 3); e += .75 * u[0]; c += .75 * u[1];
        if (T + LAG <= t) { u = unit(z, age, T + LAG - CYC * j + 3); e += .25 * u[0]; c += .25 * u[1]; }
      }
      now.push([e * s, c * s, z.kT * mc2010.shrink(z.fcm, age, 3, z.h0, RH)]);
    }
    for (let n = 1; n <= N; n++) {
      if (n > top) { rows.push(null); continue; }
      let e = 0, c = 0, h = 0;
      for (let j = 1; j <= n; j++) {
        const zi = zoneOf(j, N), s = PF / (Ab * ZONE[zi].a), b = before(zi, n - j), a = now[j - 1];
        e += a[0] - b[0] * s; c += a[1] - b[1] * s; h += a[2] - b[2];
      }
      rows.push([Math.max(0, e), Math.max(0, c), Math.max(0, h)]);
    }
    return rows;
  }
  return { mc2010, aci209, gl2000, shortening, CYC, FIT };
})();
