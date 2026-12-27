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

  // Jack, queen and king: classic court figures from Byron Knoll's Vector Playing Cards (public domain), in img/.
  function card(c, cls = '') {
    if (c == null) return `<span class="card back ${cls}" role="img" aria-label="Face-down card"></span>`;
    const r = c >> 2, s = c & 3, court = r >= 9 && r <= 11;
    return `<span class="card s${s}${court ? ' face-up' : ''} ${cls}" role="img" aria-label="${FULL[r]} of ${SUITS[s]}"><span class="ix"><b class="${r === 8 ? 'ten' : ''}">${RANKS[r]}</b>${suit(s)}</span>${court ? `<i class="court c${r - 9}${s}"></i>` : `<span class="big">${suit(s)}</span>`}</span>`;
  }

  // ---------- People ----------
  // Enamel medallions with an engraved initial, one colour each.
  const LOOK = { Maya: ['#8a5a2c', '#3a210d'], Otto: ['#48636b', '#16252b'], Rosa: ['#8c3f4a', '#3a1119'], Dex: ['#4c4a7e', '#191833'], Priya: ['#2f7468', '#0b2f29'], Walt: ['#74613f', '#2b2212'], June: ['#6d4a72', '#28152b'], Kofi: ['#54703c', '#1c2b10'] };
  function person(name) {
    let n = 0; for (const c of name) n = (n * 31 + c.codePointAt(0)) % 9973; // friends get a colour from their name
    const p = LOOK[name] || Object.values(LOOK)[n % 8], id = LOOK[name] ? name : 'x' + n, letter = [...name][0].toUpperCase().replace(/[<>&]/, '');
    return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="e${id}" cx=".36" cy=".26" r=".85"><stop stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></radialGradient><linearGradient id="m${id}" x2=".6" y2="1"><stop stop-color="#f3e6c9"/><stop offset=".5" stop-color="#a98f62"/><stop offset="1" stop-color="#e0cda5"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#m${id})"/><circle cx="32" cy="32" r="29.500" fill="url(#e${id})"/><circle cx="32" cy="32" r="26" fill="none" stroke="#f3e6c9" stroke-opacity=".35" stroke-width=".8"/><path d="M7 25C10 12 21 4.500 32 4.500S54 12 57 25C42 18 22 18 7 25z" fill="#fff" opacity=".09"/><text x="32" y="38.500" text-anchor="middle" font-family="Marcellus,Georgia,serif" font-size="27" fill="#f4ead2">${letter}</text></svg>`;
  }

  const CHIPS = [[1000, '#b4975c'], [500, '#4a3c66'], [100, '#1f2225'], [25, '#2a5a6e'], [5, '#7e2a30'], [1, '#cfc7b4']];
  function chips(amount) {
    const list = []; let a = amount;
    for (const [v, col] of CHIPS) while (a >= v && list.length < 12) { list.push(col); a -= v; }
    const piles = []; for (let i = 0; i < list.length; i += 5) piles.push(list.slice(i, i + 5));
    return `<span class="chips" aria-hidden="true">${piles.slice(0, 3).map(p => `<span class="pile">${p.map((c, i) => `<i style="--c:${c};--i:${i}"></i>`).join('')}</span>`).join('')}</span>`;
  }
  root.Art = { card, person, chips, suit, RANKS };
})(globalThis);
