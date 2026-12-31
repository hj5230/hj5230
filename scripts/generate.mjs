#!/usr/bin/env node
/**
 * Custom animated GitHub profile SVG generator for hj5230.
 * Zero external npm dependencies (Node 20+ built-in fetch).
 *
 * Fetches:
 *   1. GitHub GraphQL contribution calendar & latest active repo
 *   2. WakaTime public SVG language breakdown (filtered to real source languages)
 *
 * Outputs (in ./dist):
 *   - hero-dark.svg / hero-light.svg
 *   - activity-dark.svg / activity-light.svg (with real contribution-eating snake)
 */

import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "hj5230";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const WAKATIME_SVG_URL =
  process.env.WAKATIME_SVG_URL ||
  "https://wakatime.com/share/@018d21cd-2296-4c14-9357-c54c3fb3fdc6/4ce49a1e-0969-4ecc-9965-4ddfc20a5cbf.svg";
const OUT_DIR = path.resolve(process.cwd(), process.env.OUT_DIR || "dist");

const SANS =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO =
  "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

const THEMES = {
  dark: {
    surface: "#0f131a",
    surfacePanel: "#141a24",
    border: "#222a38",
    borderSubtle: "#1b2230",
    tick: "#3b475e",
    dotGrid: "#ffffff",
    dotOpacity: "0.045",
    textPrimary: "#f0f6fc",
    textSecondary: "#8b949e",
    textMuted: "#65707d",
    pillBg: "#151b26",
    pillBorder: "#263143",
    pillText: "#c9d1d9",
    accent: "#34d399",
    accentAlt: "#38bdf8",
    snake: "#a78bfa",
    wave1: "#34d399",
    wave2: "#38bdf8",
    wave3: "#818cf8",
    waveOpacity1: "0.22",
    waveOpacity2: "0.16",
    waveOpacity3: "0.11",
    glow1: "#10b981",
    glow2: "#38bdf8",
    glowOpacity1: "0.11",
    glowOpacity2: "0.08",
    scanBeam: "#34d399",
    levels: ["#161c26", "#0e4429", "#006d32", "#26a641", "#39d353"],
    barBg: "#161c26",
  },
  light: {
    surface: "#fafbfc",
    surfacePanel: "#ffffff",
    border: "#d8dee4",
    borderSubtle: "#e6ebf1",
    tick: "#94a3b8",
    dotGrid: "#0f172a",
    dotOpacity: "0.05",
    textPrimary: "#0f172a",
    textSecondary: "#475569",
    textMuted: "#64748b",
    pillBg: "#f1f5f9",
    pillBorder: "#d8e0ea",
    pillText: "#334155",
    accent: "#059669",
    accentAlt: "#0284c7",
    snake: "#7c3aed",
    wave1: "#059669",
    wave2: "#0284c7",
    wave3: "#6366f1",
    waveOpacity1: "0.20",
    waveOpacity2: "0.15",
    waveOpacity3: "0.10",
    glow1: "#10b981",
    glow2: "#0284c7",
    glowOpacity1: "0.08",
    glowOpacity2: "0.06",
    scanBeam: "#059669",
    levels: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    barBg: "#e8edf2",
  },
};

const LEVEL_INDEX = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const LANG_COLORS = {
  TypeScript: "#3b82f6",
  Python: "#eab308",
  JavaScript: "#f97316",
  "CSS / SCSS": "#a855f7",
  Go: "#06b6d4",
  Rust: "#ef4444",
  Java: "#f43f5e",
  Shell: "#10b981",
  C: "#6366f1",
  "C++": "#ec4899",
  Other: "#64748b",
};

