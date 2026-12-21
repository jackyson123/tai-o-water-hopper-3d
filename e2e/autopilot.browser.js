/**
 * Self-contained in-page autopilot for the Playwright "endless world" test.
 * Injected into the page (see e2e/endless.spec.ts) and drives the real browser game through
 * the same `window.__taio` hop/step entry points the UI uses (hop + 1/60s simulation frames).
 *
 * It mirrors tests/autopilot.ts: it plans a few rows ahead (piers / sampans / barrels), hops
 * with the game's own rules, and after every row it records:
 *   - aheadMissing: lane rows row+1 .. row+VIEW_AHEAD that the logic has not generated
 *   - platformMissing: rows ahead with no visible 3D platform (pier / sampan / barrel) drawn
 *   - decorMissing: rows ahead with no visible stilt houses / lanterns / racks / extras drawn
 * Reads the scene through window.__taio.sceneAudit() which audits the actual Three.js objects.
 */
(function () {
  window.__runTaioAutopilot = function runTaioAutopilot(t, opts) {
    const seed = opts.seed;
    const targetRow = opts.targetRow;
    const k = opts.k; // shared constants from src/lib/game/constants.ts (passed in from Node)
    const DT = 1 / 60;
    const HOP_FRAMES = Math.ceil(k.HOP_TIME / DT);
    const HOP_LEAD = HOP_FRAMES * DT;
    const BOAT_TOL = 0.68;
    const COLS = 5;

    const colToX = (c) => (c - 2) * k.COL_SPACING;
    const xToCol = (x) => Math.max(0, Math.min(COLS - 1, Math.round(x / k.COL_SPACING + 2)));
    const wrapX = (x) => {
      let v = x;
      while (v > k.BOAT_WRAP) v -= k.BOAT_WRAP * 2;
      while (v < -k.BOAT_WRAP) v += k.BOAT_WRAP * 2;
      return v;
    };

    let frames = 0;
    const step = () => {
      frames += 1;
      return t.simFrames(1, DT);
    };

    const pierSafe = (lane, col) => {
      if (col < 0 || col >= COLS) return false;
      if (lane.bridge && (col < 1 || col > 3)) return false;
      return !lane.obstacles.some((o) => o.col === col);
    };
    const standable = (lane, c) => {
      if (c < 0 || c >= COLS) return false;
      if (lane.kind === "pier") return pierSafe(lane, c);
      if (lane.kind === "barrel") return lane.barrels.some((b) => b.col === c && b.state !== "sunk");
      return false;
    };
    const reachableCols = (lane, fromCol) => {
      if (!standable(lane, fromCol)) return [];
      const seen = new Set([fromCol]);
      const queue = [fromCol];
      while (queue.length) {
        const c = queue.shift();
        for (const n of [c - 1, c + 1]) {
          if (!seen.has(n) && standable(lane, n)) {
            seen.add(n);
            queue.push(n);
          }
        }
      }
      return Array.from(seen);
    };
    const laneTargets = (lane) => {
      if (lane.kind === "pier") return [0, 1, 2, 3, 4].filter((c) => pierSafe(lane, c));
      if (lane.kind === "barrel") return lane.barrels.filter((b) => b.state !== "sunk").map((b) => b.col);
      return [0, 1, 2, 3, 4];
    };
    const rideSweep = (boardCol, dir) => {
      const sweep = [];
      if (dir === 1) for (let c = boardCol; c < COLS; c += 1) sweep.push(c);
      else for (let c = boardCol; c >= 0; c -= 1) sweep.push(c);
      return sweep;
    };
    const viableLanding = (lanes, col) => {
      const lane = lanes[0];
      const after = lanes[1];
      if (!lane) return true;
      if (lane.kind === "sampan") {
        const dir = lane.boats[0] ? lane.boats[0].dir : 1;
        return rideSweep(col, dir).some((q) => viableLanding(lanes.slice(1), q));
      }
      if (!standable(lane, col)) return false;
      if (!after) return true;
      const reach = reachableCols(lane, col);
      if (reach.length === 0) return false;
      const targets = laneTargets(after);
      return targets.some((q) => reach.includes(q) && viableLanding(lanes.slice(1), q));
    };
    const prevMap = (lane, start) => {
      if (!lane || !standable(lane, start)) return null;
      const prev = new Map([[start, -1]]);
      const queue = [start];
      while (queue.length) {
        const c = queue.shift();
        for (const n of [c - 1, c + 1]) {
          if (!prev.has(n) && standable(lane, n)) {
            prev.set(n, c);
            queue.push(n);
          }
        }
      }
      return prev;
    };
    const isRiding = () => t.getState().player.state === "riding";
    const hopForward = () => {
      if (!t.hop("forward")) return false;
      settle();
      const s = t.getState();
      return s.phase === "playing" && s.player.state !== "hop";
    };
    const settle = () => {
      let n = 0;
      while (t.getState().player.state === "hop" && t.getState().phase === "playing" && n < 60) {
        step();
        n += 1;
      }
    };
    const moveTo = (target, prev) => {
      let s = t.getState();
      if (target === s.player.col) return true;
      const path = [];
      let c = target;
      while (c !== s.player.col) {
        if (c === undefined || c === -1) return false;
        path.push(c);
        c = prev.get(c);
      }
      path.reverse();
      for (const nextCol of path) {
        const dir = nextCol < t.getState().player.col ? "left" : "right";
        if (!t.hop(dir)) return false;
        settle();
        s = t.getState();
        if (s.phase !== "playing" || s.player.state !== "idle" || s.player.col !== nextCol) return false;
      }
      return true;
    };
    const boatPredictedDistance = (lane, targetX, lead) => {
      let best = Infinity;
      for (const b of lane.boats) {
        const px = wrapX(b.x + b.dir * b.speed * lead);
        best = Math.min(best, Math.abs(px - targetX));
      }
      return best;
    };
    const waitForBoat = (laneIndex, col, lead, tol, maxSeconds, dir) => {
      const targetX = colToX(col);
      let elapsed = 0;
      while (elapsed < maxSeconds) {
        const s = t.getState();
        if (s.phase !== "playing") return false;
        const lane = t.lane(laneIndex);
        if (lane) {
          for (const b of lane.boats) {
            if (dir !== undefined && b.dir !== dir) continue;
            if (Math.abs(wrapX(b.x + b.dir * b.speed * lead) - targetX) <= tol) return true;
          }
        }
        step();
        elapsed += DT;
      }
      return false;
    };
    const shadowRideCanHopOff = (after, landX, speed, dir, lead) => {
      if (after.kind !== "sampan") return true;
      const horizon = (k.X_LIMIT - 0.2 - dir * landX) / speed;
      if (horizon <= 0) return false;
      for (let tt = 0; tt <= horizon + 1e-9; tt += DT) {
        const x = landX + dir * speed * tt;
        const targetX = colToX(xToCol(x));
        for (const b of after.boats) {
          const bx = wrapX(b.x + b.dir * b.speed * (lead + tt + HOP_LEAD));
          if (Math.abs(bx - targetX) <= BOAT_TOL) return true;
        }
      }
      return false;
    };

    /* ---------------- per-row audit ---------------- */
    const records = [];
    let lastRow = -1;
    const notify = () => {
      const s = t.getState();
      const row = s.player.row;
      if (row === lastRow) return;
      lastRow = row;
      const aheadMissing = [];
      for (let i = row + 1; i <= row + k.VIEW_AHEAD; i += 1) {
        if (!t.lane(i)) aheadMissing.push(i);
      }
      const audit = t.sceneAudit();
      const byRow = new Map();
      for (const a of audit) byRow.set(a.row, a);
      const platformMissing = [];
      const decorMissing = [];
      let decorAhead = 0;
      let propsAhead = 0;
      for (let i = row + 1; i <= row + k.VIEW_AHEAD; i += 1) {
        const a = byRow.get(i);
        if (!a || !a.platform) platformMissing.push(i);
        if (!a || a.decor < 1) decorMissing.push(i);
        if (a) {
          decorAhead += a.decor;
          propsAhead += a.props;
        }
      }
      const here = t.lane(row);
      records.push({
        row,
        hudRow: row + 1,
        kind: here ? here.kind : null,
        phase: s.phase,
        aheadMissing,
        platformMissing,
        decorMissing,
        decorAhead,
        propsAhead,
      });
    };

    const fail = (reason) => ({ ok: false, row: t.getState().player.row, reason, frames, records });
    t.start(seed);
    notify();

    while (true) {
      let s = t.getState();
      if (s.phase !== "playing") return fail(`game ended early at row ${s.player.row} (${s.phase}${s.reason ? ": " + s.reason : ""})`);
      if (s.player.row >= targetRow) break;
      if (s.player.state === "hop") {
        step();
        continue;
      }
      const r = s.player.row;
      const next = t.lane(r + 1);
      if (!next) return fail(`missing lane ${r + 1} while at row ${r}`);
      const after = t.lane(r + 2);
      const beyond = t.lane(r + 3);

      if (s.player.state === "idle") {
        const cur = t.lane(r);
        if (!cur) return fail(`missing current lane ${r}`);
        if (cur.kind !== "pier" && cur.kind !== "barrel") return fail(`idle on ${cur.kind} at row ${r}`);
        const prev = prevMap(cur, s.player.col);
        if (!prev) return fail(`cannot walk on current lane ${r}`);

        if (next.kind === "pier" || next.kind === "barrel") {
          const targets = laneTargets(next);
          const candidates = targets.filter((c) => prev.has(c));
          if (candidates.length === 0) return fail(`no reachable target on lane ${r + 1} (${next.kind}) from col ${s.player.col} on ${cur.kind}`);
          const scored = candidates.map((c) => {
            const reachNext = reachableCols(next, c);
            return { c, viable: viableLanding([next, after, beyond], c), room: reachNext.length };
          });
          const viable = scored.filter((x) => x.viable);
          const pool = viable.length > 0 ? viable : scored;
          pool.sort(
            (a, b) =>
              Math.abs(a.c - s.player.col) - Math.abs(b.c - s.player.col) ||
              (after && after.kind === "sampan" ? 0 : b.room - a.room) ||
              a.c - b.c,
          );
          let tcol = pool[0].c;

          if (next.kind === "barrel" && after && after.kind === "sampan") {
            const good = candidates
              .filter((c) => viableLanding([next, after, beyond], c) && viableLanding([after, beyond], c))
              .sort((a, b) => Math.abs(a - s.player.col) - Math.abs(b - s.player.col));
            if (good.length > 0) tcol = good[0];
            if (!moveTo(tcol, prev)) return fail(`lateral move failed at row ${r}`);
            const maxWait = cur.kind === "barrel" ? 1.0 : 20;
            if (!waitForBoat(r + 2, tcol, 2 * HOP_LEAD, 0.62, maxWait)) return fail(`no boat lined up beyond barrel at row ${r + 2}`);
            if (!hopForward() || t.getState().player.row !== r + 1) return fail(`failed to land on barrel lane ${r + 1}`);
            notify();
            if (!hopForward() || t.getState().player.row !== r + 2) return fail(`failed to hop from barrel ${r + 1} onto sampan lane ${r + 2}`);
            notify();
            continue;
          }

          if (!moveTo(tcol, prev)) return fail(`lateral move failed at row ${r}`);
          if (!hopForward() || t.getState().player.row !== r + 1) return fail(`failed to land on ${next.kind} lane ${r + 1}`);
          notify();
          continue;
        }

        // Next is a sampan: pick a column whose ride reaches a usable column on `after`.
        const reachable = Array.from(prev.keys());
        const laneDir = next.boats[0] ? next.boats[0].dir : 1;
        const plans = reachable
          .filter((c) => viableLanding([next, after, beyond], c))
          .map((c) => ({ col: c, dist: Math.abs(c - s.player.col), sweep: rideSweep(c, laneDir).length }))
          .sort((a, b) => a.dist - b.dist || b.sweep - a.sweep || a.col - b.col);
        if (plans.length === 0) return fail(`no viable boarding plan for sampan lane ${r + 1}`);
        const sampanSpeed = next.boats[0] ? next.boats[0].speed : 2;
        let boarded = false;
        for (const plan of plans) {
          if (!moveTo(plan.col, prev)) continue;
          const maxWait = cur.kind === "barrel" ? 0.9 : 12;
          const targetX = colToX(plan.col);
          let tWait = 0;
          let aligned = false;
          while (tWait < maxWait) {
            const st = t.getState();
            if (st.phase !== "playing") break;
            const nextNow = t.lane(r + 1);
            const under =
              !!nextNow &&
              nextNow.boats.some((b) => b.dir === laneDir && Math.abs(wrapX(b.x + b.dir * b.speed * HOP_LEAD) - targetX) <= BOAT_TOL);
            if (under) {
              const afterNow = t.lane(r + 2);
              if (afterNow && afterNow.kind === "sampan" && !shadowRideCanHopOff(afterNow, targetX, sampanSpeed, laneDir, HOP_LEAD)) {
                step();
                tWait += DT;
                continue;
              }
              aligned = true;
              break;
            }
            step();
            tWait += DT;
          }
          if (!aligned) continue;
          if (hopForward() && t.getState().player.row === r + 1 && isRiding()) {
            boarded = true;
            notify();
            break;
          }
          const st2 = t.getState();
          if (st2.phase !== "playing" || st2.player.row !== r) return fail(`failed to board sampan lane ${r + 1}`);
        }
        if (!boarded) return fail(`no boat arrived for sampan lane ${r + 1}`);
        continue;
      }

      if (s.player.state === "riding") {
        let tt = 0;
        const limit = 6;
        let ready = false;
        while (tt < limit) {
          s = t.getState();
          if (s.phase !== "playing" || Math.abs(s.player.x) > k.X_LIMIT - 0.1) break;
          const nextNow = t.lane(r + 1);
          const afterNow = t.lane(r + 2);
          const beyondNow = t.lane(r + 3);
          const toCol = xToCol(s.player.x);
          const onward = viableLanding([nextNow, afterNow, beyondNow], toCol);
          if (nextNow.kind === "pier") {
            if (pierSafe(nextNow, toCol) && onward) {
              ready = true;
              break;
            }
          } else if (nextNow.kind === "barrel") {
            const barrelOk = nextNow.barrels.some((b) => b.col === toCol && b.state !== "sunk");
            if (barrelOk) {
              if (afterNow && afterNow.kind === "sampan") {
                if (viableLanding([afterNow, beyondNow], toCol) && boatPredictedDistance(afterNow, colToX(toCol), 2 * HOP_LEAD) <= 0.62) {
                  ready = true;
                  break;
                }
              } else if (onward) {
                ready = true;
                break;
              }
            }
          } else {
            const aligned = boatPredictedDistance(nextNow, colToX(toCol), HOP_LEAD) <= BOAT_TOL;
            if (aligned && onward) {
              ready = true;
              break;
            }
          }
          step();
          tt += DT;
        }
        if (!ready) return fail(`riding drift / no opening from sampan lane ${r} to ${next.kind} lane ${r + 1}`);
        if (!hopForward() || t.getState().player.row !== r + 1) return fail(`failed to hop from sampan lane ${r} to ${next.kind} lane ${r + 1}`);
        notify();
        continue;
      }

      return fail(`unexpected player state ${s.player.state}`);
    }

    notify();
    const end = t.getState();
    const ok = end.phase === "playing" && end.player.row >= targetRow;
    // Freeze the run so the live rAF loop cannot carry a sampan rider out to sea while we assert.
    if (opts.pause !== false) t.pause();
    return { ok, row: end.player.row, frames, records };
  };
})();
