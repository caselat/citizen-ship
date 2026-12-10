// Reputation for a contract.
//
// The contract screen does not show reputation, so it is looked up:
//   1. From wiki API mission records with the same title, when every record
//      with that title agrees on the amount.
//   2. Otherwise, for the hauling companies (Red Wind Linehaul, Ling Family
//      Hauling, Covalex Shipping), from the rank word in the title ("Rookie
//      Hauler Needed ...", "Ling Family Rookie Cargo Haul ..."). Within one rank
//      every contract pays the same reputation, however complex it is.
//
// The rank table is from a player guide for Alpha 4.10.2, written for Red Wind,
// not from game data: Rookie, Member, Experienced and Senior were stated
// outright. Junior and Master are worked out from totals the guide gives.
// Treat them as estimates. Casey's call (28 Nov 2026): all three hauling
// companies pay the same per rank. Not yet checked in game for Ling or Covalex.
// Pure logic, no window or network. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  const RED_WIND_RANKS = [
    { name: 'Rookie', rep: 200, stated: true },
    { name: 'Junior', rep: 250, stated: false },
    { name: 'Member', rep: 500, stated: true },
    { name: 'Experienced', rep: 1000, stated: true },
    { name: 'Senior', rep: 2000, stated: true },
    { name: 'Master', rep: 4000, stated: false },
  ];

  // The companies that use the hauling rank table.
  const HAULING_COMPANIES = /red\s*wind|ling\s*family|covalex/i;

  const normalise = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function rankFromTitle(title) {
    const words = normalise(title).split(' ');
    return RED_WIND_RANKS.find((rank) => words.includes(rank.name.toLowerCase())) || null;
  }

  // missions: [{ title, faction, rewardMin, rewardMax, rep }] from the API sync.
  function buildIndex(missions) {
    const index = new Map();
    for (const m of missions || []) {
      const key = normalise(m && m.title);
      if (!key) continue;
      if (!index.has(key)) index.set(key, { reps: new Set(), rewardMin: null, rewardMax: null });
      const entry = index.get(key);
      if (typeof m.rep === 'number' && m.rep > 0) entry.reps.add(m.rep);
      if (typeof m.rewardMin === 'number' && m.rewardMin > 0) entry.rewardMin = entry.rewardMin == null ? m.rewardMin : Math.min(entry.rewardMin, m.rewardMin);
      if (typeof m.rewardMax === 'number' && m.rewardMax > 0) entry.rewardMax = entry.rewardMax == null ? m.rewardMax : Math.max(entry.rewardMax, m.rewardMax);
    }
    return index;
  }

  // Returns { rep, source, label }. source: 'entered' | 'api' | 'rank' | 'none'.
  function repFor(contract, index) {
    if (contract.rep > 0) return { rep: contract.rep, source: 'entered', label: 'entered by you' };
    const entry = index && index.get(normalise(contract.title));
    if (entry && entry.reps.size === 1) return { rep: [...entry.reps][0], source: 'api', label: 'from the wiki API' };
    const hauling = HAULING_COMPANIES.test((contract.faction || '') + ' ' + (contract.title || ''));
    const rank = hauling ? rankFromTitle(contract.title) : null;
    if (rank) return { rep: rank.rep, source: 'rank', label: rank.name + ' rank, from a player guide' + (rank.stated ? '' : ' (estimate)') };
    return { rep: 0, source: 'none', label: 'unknown' };
  }

  const api = { RED_WIND_RANKS, rankFromTitle, buildIndex, repFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.missions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
