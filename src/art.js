/* Drawings: playing cards, chips and the people at the table. */
(function (root) {
  'use strict';
  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const FULL = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
  const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'];
  const PATHS = [
    'M50 6c12 0 21 9 21 21 0 6-3 11-6 15 4-3 9-4 13-4 11 0 20 9 20 20s-9 21-20 21c-9 0-17-5-21-12 1 13 5 21 12 27H31c7-6 11-14 12-27-4 7-12 12-21 12C11 79 2 69 2 58s9-20 20-20c4 0 9 1 13 4-3-4-6-9-6-15C29 15 38 6 50 6z',
    'M50 3c9 17 21 33 36 47-15 14-27 30-36 47C41 80 29 64 14 50 29 36 41 20 50 3z',
    'M50 94C24 72 5 55 5 33 5 18 16 8 29 8c9 0 17 5 21 13C54 13 62 8 71 8c13 0 24 10 24 25 0 22-19 39-45 61z',
    'M50 4c20 21 44 34 44 56 0 12-9 20-20 20-8 0-15-4-19-11 1 12 5 20 12 26H33c7-6 11-14 12-26-4 7-11 11-19 11C15 80 6 72 6 60 6 38 30 25 50 4z'
  ];
  const suit = s => `<svg class="s" viewBox="0 0 100 100" aria-hidden="true"><path d="${PATHS[s]}"/></svg>`;

  // Jack, queen and king: busts that rise from the lower right corner of the card.
  function court(rank, s) {
    const red = s === 1 || s === 2, robe = 'currentColor', gold = '#e0a93b', hair = rank === 12 - 2 ? '#7a3b1d' : rank === 11 ? '#d8d2c8' : '#c98a2e';
    const head = {
      9: `<path d="M17 20c0-9 6-14 14-14s14 5 14 14l1 14H16z" fill="${hair}"/><path d="M13 17c2-9 9-14 19-14 9 0 16 4 17 12-10-3-25-3-36 2z" fill="${robe}"/><path d="M45 14c6-7 6-10 5-14 5 3 6 11-1 17z" fill="${gold}"/>`,
      10: `<path d="M15 22c0-10 7-15 16-15s16 5 16 15c0 9 3 13 3 21H12c0-8 3-12 3-21z" fill="${hair}"/><path d="M17 13l1-10 7 6 6-8 6 8 7-6 1 10c-9-3-19-3-28 0z" fill="${gold}"/>`,
      11: `<path d="M17 18h28l1 16H16z" fill="${hair}"/><path d="M15 14V1l8 6 8-7 8 7 8-6v13c-10-3-22-3-32 0z" fill="${gold}"/><circle cx="31" cy="8" r="2" fill="${robe}"/>`
    }[rank];
    const beard = rank === 11 ? `<path d="M20 27c2 3 6 2 11 2s9 1 11-2c1 12-4 19-11 19s-12-7-11-19z" fill="${hair}"/><path d="M28 33h6" stroke="#8c4a36" stroke-width="1.6"/>` : `<path d="M28 33c2 1.6 4 1.6 6 0" stroke="#a8402f" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
    return `<svg class="court" viewBox="0 0 62 62" aria-hidden="true"><path d="M2 62c1-14 9-20 21-22h16c12 2 20 8 21 22z" fill="${robe}"/><path d="M23 40l8 12 8-12 3 1-9 21h-4l-9-21z" fill="${gold}"/>${head}<path d="M26 34h10v7l-5 6-5-6z" fill="#e2ad86"/><path d="M20 19c0-5 5-7 11-7s11 2 11 7v8c0 7-5 12-11 12s-11-5-11-12z" fill="#f3c9a5"/><path d="M34 12c5 1 8 3 8 7v8c0 7-4 11-9 12 3-6 4-18 1-27z" fill="#e2ad86"/>${beard}<circle cx="26.500" cy="24" r="1.500" fill="#231a18"/><circle cx="35.500" cy="24" r="1.500" fill="#231a18"/></svg>`;
  }

  function card(c, cls = '') {
    if (c == null) return `<span class="card back ${cls}" role="img" aria-label="Face-down card"></span>`;
    const r = c >> 2, s = c & 3;
    return `<span class="card s${s} ${cls}" role="img" aria-label="${FULL[r]} of ${SUITS[s]}"><span class="ix"><b class="${r === 8 ? 'ten' : ''}">${RANKS[r]}</b>${suit(s)}</span>${r >= 9 && r <= 11 ? court(r, s) : `<span class="big">${suit(s)}</span>`}</span>`;
  }

  // ---------- People ----------
  const LOOK = {
    Maya: { bg: '#e2a03f', skin: '#8a5636', shade: '#724327', top: '#27443f', hair: 'M14 30c-2-17 7-24 18-24s20 7 18 24c3 5 2 12-2 14-3-6-3-13-4-19-8 1-17-1-23-6-1 9-2 18-5 25-4-2-5-9-2-14z', hc: '#231714', extra: '<circle cx="19" cy="38" r="2" fill="#ffe2a0"/><circle cx="45" cy="38" r="2" fill="#ffe2a0"/>' },
    Otto: { bg: '#8fb3b0', skin: '#f0c7a6', shade: '#dba985', top: '#6d2f2c', hair: 'M17 27c-3-3-2-8 1-10 1 3 1 6 1 10zM47 27c3-3 2-8-1-10-1 3-1 6-1 10z', hc: '#e9e4da', extra: '<path d="M21 37c4-3 8-3 11-1 3-2 7-2 11 1-3 4-8 4-11 2-3 2-8 2-11-2z" fill="#e9e4da"/><g fill="none" stroke="#2a2220" stroke-width="1.700"><circle cx="25" cy="28" r="5"/><circle cx="39" cy="28" r="5"/><path d="M30 28h4"/></g>' },
    Rosa: { bg: '#d96b57', skin: '#eab892', shade: '#d39b73', top: '#f0dfc0', hair: 'M13 34c-6-5-3-13 1-15 0-9 9-14 18-13 10-1 18 4 18 13 5 2 7 10 1 15 1 5-2 9-6 9 1-7 1-13-1-18-8-1-13-4-17-8-2 5-5 7-8 9-1 6-1 11 0 17-4 0-7-4-6-9z', hc: '#6e2a1b', extra: '<circle cx="47" cy="15" r="5" fill="#fff1d8"/><circle cx="47" cy="15" r="2" fill="#e2a03f"/>' },
    Dex: { bg: '#4b4f8c', skin: '#c98d63', shade: '#b0744c', top: '#e4b63f', hair: 'M15 24c-1-12 7-17 17-17s18 5 17 17c-11-4-23-4-34 0z', hc: '#d5483b', extra: '<path d="M14 23c10-4 22-4 31-2 5 0 9 1 12 4-13-1-30-2-43-2z" fill="#a8332a"/><path d="M20 26h24l-2 6c-3 2-7 1-9-3h-2c-2 4-6 5-9 3z" fill="#1c1720"/>' },
    Priya: { bg: '#3e8a7c', skin: '#a9714a', shade: '#8f5a36', top: '#b83263', hair: 'M13 46c1-10 0-14 1-22C15 12 22 6 32 6s17 6 18 18c1 8 0 12 1 22-3 1-6 0-8-2 2-8 1-16-2-23-3-3-6-5-9-8-3 3-6 5-9 8-3 7-4 15-2 23-2 2-5 3-8 2z', hc: '#1d1518', extra: '<circle cx="32" cy="21" r="1.500" fill="#b83263"/>' },
    Walt: { bg: '#b98a5b', skin: '#f2c4a4', shade: '#dfa582', top: '#33506e', hair: 'M19 35c0 11 6 17 13 17s13-6 13-17c-3 3-8 1-13 1s-10 2-13-1z', hc: '#a55a2a', extra: '<path d="M8 20c7-2 9-3 10-9 1-5 5-6 9-5 4 1 6 1 10 0 5-1 8 1 9 5 1 6 3 7 10 9-6 5-42 5-48 0z" fill="#5a3b26"/><path d="M18 14c9 3 19 3 28 0l1 4c-10 3-20 3-30 0z" fill="#e8d3a4"/><path d="M28 39c2 1.500 6 1.500 8 0" stroke="#7d3b26" stroke-width="1.800" fill="none"/>' },
    June: { bg: '#e7b9b0', skin: '#f6d2b8', shade: '#e4b495', top: '#2f2a3c', hair: 'M14 38c-2-20 4-32 18-32s20 12 18 32c-2 1-4 1-6 0 1-6 1-11 0-15H20c-1 4-1 9 0 15-2 1-4 1-6 0z', hc: '#2c2230', extra: '<g fill="none" stroke="#c23b3b" stroke-width="1.800"><path d="M20 26h10v5c0 3-10 3-10 0zM34 26h10v5c0 3-10 3-10 0zM30 27h4"/></g>' },
    Kofi: { bg: '#7fa050', skin: '#5e3a28', shade: '#4a2b1c', top: '#f1ead9', hair: 'M17 22c-1-9 6-14 15-14s16 5 15 14c-3-3-5-5-6-6-6 2-12 2-18 0-1 1-3 3-6 6z', hc: '#17100e', extra: '<path d="M20 34c1 9 6 13 12 13s11-4 12-13c-3 3-6 3-12 3s-9 0-12-3z" fill="#17100e"/><path d="M28 39h8" stroke="#a86a55" stroke-width="1.800"/>' }
  };
  function person(name) {
    const p = LOOK[name]; if (!p) return '';
    const mouth = /Dex|Maya|Rosa|Priya|June/.test(name) ? '<path d="M27 38c3 2.500 7 2.500 10 0" stroke="#8b3a30" stroke-width="1.900" fill="none" stroke-linecap="round"/>' : '';
    const behind = /Priya|Rosa|June/.test(name) ? `<path d="M14 26c0-14 8-19 18-19s18 5 18 19l2 22H12z" fill="${p.hc}"/>` : '';
    return `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${p.bg}"/>${behind}<path d="M5 64c1-11 9-15 20-17h14c11 2 19 6 20 17z" fill="${p.top}"/><path d="M26 42h12v7c-3 4-9 4-12 0z" fill="${p.shade}"/><path d="M19 24c0-9 5-13 13-13s13 4 13 13v7c0 9-6 15-13 15s-13-6-13-15z" fill="${p.skin}"/><path d="M36 11c6 1 9 5 9 13v7c0 8-5 14-11 15 5-9 6-25 2-35z" fill="${p.shade}"/><circle cx="26" cy="28" r="1.800" fill="#1d1412"/><circle cx="38" cy="28" r="1.800" fill="#1d1412"/>${mouth}<path d="${p.hair}" fill="${p.hc}"/>${p.extra}</svg>`;
  }

  const CHIPS = [[1000, '#e7b83c'], [500, '#6b4a9c'], [100, '#26242b'], [25, '#2c8a57'], [5, '#cf3f36'], [1, '#efe8da']];
  function chips(amount) {
    const list = []; let a = amount;
    for (const [v, col] of CHIPS) while (a >= v && list.length < 12) { list.push(col); a -= v; }
    const piles = []; for (let i = 0; i < list.length; i += 5) piles.push(list.slice(i, i + 5));
    return `<span class="chips" aria-hidden="true">${piles.slice(0, 3).map(p => `<span class="pile">${p.map((c, i) => `<i style="--c:${c};--i:${i}"></i>`).join('')}</span>`).join('')}</span>`;
  }
  root.Art = { card, person, chips, suit, RANKS };
})(globalThis);