const IGNORED_LANGUAGES = new Set([
  "json",
  "yaml",
  "toml",
  "ini",
  "csv",
  "text",
  "markdown",
  "mdx",
  "git config",
  "git",
  "tsconfig",
  "diff",
  "image (svg)",
  "other",
  "xml",
  "makefile",
  "docker",
  "stl",
  "ebnf",
  "unity3d asset",
  "gettext catalog",
  "java properties",
  "dtd",
  "restructuredtext",
  "roff",
]);

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function fetchGitHubData() {
  if (!GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is required to fetch GitHub contribution data.");
  }

  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                contributionLevel
                date
              }
            }
          }
        }
        repositories(first: 10, ownerAffiliations: OWNER, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) {
          nodes {
            name
            isPrivate
            pushedAt
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "hj5230-profile-generator",
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data.user;
  const calendar = user.contributionsCollection.contributionCalendar;
  const weeks = calendar.weeks;

  let activeDays = 0;
  let longestStreak = 0;
  let currentRun = 0;

  for (const week of weeks) {
    for (const day of week.contributionDays) {
      if (day.contributionCount > 0) {
        activeDays += 1;
        currentRun += 1;
        if (currentRun > longestStreak) longestStreak = currentRun;
      } else {
        currentRun = 0;
      }
    }
  }

  const metaRepos = new Set([USERNAME, "assets", "kestrel-releases"]);
  const activeRepo =
    user.repositories.nodes.find((r) => !r.isPrivate && !metaRepos.has(r.name))?.name ||
    "kestrel";

  return {
    totalContributions: calendar.totalContributions,
    activeDays,
    longestStreak,
    weeks,
    activeRepo,
  };
}

async function fetchWakaTimeLanguages() {
  const fallback = [
    { name: "TypeScript", pct: 78.3 },
    { name: "Python", pct: 7.5 },
    { name: "JavaScript", pct: 5.3 },
    { name: "CSS / SCSS", pct: 3.8 },
    { name: "Go", pct: 2.9 },
    { name: "Other", pct: 2.2 },
  ];

  try {
    const res = await fetch(WAKATIME_SVG_URL, {
      headers: { "User-Agent": "hj5230-profile-generator" },
    });
    if (!res.ok) return fallback;
    const svgText = await res.text();

    const regex = /<text[^>]*>([^<]+?)\s*\(([0-9.]+)%\)<\/text>/g;
    const buckets = new Map();
    let match;

    while ((match = regex.exec(svgText)) !== null) {
      const rawName = match[1].trim();
      const val = parseFloat(match[2]);
      if (!val || val <= 0) continue;

      const lower = rawName.toLowerCase();
      if (IGNORED_LANGUAGES.has(lower)) continue;

      let canonical = rawName;
      if (["css", "scss", "less", "sass", "stylus"].includes(lower)) {
        canonical = "CSS / SCSS";
      } else if (["bash", "sh", "zsh", "shell"].includes(lower)) {
        canonical = "Shell";
      } else if (["jsx", "javascript"].includes(lower)) {
        canonical = "JavaScript";
      }

      buckets.set(canonical, (buckets.get(canonical) || 0) + val);
    }

    const sorted = [...buckets.entries()]
      .map(([name, val]) => ({ name, val }))
      .sort((a, b) => b.val - a.val);

    if (sorted.length === 0) return fallback;

    const total = sorted.reduce((acc, x) => acc + x.val, 0);
    const top = sorted.slice(0, 5);
    const restVal = sorted.slice(5).reduce((acc, x) => acc + x.val, 0);

    const normalized = top.map((x) => ({
      name: x.name,
      pct: Math.round((x.val / total) * 1000) / 10,
    }));

    if (restVal > 0) {
      const sumTop = normalized.reduce((acc, x) => acc + x.pct, 0);
      const otherPct = Math.max(0.1, Math.round((100 - sumTop) * 10) / 10);
      normalized.push({ name: "Other", pct: otherPct });
    }

    return normalized;
  } catch {
    return fallback;
  }
}

/**
 * Generates a periodic sine-like SVG path of width `period * cycles` so SMIL
 * translate(0 -> -period) loops seamlessly with zero jump.
 */
function buildWavePath(baseY, amplitude, period, cycles, phaseRad) {
  const step = 20;
  const totalW = period * cycles;
  const pts = [];
  for (let x = 0; x <= totalW; x += step) {
    const theta = (x / period) * Math.PI * 2 + phaseRad;
    const y = baseY + Math.sin(theta) * amplitude + Math.cos(theta * 2) * (amplitude * 0.18);
    pts.push(`${x === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(" ");
}

function cornerTicks(w, h, color) {
  const m = 10;
  const l = 7;
  return `
    <g stroke="${color}" stroke-width="1" fill="none" opacity="0.7">
      <path d="M${m},${m + l} L${m},${m} L${m + l},${m}" />
      <path d="M${w - m - l},${m} L${w - m},${m} L${w - m},${m + l}" />
      <path d="M${m},${h - m - l} L${m},${h - m} L${m + l},${h - m}" />
      <path d="M${w - m - l},${h - m} L${w - m},${h - m} L${w - m},${h - m - l}" />
    </g>`;
}

/**
 * Solves a Platane/snk-style contribution-eating snake path across the 53x7 grid:
 *   1. Eats active cells strictly in ascending level order (Level 1 -> 2 -> 3 -> 4,
 *      from fewest to most commits).
 *   2. Treats uneaten higher-level cells as obstacles (routing around darker cells;
 *      if a cell is completely walled in, crosses the minimum number of darker cells
 *      without eating them prematurely).
 *   3. Tracks the full moving snake body with escape lookahead and per-level 2-opt
 *      tour ordering so movement stays smooth, compact, and collision-free.
 */
function solveContributionSnake(weeks) {
  const cols = weeks.length;
  const rows = 7;
  const snakeLen = 5;

  if (cols === 0) {
    const emptyBody = Array.from({ length: snakeLen }, (_, i) => ({ x: -1 - i, y: 3 }));
    return { chain: [emptyBody], eatenAt: new Map(), snakeLen, activeSteps: 1 };
  }

  // Build 53x7 level grid (missing trailing days in the partial final week default to 0)
  const grid = Array.from({ length: cols }, (_, c) =>
    Array.from({ length: rows }, (_, r) => {
      const day = weeks[c]?.contributionDays?.[r];
      return day ? (LEVEL_INDEX[day.contributionLevel] ?? 0) : 0;
    })
  );

  const isInBounds = (x, y) => x >= 0 && x < cols && y >= 0 && y < rows;

  // Remaining active cells grouped strictly by quartile level 1..4
  const byLevel = new Map([
    [1, new Set()],
    [2, new Set()],
    [3, new Set()],
    [4, new Set()],
  ]);

  for (let c = 0; c < cols; c++) {
    const days = weeks[c].contributionDays;
    for (let r = 0; r < days.length; r++) {
      const lvl = grid[c][r];
      if (lvl > 0) {
        byLevel.get(lvl).add(`${c},${r}`);
      }
    }
  }

  // Align entry row with the earliest cell of the lowest available level
  let startRow = 3;
  outerStart: for (const targetLvl of [1, 2, 3, 4]) {
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (grid[c][r] === targetLvl) {
          startRow = r;
          break outerStart;
        }
      }
    }
  }

  let currentTargetLevel = 1;

  const cellObstaclePenalty = (x, y) => {
    const lvl = grid[x][y];
    if (lvl <= currentTargetLevel) return 0;
    if (byLevel.get(lvl)?.has(`${x},${y}`)) {
      return 250 + (lvl - currentTargetLevel) * 120;
    }
    return 0;
  };

  // Avoid entering directly onto a > Level 1 cell at column 0 when an open row exists
  if (cellObstaclePenalty(0, startRow) > 0) {
    for (let r = 0; r < rows; r++) {
      if (cellObstaclePenalty(0, r) === 0) {
        startRow = r;
        break;
      }
    }
  }

  let body = Array.from({ length: snakeLen }, (_, i) => ({ x: -1 - i, y: startRow }));
  const chain = [body.map((p) => ({ ...p }))];
  const eatenAt = new Map();

  const stepTo = (nx, ny) => {
    body = [{ x: nx, y: ny }, ...body.slice(0, snakeLen - 1)];
    const stepIdx = chain.length;
    chain.push(body.map((p) => ({ ...p })));
    const key = `${nx},${ny}`;
    // Only eat cells up to currentTargetLevel so darker cells are never eaten early
    for (let lvl = 1; lvl <= currentTargetLevel; lvl++) {
      const bucket = byLevel.get(lvl);
      if (bucket.has(key)) {
        bucket.delete(key);
        eatenAt.set(key, stepIdx);
      }
    }
  };

  // 0:(+1,0), 1:(-1,0), 2:(0,+1), 3:(0,-1); explore right, down, up, left
  const DX = [1, -1, 0, 0];
  const DY = [0, 0, 1, -1];
  const REV_DIR = [1, 0, 3, 2];
  const EXPLORE_DIRS = [0, 2, 3, 1];

  const numCells = cols * rows;
  const stateSpace = numCells * 256;
  const bestCost = new Int32Array(stateSpace);
  const parentState = new Int32Array(stateSpace);
  const heapStates = new Int32Array(stateSpace + 16);
  const heapPriorities = new Int32Array(stateSpace + 16);
  let heapSize = 0;

  const heapPush = (st, prio) => {
    let i = ++heapSize;
    while (i > 1) {
      const p = i >> 1;
      if (heapPriorities[p] <= prio) break;
      heapStates[i] = heapStates[p];
      heapPriorities[i] = heapPriorities[p];
      i = p;
    }
    heapStates[i] = st;
    heapPriorities[i] = prio;
  };

  const heapPopState = () => {
    const top = heapStates[1];
    const lastSt = heapStates[heapSize];
    const lastPr = heapPriorities[heapSize];
    heapSize--;
    if (heapSize > 0) {
      let i = 1;
      while ((i << 1) <= heapSize) {
        let c = i << 1;
        if (c + 1 <= heapSize && heapPriorities[c + 1] < heapPriorities[c]) c++;
        if (lastPr <= heapPriorities[c]) break;
        heapStates[i] = heapStates[c];
        heapPriorities[i] = heapPriorities[c];
        i = c;
      }
      heapStates[i] = lastSt;
      heapPriorities[i] = lastPr;
    }
    return top;
  };

  const encodeCurrentBody = (b) => {
    let mask = 0;
    for (let i = snakeLen - 1; i >= 1; i--) {
      const dx = b[i].x - b[i - 1].x;
      const dy = b[i].y - b[i - 1].y;
      let d = 1;
      if (dx === 1) d = 0;
      else if (dx === -1) d = 1;
      else if (dy === 1) d = 2;
      else if (dy === -1) d = 3;
      mask = (mask << 2) | d;
    }
    return (b[0].x * rows + b[0].y) * 256 + mask;
  };

  const collidesWithBody = (hx, hy, mask, nx, ny) => {
    let sx = hx;
    let sy = hy;
    let m = mask;
    for (let i = 1; i < snakeLen - 1; i++) {
      const d = m & 3;
      sx += DX[d];
      sy += DY[d];
      if (sx === nx && sy === ny) return true;
      m >>= 2;
    }
    return false;
  };

  const minEscapePenalty = (hx, hy, mask, depth) => {
    if (depth <= 0) return 0;
    let best = 1e9;
    for (const dir of EXPLORE_DIRS) {
      const nx = hx + DX[dir];
      const ny = hy + DY[dir];
      if (!isInBounds(nx, ny)) continue;
      if (collidesWithBody(hx, hy, mask, nx, ny)) continue;
      const stepPen = cellObstaclePenalty(nx, ny);
      if (stepPen >= best) continue;
      const nMask = ((mask << 2) | REV_DIR[dir]) & 0xff;
      const sub = stepPen + minEscapePenalty(nx, ny, nMask, depth - 1);
      if (sub < best) {
        best = sub;
        if (best === 0) return 0;
      }
    }
    return best;
  };

  const findSnakePath = (targetCellIds, checkEscape = true, avoidBody = true) => {
    bestCost.fill(1e9);
    parentState.fill(-1);
    heapSize = 0;

    const startState = encodeCurrentBody(body);
    bestCost[startState] = 0;
    heapPush(startState, 0);

    let bestGoalState = -1;
    let bestGoalTotal = 1e9;

    while (heapSize > 0) {
      const topCost = heapPriorities[1];
      const st = heapPopState();
      if (topCost > bestCost[st]) continue;
      if (topCost >= bestGoalTotal) break;

      const cellId = st >> 8;
      const mask = st & 0xff;
      const hx = (cellId / rows) | 0;
      const hy = cellId % rows;

      if (st !== startState && targetCellIds.has(cellId)) {
        const escPen = checkEscape ? minEscapePenalty(hx, hy, mask, snakeLen - 1) : 0;
        if (escPen < 1e9) {
          const total = topCost + escPen;
          if (total < bestGoalTotal) {
            bestGoalTotal = total;
            bestGoalState = st;
            if (escPen === 0) break;
          }
        }
      }

      for (const dir of EXPLORE_DIRS) {
        const nx = hx + DX[dir];
        const ny = hy + DY[dir];
        if (!isInBounds(nx, ny)) continue;
        if (avoidBody && collidesWithBody(hx, hy, mask, nx, ny)) continue;

        const nMask = ((mask << 2) | REV_DIR[dir]) & 0xff;
        const nCellId = nx * rows + ny;
        const nState = (nCellId << 8) | nMask;
        const nCost = topCost + 1 + cellObstaclePenalty(nx, ny);

        if (nCost < bestCost[nState] && nCost < bestGoalTotal) {
          bestCost[nState] = nCost;
          parentState[nState] = st;
          heapPush(nState, nCost);
        }
      }
    }

    if (bestGoalState === -1) return null;

    const pathPts = [];
    let cur = bestGoalState;
    while (cur !== -1 && cur !== startState) {
      const cid = cur >> 8;
      pathPts.push({ x: (cid / rows) | 0, y: cid % rows });
      cur = parentState[cur];
    }
    pathPts.reverse();
    return pathPts;
  };

  const gridDistancesFrom = (sx, sy) => {
    const dist = new Int32Array(numCells).fill(1e9);
    const startCid = sx * rows + sy;
    dist[startCid] = 0;
    const q = [startCid];
    let qi = 0;
    while (qi < q.length) {
      const cid = q[qi++];
      const cx = (cid / rows) | 0;
      const cy = cid % rows;
      const baseD = dist[cid];
      for (const dir of EXPLORE_DIRS) {
        const nx = cx + DX[dir];
        const ny = cy + DY[dir];
        if (!isInBounds(nx, ny)) continue;
        const nCid = nx * rows + ny;
        const nd = baseD + 1 + cellObstaclePenalty(nx, ny);
        if (nd < dist[nCid]) {
          dist[nCid] = nd;
          q.push(nCid);
        }
      }
    }
    return dist;
  };

  const planLevelOrder = (lvl, headPos, endAnchorX) => {
    const keys = [...byLevel.get(lvl)];
    if (keys.length <= 1) return keys;

    const cids = keys.map((k) => {
      const [x, y] = k.split(",").map(Number);
      return x * rows + y;
    });

    const startDist = gridDistancesFrom(headPos.x, headPos.y);
    const pairDist = new Map();
    for (const cid of cids) {
      pairDist.set(cid, gridDistancesFrom((cid / rows) | 0, cid % rows));
    }

    const dStart = (cid) => startDist[cid];
    const dBetween = (a, b) => pairDist.get(a)[b];
    const dEnd = (cid) => {
      if (endAnchorX == null) return 0;
      const x = (cid / rows) | 0;
      return Math.abs(endAnchorX - x) * 0.6;
    };

    const unvisited = new Set(cids);
    const order = [];
    let cur = -1;
    while (unvisited.size > 0) {
      let best = -1;
      let bestScore = Infinity;
      for (const cand of unvisited) {
        const score = cur === -1 ? dStart(cand) : dBetween(cur, cand);
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      order.push(best);
      unvisited.delete(best);
      cur = best;
    }

    // 2-opt refinement so within-level traversal avoids long backtracks
    const n = order.length;
    let improved = true;
    let passes = 0;
    while (improved && passes < 40) {
      improved = false;
      passes++;
      for (let i = 0; i < n - 1; i++) {
        for (let k = i + 1; k < n; k++) {
          const before =
            (i === 0 ? dStart(order[0]) : dBetween(order[i - 1], order[i])) +
            (k === n - 1 ? dEnd(order[n - 1]) : dBetween(order[k], order[k + 1]));
          const after =
            (i === 0 ? dStart(order[k]) : dBetween(order[i - 1], order[k])) +
            (k === n - 1 ? dEnd(order[i]) : dBetween(order[i], order[k + 1]));
          if (after < before) {
            let l = i;
            let r = k;
            while (l < r) {
              const tmp = order[l];
              order[l] = order[r];
              order[r] = tmp;
              l++;
              r--;
            }
            improved = true;
          }
        }
      }
    }

    return order.map((cid) => `${(cid / rows) | 0},${cid % rows}`);
  };

  // Glide into grid at (0, startRow)
  stepTo(0, startRow);

  let highestActiveLvl = 4;
  for (let l = 4; l >= 1; l--) {
    if (byLevel.get(l).size > 0) {
      highestActiveLvl = l;
      break;
    }
  }

  // Sweep strictly in ascending commit level order: 1 -> 2 -> 3 -> 4
  for (let lvl = 1; lvl <= 4; lvl++) {
    currentTargetLevel = lvl;
    const bucket = byLevel.get(lvl);
    if (bucket.size === 0) continue;

    const endAnchorX = lvl === highestActiveLvl ? cols - 1 : null;
    const plannedOrder = planLevelOrder(lvl, body[0], endAnchorX);

    for (const targetKey of plannedOrder) {
      if (!bucket.has(targetKey)) continue;
      const [tx, ty] = targetKey.split(",").map(Number);
      const singleSet = new Set([tx * rows + ty]);
      const p =
        findSnakePath(singleSet, true, true) ||
        findSnakePath(singleSet, false, true) ||
        findSnakePath(singleSet, false, false);
      if (!p) continue;
      for (const pt of p) {
        stepTo(pt.x, pt.y);
      }
    }

    let guard = 0;
    while (bucket.size > 0 && guard < 500) {
      guard++;
      const bucketIds = new Set(
        [...bucket].map((k) => {
          const [x, y] = k.split(",").map(Number);
          return x * rows + y;
        })
      );
      const p =
        findSnakePath(bucketIds, true, true) ||
        findSnakePath(bucketIds, false, true) ||
        findSnakePath(bucketIds, false, false);
      if (!p || p.length === 0) break;
      for (const pt of p) {
        stepTo(pt.x, pt.y);
      }
    }
  }

  // Route cleanly to the right edge before gliding out
  if (body[0].x < cols - 1) {
    const rightEdgeIds = new Set();
    for (let r = 0; r < rows; r++) {
      rightEdgeIds.add((cols - 1) * rows + r);
    }
    const exitPath =
      findSnakePath(rightEdgeIds, false, true) ||
      findSnakePath(rightEdgeIds, false, false) ||
      [];
    for (const pt of exitPath) {
      stepTo(pt.x, pt.y);
    }
  }

  // Exit cleanly off the right edge so all segments clear the clipped grid
  const exitY = body[0].y;
  for (let x = body[0].x + 1; x <= cols + snakeLen; x++) {
    stepTo(x, exitY);
  }

  // Brief hold frames at the end so the loop resets calmly
  const holdFrames = 10;
  const lastBody = chain[chain.length - 1];
  for (let i = 0; i < holdFrames; i++) {
    chain.push(lastBody.map((p) => ({ ...p })));
  }

  return { chain, eatenAt, snakeLen, activeSteps: chain.length - holdFrames };
}

/**
 * Keeps only keyframe turning points so linear CSS interpolation stays silky-smooth
 * while minimizing SVG byte size.
 */
function pruneLinearPoints(pts) {
  return pts.filter((pt, i, arr) => {
    if (i === 0 || i === arr.length - 1) return true;
    const prev = arr[i - 1];
    const next = arr[i + 1];
    const midX = (prev.x + next.x) / 2;
    const midY = (prev.y + next.y) / 2;
    const midT = (prev.t + next.t) / 2;
    return (
      Math.abs(midX - pt.x) > 0.01 ||
      Math.abs(midY - pt.y) > 0.01 ||
      Math.abs(midT - pt.t) > 0.0001
    );
  });
}

function renderHeroSvg(mode, data) {
  const t = THEMES[mode];
  const W = 840;
  const H = 228;

  const wave1 = buildWavePath(132, 22, 420, 4, 0.2);
  const wave2 = buildWavePath(154, 17, 420, 4, 2.1);
  const wave3 = buildWavePath(176, 14, 420, 4, 4.0);

  const stackTags = ["TypeScript", "Go", "Rust / Tauri", "Python", "Bun"];
  let tagX = 36;
  const tagNodes = stackTags
    .map((label) => {
      const pillW = Math.round(label.length * 7.1 + 22);
      const node = `
        <g transform="translate(${tagX}, 162)">
          <rect width="${pillW}" height="24" rx="6" fill="${t.pillBg}" stroke="${t.pillBorder}" stroke-width="1" />
          <text x="${pillW / 2}" y="15.5" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${t.pillText}">${escapeXml(label)}</text>
        </g>`;
      tagX += pillW + 8;
      return node;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" role="img" aria-label="hj5230 profile header">
  <defs>
    <clipPath id="hero-clip">
      <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" />
    </clipPath>

    <pattern id="hero-dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="0.85" fill="${t.dotGrid}" opacity="${t.dotOpacity}" />
    </pattern>

    <radialGradient id="glow-emerald" cx="82%" cy="18%" r="52%">
      <stop offset="0%" stop-color="${t.glow1}" stop-opacity="${t.glowOpacity1}" />
      <stop offset="100%" stop-color="${t.glow1}" stop-opacity="0" />
    </radialGradient>

    <radialGradient id="glow-sky" cx="62%" cy="95%" r="48%">
      <stop offset="0%" stop-color="${t.glow2}" stop-opacity="${t.glowOpacity2}" />
      <stop offset="100%" stop-color="${t.glow2}" stop-opacity="0" />
    </radialGradient>

    <linearGradient id="wave-fade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="28%" stop-color="#ffffff" stop-opacity="0.35" />
      <stop offset="72%" stop-color="#ffffff" stop-opacity="1" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.25" />
    </linearGradient>

    <mask id="wave-mask">
      <rect x="0" y="0" width="${W}" height="${H}" fill="url(#wave-fade)" />
    </mask>

    <linearGradient id="scan-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${t.scanBeam}" stop-opacity="0" />
      <stop offset="50%" stop-color="${t.scanBeam}" stop-opacity="0.7" />
      <stop offset="100%" stop-color="${t.scanBeam}" stop-opacity="0" />
    </linearGradient>

    <style>
      @keyframes cursorBlink {
        0%, 48% { opacity: 0.9; }
        52%, 100% { opacity: 0; }
      }
      .cursor { animation: cursorBlink 1.15s steps(1, end) infinite; }
    </style>
  </defs>

  <g clip-path="url(#hero-clip)">
    <!-- Surface + ambient glows + dot matrix -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="${t.surface}" />
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#glow-emerald)" />
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#glow-sky)" />
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#hero-dots)" />

    <!-- Layered harmonic contour waves (seamless horizontal drift) -->
    <g mask="url(#wave-mask)">
      <g>
        <path d="${wave1}" stroke="${t.wave1}" stroke-width="1.35" fill="none" opacity="${t.waveOpacity1}" />
        <animateTransform attributeName="transform" type="translate" from="0 0" to="-420 0" dur="18s" repeatCount="indefinite" />
      </g>
      <g>
        <path d="${wave2}" stroke="${t.wave2}" stroke-width="1.15" fill="none" opacity="${t.waveOpacity2}" />
        <animateTransform attributeName="transform" type="translate" from="-140 0" to="-560 0" dur="25s" repeatCount="indefinite" />
      </g>
      <g>
        <path d="${wave3}" stroke="${t.wave3}" stroke-width="1" fill="none" opacity="${t.waveOpacity3}" />
        <animateTransform attributeName="transform" type="translate" from="-60 0" to="-480 0" dur="33s" repeatCount="indefinite" />
      </g>
    </g>

    <!-- Subtle sweeping shimmer along top hairline -->
    <rect x="-220" y="0.5" width="220" height="1.5" fill="url(#scan-grad)" opacity="0.85">
      <animate attributeName="x" from="-220" to="${W + 220}" dur="9s" repeatCount="indefinite" />
    </rect>

    ${cornerTicks(W, H, t.tick)}

    <!-- Primary Title & Tagline (balanced vertically against right panel) -->
    <text x="36" y="82" font-family="${SANS}" font-size="44" font-weight="700" letter-spacing="-1.3" fill="${t.textPrimary}">${escapeXml(USERNAME)}</text>
    <text x="186" y="80" font-family="${MONO}" font-size="13.5" fill="${t.textMuted}">/ engineer</text>

    <text x="36" y="116" font-family="${SANS}" font-size="14.5" font-weight="400" fill="${t.textSecondary}">Building local AI agent workbenches, web tooling &amp; fast systems.</text>
    <text x="36" y="138" font-family="${SANS}" font-size="13" font-weight="400" fill="${t.textMuted}">Focused on craft, crisp interfaces, and reliable developer infrastructure.</text>

    <!-- Stack Tags -->
    ${tagNodes}

    <!-- Right Telemetry Panel -->
    <g transform="translate(552, 25)">
      <rect width="252" height="178" rx="10" fill="${t.surfacePanel}" fill-opacity="0.9" stroke="${t.border}" stroke-width="1" />

      <!-- Panel top bar -->
      <circle cx="16" cy="18" r="2.8" fill="${t.tick}" opacity="0.7" />
      <circle cx="27" cy="18" r="2.8" fill="${t.tick}" opacity="0.45" />
      <circle cx="38" cy="18" r="2.8" fill="${t.tick}" opacity="0.25" />
      <text x="238" y="21.5" text-anchor="end" font-family="${MONO}" font-size="10" letter-spacing="0.4" fill="${t.textMuted}">telemetry.sh</text>
      <line x1="0" y1="34" x2="252" y2="34" stroke="${t.borderSubtle}" stroke-width="1" />

      <!-- Telemetry rows -->
      <text x="16" y="59" font-family="${MONO}" font-size="11" fill="${t.textMuted}">focus</text>
      <text x="236" y="59" text-anchor="end" font-family="${MONO}" font-size="11.5" font-weight="500" fill="${t.textPrimary}">${escapeXml(data.activeRepo)}</text>

      <line x1="16" y1="72" x2="236" y2="72" stroke="${t.borderSubtle}" stroke-width="1" stroke-dasharray="2 3" />

      <text x="16" y="94" font-family="${MONO}" font-size="11" fill="${t.textMuted}">commits</text>
      <text x="236" y="94" text-anchor="end" font-family="${MONO}" font-size="11.5" font-weight="500" fill="${t.accent}">${data.totalContributions.toLocaleString("en-US")} / yr</text>

      <line x1="16" y1="107" x2="236" y2="107" stroke="${t.borderSubtle}" stroke-width="1" stroke-dasharray="2 3" />

      <text x="16" y="129" font-family="${MONO}" font-size="11" fill="${t.textMuted}">activity</text>
      <text x="236" y="129" text-anchor="end" font-family="${MONO}" font-size="11.5" font-weight="500" fill="${t.textPrimary}">${data.activeDays}d · ${data.longestStreak}d streak</text>

      <line x1="0" y1="145" x2="252" y2="145" stroke="${t.borderSubtle}" stroke-width="1" />

      <!-- Prompt footer with blinking cursor -->
      <text x="16" y="165.5" font-family="${MONO}" font-size="11" fill="${t.accent}">$</text>
      <text x="27" y="165.5" font-family="${MONO}" font-size="11" fill="${t.textSecondary}">status --ready</text>
      <rect x="126" y="156" width="6.5" height="12" rx="1.2" fill="${t.accent}" class="cursor" />
    </g>
  </g>

  <!-- Crisp outer border -->
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" stroke="${t.border}" stroke-width="1" fill="none" />
</svg>
`;
}

function renderActivitySvg(mode, data, languages) {
  const t = THEMES[mode];
  const W = 840;
  const H = 252;

  const weeks = data.weeks.slice(-53);
  const cell = 11.4;
  const gap = 3.1;
  const step = cell + gap;
  const gridWidth = weeks.length * step - gap;
  const gridHeight = 7 * step - gap;
  const startX = (W - gridWidth) / 2;
  const startY = 58;

  // Solve contribution snake animation over the real 53x7 grid
  const { chain, eatenAt, snakeLen } = solveContributionSnake(weeks);
  const totalFrames = chain.length;
  const frameDenom = Math.max(1, totalFrames - 1);
  const resetPctVal = Math.min(99.6, Math.max(96.5, ((totalFrames - 4) / frameDenom) * 100));
  const pReset = resetPctVal.toFixed(2);
  // ~85-95ms per step for a snappy, smooth snake (~20-30s full loop)
  const durationMs = Math.max(12000, Math.min(30000, totalFrames * 95));

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabels = [];
  let lastMonth = -1;
  let lastLabelX = -100;

  const cells = [];
  const cellStyles = [];

  weeks.forEach((week, colIdx) => {
    const x = colIdx * step;
    const firstDay = week.contributionDays[0];
    if (firstDay) {
      const m = parseInt(firstDay.date.slice(5, 7), 10) - 1;
      if (m !== lastMonth && startX + x - lastLabelX >= 34) {
        monthLabels.push(
          `<text x="${(startX + x).toFixed(1)}" y="49" font-family="${MONO}" font-size="9.5" fill="${t.textMuted}">${MONTHS[m]}</text>`
        );
        lastMonth = m;
        lastLabelX = startX + x;
      }
    }

    week.contributionDays.forEach((day, rowIdx) => {
      const y = rowIdx * step;
      const lvl = LEVEL_INDEX[day.contributionLevel] ?? 0;
      const key = `${colIdx},${rowIdx}`;
      const eatenStep = eatenAt.get(key);

      if (lvl === 0 || eatenStep == null) {
        cells.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.4" fill="${t.levels[lvl]}" />`
        );
      } else {
        const cls = `c-${colIdx}-${rowIdx}`;
        const pEatenVal = Math.min(resetPctVal - 0.1, ((eatenStep + 0.35) / frameDenom) * 100);
        const pBeforeVal = Math.max(0, Math.min(pEatenVal - 0.05, ((eatenStep - 0.35) / frameDenom) * 100));
        const pBefore = pBeforeVal.toFixed(2);
        const pEaten = pEatenVal.toFixed(2);
        cellStyles.push(
          `@keyframes ${cls}{0%,${pBefore}%{fill:${t.levels[lvl]}}${pEaten}%,${pReset}%{fill:${t.levels[0]}}100%{fill:${t.levels[lvl]}}}` +
            `.${cls}{fill:${t.levels[lvl]};animation:${cls} ${durationMs}ms linear infinite}`
        );
        cells.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.4" class="${cls}" />`
        );
      }
    });
  });

  // Build tapering snake segments + pruned keyframe paths
  const snakeRects = [];
  const snakeStyles = [];

  for (let i = 0; i < snakeLen; i++) {
    const u = (1 - i / snakeLen) ** 1.6;
    const size = 7.4 + u * (12.4 - 7.4);
    const offset = (cell - size) / 2;
    const rx = Math.min(4.2, size * 0.34);
    const opacity = (1 - i * 0.11).toFixed(2);

    const rawPts = chain.map((body, idx) => ({
      x: body[i].x * step,
      y: body[i].y * step,
      t: idx / (totalFrames - 1),
    }));
    const pruned = pruneLinearPoints(rawPts);
    const kfBody = pruned
      .map((p) => `${(p.t * 100).toFixed(2)}%{transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)}`)
      .join("");

    snakeStyles.push(
      `@keyframes s${i}{${kfBody}}` +
        `.s${i}{transform:translate(${rawPts[0].x.toFixed(1)}px,${rawPts[0].y.toFixed(1)}px);animation:s${i} ${durationMs}ms linear infinite}`
    );

    snakeRects.push(
      `<rect x="${offset.toFixed(1)}" y="${offset.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${t.snake}" fill-opacity="${opacity}" class="s${i}" />`
    );
  }

  // Segmented language bar geometry
  const barX = startX;
  const barY = 204;
  const barW = gridWidth;
  const barH = 8;
  const segGap = 2.5;
  const usableW = barW - segGap * Math.max(0, languages.length - 1);
  const totalPct = languages.reduce((acc, l) => acc + l.pct, 0) || 100;

  let curX = barX;
  const barSegments = languages
    .map((lang, idx) => {
      const isLast = idx === languages.length - 1;
      const segW = isLast
        ? Math.max(4, barX + barW - curX)
        : Math.max(6, (lang.pct / totalPct) * usableW);
      const color = LANG_COLORS[lang.name] || LANG_COLORS.Other;
      const rect = `<rect x="${curX.toFixed(1)}" y="${barY}" width="${segW.toFixed(1)}" height="${barH}" fill="${color}" />`;
      curX += segW + segGap;
      return rect;
    })
    .join("\n      ");

  // Inline language legend using native <tspan> for exact spacing
  const estItemWidths = languages.map((lang) => {
    const pctText = `${lang.pct.toFixed(1)}%`;
    return 13 + lang.name.length * 6.2 + 6 + pctText.length * 6.4;
  });
  const totalEstW = estItemWidths.reduce((a, b) => a + b, 0);
  const itemGap =
    languages.length > 1
      ? Math.max(14, Math.min(28, (barW - totalEstW) / (languages.length - 1)))
      : 0;

  let legendX = barX;
  const legendItems = languages
    .map((lang, idx) => {
      const color = LANG_COLORS[lang.name] || LANG_COLORS.Other;
      const pctText = `${lang.pct.toFixed(1)}%`;
      const node = `
      <g transform="translate(${legendX.toFixed(1)}, 230)">
        <circle cx="4" cy="-3.5" r="3.6" fill="${color}" />
        <text x="13" y="0" font-family="${SANS}" font-size="11.5" font-weight="500" fill="${t.textPrimary}">${escapeXml(lang.name)}<tspan dx="6" font-family="${MONO}" font-size="10.8" font-weight="400" fill="${t.textMuted}">${pctText}</tspan></text>
      </g>`;
      legendX += estItemWidths[idx] + itemGap;
      return node;
    })
    .join("");

  const updatedDate = new Date().toISOString().slice(0, 10);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" role="img" aria-label="hj5230 contribution snake and coding languages">
  <defs>
    <clipPath id="act-clip">
      <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" />
    </clipPath>

    <clipPath id="grid-clip">
      <rect x="-2" y="-2" width="${(gridWidth + 4).toFixed(1)}" height="${(gridHeight + 4).toFixed(1)}" rx="3" />
    </clipPath>

    <clipPath id="bar-clip">
      <rect x="${barX.toFixed(1)}" y="${barY}" width="${barW.toFixed(1)}" height="${barH}" rx="4" />
    </clipPath>

    <linearGradient id="bar-shimmer" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.38" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </linearGradient>

    <style>
      ${cellStyles.join("\n      ")}
      ${snakeStyles.join("\n      ")}
    </style>
  </defs>

  <g clip-path="url(#act-clip)">
    <rect x="0" y="0" width="${W}" height="${H}" fill="${t.surface}" />
    ${cornerTicks(W, H, t.tick)}

    <!-- Top header -->
    <text x="${barX.toFixed(1)}" y="30" font-family="${MONO}" font-size="10.5" font-weight="600" letter-spacing="1.1" fill="${t.textMuted}">CONTRIBUTION SNAKE · 52 WEEKS</text>
    <text x="${(barX + barW).toFixed(1)}" y="30" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.textSecondary}">
      <tspan fill="${t.textPrimary}" font-weight="600">${data.totalContributions.toLocaleString("en-US")}</tspan> contributions · <tspan fill="${t.textPrimary}" font-weight="600">${data.activeDays}</tspan> active days
    </text>

    <!-- Month labels -->
    ${monthLabels.join("\n    ")}

    <!-- 52-week contribution matrix + animated snake -->
    <g transform="translate(${startX.toFixed(1)}, ${startY})" clip-path="url(#grid-clip)">
      ${cells.join("\n      ")}
      ${snakeRects.join("\n      ")}
    </g>

    <!-- Hairline divider -->
    <line x1="${barX.toFixed(1)}" y1="173" x2="${(barX + barW).toFixed(1)}" y2="173" stroke="${t.borderSubtle}" stroke-width="1" />

    <!-- Coding languages header -->
    <text x="${barX.toFixed(1)}" y="193" font-family="${MONO}" font-size="10.5" font-weight="600" letter-spacing="1.1" fill="${t.textMuted}">CODING LANGUAGES · WAKATIME</text>
    <text x="${(barX + barW).toFixed(1)}" y="193" text-anchor="end" font-family="${MONO}" font-size="10" fill="${t.textMuted}">synced ${updatedDate}</text>

    <!-- Rounded segmented language bar with gentle shimmer -->
    <rect x="${barX.toFixed(1)}" y="${barY}" width="${barW.toFixed(1)}" height="${barH}" rx="4" fill="${t.barBg}" />
    <g clip-path="url(#bar-clip)">
      ${barSegments}
      <rect x="${(barX - 180).toFixed(1)}" y="${barY}" width="180" height="${barH}" fill="url(#bar-shimmer)">
        <animate attributeName="x" from="${(barX - 180).toFixed(1)}" to="${(barX + barW + 180).toFixed(1)}" dur="8s" repeatCount="indefinite" />
      </rect>
    </g>

    <!-- Inline language legend -->
    ${legendItems}
  </g>

  <!-- Crisp outer border -->
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" stroke="${t.border}" stroke-width="1" fill="none" />
</svg>
`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const [ghData, languages] = await Promise.all([
    fetchGitHubData(),
    fetchWakaTimeLanguages(),
  ]);

  const files = {
    "hero-dark.svg": renderHeroSvg("dark", ghData),
    "hero-light.svg": renderHeroSvg("light", ghData),
    "activity-dark.svg": renderActivitySvg("dark", ghData, languages),
    "activity-light.svg": renderActivitySvg("light", ghData, languages),
  };

  for (const [name, content] of Object.entries(files)) {
    const filePath = path.join(OUT_DIR, name);
    fs.writeFileSync(filePath, content, "utf8");
    console.log(`Generated ${filePath} (${content.length} bytes)`);
  }

  console.log("Summary:", {
    activeRepo: ghData.activeRepo,
    totalContributions: ghData.totalContributions,
    activeDays: ghData.activeDays,
    longestStreak: ghData.longestStreak,
    languages,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
