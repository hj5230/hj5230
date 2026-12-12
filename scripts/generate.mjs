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
 *   - activity-dark.svg / activity-light.svg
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
    cellStroke: "#1e2634",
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
    cellStroke: "#e2e8f0",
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
        company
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
    company: (user.company || "ByteDance").replace(/^@/, ""),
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

function renderHeroSvg(mode, data) {
  const t = THEMES[mode];
  const W = 840;
  const H = 244;

  const wave1 = buildWavePath(146, 22, 420, 4, 0.2);
  const wave2 = buildWavePath(168, 17, 420, 4, 2.1);
  const wave3 = buildWavePath(190, 14, 420, 4, 4.0);

  const stackTags = ["TypeScript", "Go", "Rust / Tauri", "Python", "Bun"];
  let tagX = 36;
  const tagNodes = stackTags
    .map((label) => {
      const pillW = Math.round(label.length * 7.1 + 22);
      const node = `
        <g transform="translate(${tagX}, 184)">
          <rect width="${pillW}" height="24" rx="6" fill="${t.pillBg}" stroke="${t.pillBorder}" stroke-width="1" />
          <text x="${pillW / 2}" y="15.5" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${t.pillText}">${escapeXml(label)}</text>
        </g>`;
      tagX += pillW + 8;
      return node;
    })
    .join("");

  const statusText = `${data.company.toUpperCase()}  ·  BUILDING ${data.activeRepo.toUpperCase()}`;
  const statusPillW = Math.round(statusText.length * 6.45 + 38);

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
      @keyframes pulseRing {
        0% { r: 3; opacity: 0.75; }
        80%, 100% { r: 8.5; opacity: 0; }
      }
      .cursor { animation: cursorBlink 1.15s steps(1, end) infinite; }
      .pulse-ring { animation: pulseRing 2.6s cubic-bezier(0.2, 0.7, 0.2, 1) infinite; }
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

    <!-- Status Pill -->
    <g transform="translate(36, 32)">
      <rect width="${statusPillW}" height="23" rx="11.5" fill="${t.pillBg}" stroke="${t.pillBorder}" stroke-width="1" />
      <circle cx="13" cy="11.5" r="3" fill="${t.accent}" opacity="0.6" class="pulse-ring" />
      <circle cx="13" cy="11.5" r="3" fill="${t.accent}" />
      <text x="24" y="15" font-family="${MONO}" font-size="10.2" font-weight="500" letter-spacing="0.7" fill="${t.textSecondary}">${escapeXml(statusText)}</text>
    </g>

    <!-- Primary Title & Tagline -->
    <text x="36" y="106" font-family="${SANS}" font-size="42" font-weight="700" letter-spacing="-1.3" fill="${t.textPrimary}">${escapeXml(USERNAME)}</text>
    <text x="180" y="104" font-family="${MONO}" font-size="13.5" fill="${t.textMuted}">/ engineer</text>

    <text x="36" y="138" font-family="${SANS}" font-size="14.5" font-weight="400" fill="${t.textSecondary}">Building local AI agent workbenches, web tooling &amp; fast systems.</text>
    <text x="36" y="160" font-family="${SANS}" font-size="13" font-weight="400" fill="${t.textMuted}">Focused on craft, crisp interfaces, and reliable developer infrastructure.</text>

    <!-- Stack Tags -->
    ${tagNodes}

    <!-- Right Telemetry Panel -->
    <g transform="translate(552, 32)">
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
  const startX = (W - gridWidth) / 2;
  const startY = 58;

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabels = [];
  let lastMonth = -1;
  let lastLabelX = -100;

  const cells = [];

  weeks.forEach((week, colIdx) => {
    const x = startX + colIdx * step;
    const firstDay = week.contributionDays[0];
    if (firstDay) {
      const m = parseInt(firstDay.date.slice(5, 7), 10) - 1;
      if (m !== lastMonth && x - lastLabelX >= 34) {
        monthLabels.push(
          `<text x="${x.toFixed(1)}" y="49" font-family="${MONO}" font-size="9.5" fill="${t.textMuted}">${MONTHS[m]}</text>`
        );
        lastMonth = m;
        lastLabelX = x;
      }
    }

    week.contributionDays.forEach((day, rowIdx) => {
      const y = startY + rowIdx * step;
      const lvl = LEVEL_INDEX[day.contributionLevel] ?? 0;
      const fill = t.levels[lvl];
      if (lvl === 0) {
        cells.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.4" fill="${fill}" />`
        );
      } else {
        const delay = (colIdx * 0.095 + rowIdx * 0.03).toFixed(2);
        cells.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.4" fill="${fill}" class="c-active" style="animation-delay:${delay}s" />`
        );
      }
    });
  });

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

  // Inline language legend using native <tspan> so spacing after proportional text is pixel-exact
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
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" role="img" aria-label="hj5230 contribution activity and coding languages">
  <defs>
    <clipPath id="act-clip">
      <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" />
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
      @keyframes cellWave {
        0%, 100% { opacity: 0.92; }
        12% { opacity: 1; }
        24% { opacity: 0.58; }
        38% { opacity: 0.92; }
      }
      .c-active {
        animation: cellWave 7.5s ease-in-out infinite;
      }
    </style>
  </defs>

  <g clip-path="url(#act-clip)">
    <rect x="0" y="0" width="${W}" height="${H}" fill="${t.surface}" />
    ${cornerTicks(W, H, t.tick)}

    <!-- Top header -->
    <text x="${barX.toFixed(1)}" y="30" font-family="${MONO}" font-size="10.5" font-weight="600" letter-spacing="1.1" fill="${t.textMuted}">CONTRIBUTION WAVE · 52 WEEKS</text>
    <text x="${(barX + barW).toFixed(1)}" y="30" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.textSecondary}">
      <tspan fill="${t.textPrimary}" font-weight="600">${data.totalContributions.toLocaleString("en-US")}</tspan> contributions · <tspan fill="${t.textPrimary}" font-weight="600">${data.activeDays}</tspan> active days
    </text>

    <!-- Month labels -->
    ${monthLabels.join("\n    ")}

    <!-- 52-week contribution matrix -->
    <g>
      ${cells.join("\n      ")}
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
