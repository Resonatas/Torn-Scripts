// ==UserScript==
// @name         Torn Oil Rig Bank Points
// @namespace    https://github.com/Resonatas/Torn-Scripts
// @version      0.2.0
// @updateURL    https://raw.githubusercontent.com/Resonatas/Torn-Scripts/main/torn-oilrig-bank/torn-oilrig-bank-points.user.js
// @downloadURL  https://raw.githubusercontent.com/Resonatas/Torn-Scripts/main/torn-oilrig-bank/torn-oilrig-bank-points.user.js
// @description  Floating, hideable box on your job page: how many Oil Rig job points you have, how many 3-point bank purchases that buys, and how many hours / days that takes off your bank deposit.
// @match        *://www.torn.com/companies.php*
// @match        *://torn.com/companies.php*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      api.torn.com
// ==/UserScript==

/*
 * READ-ONLY: never clicks or buys anything. It reads your job points (Torn API,
 * or a number you type in) and does the maths:
 *   1 purchase = 3 job points = 1 hour off the bank deposit.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  const POINTS_PER_PURCHASE = 3;
  const HOURS_PER_PURCHASE = 1;
  const COMPANY_NAME = 'Oil Rig';
  // Hard floor between API calls: page loads, Refresh and Save all share it,
  // and so do other open tabs (the timestamp is stored, not kept in memory).
  const COOLDOWN_MS = 60 * 1000;
  const ONLY_ON = () => /[?&]step=your\b/.test(location.search); // the job page

  if (!ONLY_ON()) return;

  // --------------------------------------------------------------- storage
  // GM_* in Tampermonkey/Violentmonkey, localStorage in TornPDA & co.
  const PREFIX = 'oilrigBank.';
  const get = (k, d) => {
    try { if (typeof GM_getValue === 'function') { const v = GM_getValue(k); return v === undefined ? d : v; } } catch (e) {}
    try { const v = localStorage.getItem(PREFIX + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  };
  const set = (k, v) => {
    try { if (typeof GM_setValue === 'function') { GM_setValue(k, v); return; } } catch (e) {}
    try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) {}
  };

  // ------------------------------------------------------------------ http
  function getJSON(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url, timeout: 15000,
          onload: r => { try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(new Error('Bad JSON from API')); } },
          onerror: () => reject(new Error('Network error')),
          ontimeout: () => reject(new Error('API timed out')),
        });
      } else {
        fetch(url).then(r => r.json()).then(resolve, reject);
      }
    });
  }

  // ------------------------------------------------------------------ maths
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function formatHours(h) {
    if (h < 24) return plural(h, 'hour');
    const d = Math.floor(h / 24), r = h % 24;
    return plural(d, 'day') + (r ? ' ' + plural(r, 'hour') : '');
  }

  function formatSeconds(s) {
    s = Math.max(0, Math.floor(s));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    const parts = [];
    if (d) parts.push(plural(d, 'day'));
    if (h) parts.push(plural(h, 'hour'));
    if (!d && m) parts.push(plural(m, 'min'));
    return parts.join(' ') || 'under a minute';
  }

  // ------------------------------------------------------------------- data
  // API v1: user?selections=jobpoints,money
  //   jobpoints.companies = { "<typeId>": { name: "Oil Rig", jobpoints: N } }
  //   city_bank           = { amount, time_left (seconds) }   (from "money")
  async function loadFromApi(force) {
    const key = get('apiKey', '');
    if (!key) return null;
    const cached = get('cache', null);
    const wait = cooldownLeft();
    if (cached && (wait > 0 || !force) && Date.now() - cached.at < COOLDOWN_MS) return cached;
    if (wait > 0) {
      if (cached) return cached; // older result beats a call inside the cooldown
      throw new Error('API cooldown: try again in ' + Math.ceil(wait / 1000) + 's');
    }
    set('lastCall', Date.now()); // stamped before the call, so errors count too

    const url = 'https://api.torn.com/user/?selections=jobpoints,money&comment=OilRigBank&key=' + encodeURIComponent(key);
    const j = await getJSON(url);
    if (j.error) throw new Error('API error ' + j.error.code + ': ' + j.error.error);

    const companies = (j.jobpoints && j.jobpoints.companies) || {};
    let points = null;
    for (const id in companies) {
      const c = companies[id];
      if (c && String(c.name).toLowerCase() === COMPANY_NAME.toLowerCase()) { points = Number(c.jobpoints) || 0; break; }
    }
    const bank = j.city_bank || null;
    const out = {
      at: Date.now(),
      points: points === null ? 0 : points,
      foundCompany: points !== null,
      bankAmount: bank ? Number(bank.amount) || 0 : 0,
      bankEndsAt: bank && Number(bank.time_left) > 0 ? Date.now() + Number(bank.time_left) * 1000 : 0,
    };
    set('cache', out);
    return out;
  }

  function cooldownLeft() {
    return Math.max(0, (Number(get('lastCall', 0)) || 0) + COOLDOWN_MS - Date.now());
  }

  // ----------------------------------------------------------------- styles
  const css = `
  #orb-box{position:fixed;z-index:99999;width:250px;background:#1f2329;color:#ddd;border:1px solid #444;
    border-radius:6px;box-shadow:0 4px 14px rgba(0,0,0,.5);font:12px/1.4 Arial,sans-serif}
  #orb-box *{box-sizing:border-box}
  #orb-head{display:flex;align-items:center;gap:6px;padding:6px 8px;background:#2c323a;border-radius:6px 6px 0 0;cursor:move;user-select:none}
  #orb-head b{flex:1;color:#fff}
  #orb-head button,#orb-body button{background:#3a414b;color:#ddd;border:1px solid #555;border-radius:3px;cursor:pointer;font-size:11px;padding:2px 6px}
  #orb-head button:hover,#orb-body button:hover{background:#4a525e}
  #orb-body button:disabled{opacity:.5;cursor:default;background:#3a414b}
  #orb-body{padding:8px}
  #orb-body .row{display:flex;justify-content:space-between;margin:3px 0}
  #orb-body .big{font-size:15px;font-weight:bold;color:#8fd18f;text-align:center;margin:6px 0}
  #orb-body .muted{color:#999;font-size:11px}
  #orb-body .err{color:#f08080;font-size:11px;margin-top:4px}
  #orb-body input{width:100%;background:#15181c;color:#ddd;border:1px solid #555;border-radius:3px;padding:3px 5px;font-size:12px}
  #orb-body hr{border:0;border-top:1px solid #3a3f46;margin:7px 0}
  #orb-settings{display:none}
  #orb-tab{position:fixed;z-index:99999;right:0;top:40%;background:#2c323a;color:#8fd18f;border:1px solid #444;border-right:0;
    border-radius:6px 0 0 6px;padding:6px 7px;cursor:pointer;font:bold 12px Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4)}
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // --------------------------------------------------------------------- UI
  const box = document.createElement('div');
  box.id = 'orb-box';
  box.innerHTML = `
    <div id="orb-head"><b>\u26FD Oil Rig \u2192 Bank</b>
      <button id="orb-gear" title="Settings">\u2699</button>
      <button id="orb-hide" title="Hide">\u2013</button></div>
    <div id="orb-body">
      <div class="row"><span>Job points</span><b id="orb-points">\u2013</b></div>
      <div class="row"><span>Purchases (${POINTS_PER_PURCHASE} pts each)</span><b id="orb-buys">\u2013</b></div>
      <div class="row"><span>Leftover points</span><span id="orb-left">\u2013</span></div>
      <div class="big" id="orb-time">\u2013</div>
      <div id="orb-bank"></div>
      <div class="err" id="orb-err"></div>
      <div class="row" style="margin-top:6px"><span class="muted" id="orb-src"></span><button id="orb-refresh">Refresh</button></div>
      <div id="orb-settings"><hr>
        <div class="muted">Torn API key (Limited access is enough). Stored only in your browser.</div>
        <input id="orb-key" type="password" placeholder="API key">
        <div class="muted" style="margin-top:6px">Or type your job points yourself (used when no key is set):</div>
        <input id="orb-manual" type="number" min="0" placeholder="e.g. 300">
        <div class="row" style="margin-top:6px"><span></span><button id="orb-save">Save</button></div>
      </div>
    </div>`;
  document.body.appendChild(box);

  const tab = document.createElement('div');
  tab.id = 'orb-tab';
  tab.textContent = '\u26FD';
  tab.title = 'Show Oil Rig bank box';
  document.body.appendChild(tab);

  const $ = id => box.querySelector('#' + id);

  // position + hidden state
  const pos = get('pos', { right: 20, top: 120 });
  function place(p) {
    const w = box.offsetWidth || 250, h = box.offsetHeight || 150;
    const left = Math.min(Math.max(0, window.innerWidth - p.right - w), Math.max(0, window.innerWidth - w));
    const top = Math.min(Math.max(0, p.top), Math.max(0, window.innerHeight - h));
    box.style.left = left + 'px';
    box.style.top = top + 'px';
  }
  function setHidden(h) {
    box.style.display = h ? 'none' : 'block';
    tab.style.display = h ? 'block' : 'none';
    set('hidden', h);
    if (!h) place(pos);
  }
  setHidden(!!get('hidden', false));
  window.addEventListener('resize', () => place(pos));

  $('orb-hide').onclick = () => setHidden(true);
  tab.onclick = () => setHidden(false);
  $('orb-gear').onclick = () => {
    const s = $('orb-settings');
    s.style.display = s.style.display === 'block' ? 'none' : 'block';
    place(pos);
  };

  // drag by header (mouse + touch)
  (function drag() {
    const head = $('orb-head');
    let sx, sy, sl, st, on = false;
    const start = e => {
      if (e.target.tagName === 'BUTTON') return;
      const p = e.touches ? e.touches[0] : e;
      on = true; sx = p.clientX; sy = p.clientY; sl = box.offsetLeft; st = box.offsetTop;
      e.preventDefault();
    };
    const move = e => {
      if (!on) return;
      const p = e.touches ? e.touches[0] : e;
      const left = Math.min(Math.max(0, sl + p.clientX - sx), window.innerWidth - box.offsetWidth);
      const top = Math.min(Math.max(0, st + p.clientY - sy), window.innerHeight - box.offsetHeight);
      box.style.left = left + 'px'; box.style.top = top + 'px';
    };
    const end = () => {
      if (!on) return;
      on = false;
      pos.right = window.innerWidth - box.offsetLeft - box.offsetWidth;
      pos.top = box.offsetTop;
      set('pos', pos);
    };
    head.addEventListener('mousedown', start);
    head.addEventListener('touchstart', start, { passive: false });
    document.addEventListener('mousemove', move);
    document.addEventListener('touchmove', move, { passive: true });
    document.addEventListener('mouseup', end);
    document.addEventListener('touchend', end);
  })();

  // -------------------------------------------------------------- rendering
  let bankEndsAt = 0, lastHours = 0;

  function render(points, source) {
    const buys = Math.floor(points / POINTS_PER_PURCHASE);
    const hours = buys * HOURS_PER_PURCHASE;
    lastHours = hours;
    $('orb-points').textContent = points.toLocaleString();
    $('orb-buys').textContent = buys.toLocaleString();
    $('orb-left').textContent = String(points - buys * POINTS_PER_PURCHASE);
    $('orb-time').textContent = buys ? '\u2212 ' + formatHours(hours) : 'Not enough points';
    $('orb-src').textContent = source;
    renderBank();
  }

  function renderBank() {
    const el = $('orb-bank');
    if (!bankEndsAt || bankEndsAt <= Date.now()) { el.innerHTML = ''; return; }
    const leftS = (bankEndsAt - Date.now()) / 1000;
    const afterS = leftS - lastHours * 3600;
    const leftH = Math.ceil(leftS / 3600);
    el.innerHTML =
      '<hr><div class="row"><span>Bank time left</span><span>' + formatSeconds(leftS) + '</span></div>' +
      '<div class="row"><span>After spending</span><b>' + (afterS <= 0 ? 'Done now' : formatSeconds(afterS)) + '</b></div>' +
      (afterS < 0
        ? '<div class="muted">Only ' + plural(leftH, 'purchase') + ' (' + leftH * POINTS_PER_PURCHASE + ' pts) needed to finish.</div>'
        : '');
  }
  setInterval(renderBank, 30 * 1000);

  let refresh = async function (force) {
    $('orb-err').textContent = '';
    const key = get('apiKey', '');
    if (key) {
      $('orb-src').textContent = 'Loading\u2026';
      try {
        const d = await loadFromApi(force);
        bankEndsAt = d.bankEndsAt;
        render(d.points, 'API \u00B7 ' + new Date(d.at).toLocaleTimeString());
        if (!d.foundCompany) $('orb-err').textContent = 'No ' + COMPANY_NAME + ' job points found on your account.';
        return;
      } catch (e) {
        $('orb-err').textContent = e.message;
      }
    }
    const manual = get('manualPoints', null);
    if (manual !== null && manual !== '') { bankEndsAt = 0; render(Number(manual) || 0, 'Manual entry'); return; }
    if (!key) {
      $('orb-src').textContent = 'No data';
      $('orb-err').textContent = 'Click \u2699 to add an API key or type your points.';
    }
  };

  $('orb-key').value = get('apiKey', '');
  const m = get('manualPoints', null);
  if (m !== null) $('orb-manual').value = m;

  $('orb-save').onclick = () => {
    const k = $('orb-key').value.trim();
    if (k !== get('apiKey', '')) set('cache', null);
    set('apiKey', k);
    const mv = $('orb-manual').value.trim();
    set('manualPoints', mv === '' ? null : Math.max(0, Math.floor(Number(mv) || 0)));
    $('orb-settings').style.display = 'none';
    place(pos);
    refresh(true);
  };
  $('orb-refresh').onclick = () => { if (cooldownLeft() <= 0) refresh(true); };

  // Grey out Refresh with a countdown while the cooldown runs.
  function updateRefreshBtn() {
    const btn = $('orb-refresh');
    const hasKey = !!get('apiKey', '');
    const left = hasKey ? cooldownLeft() : 0;
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? 'Refresh (' + Math.ceil(left / 1000) + 's)' : 'Refresh';
    btn.title = left > 0 ? 'Limited to one API call per minute' : '';
  }
  setInterval(updateRefreshBtn, 1000);
  const _refresh = refresh;
  refresh = async f => { try { await _refresh(f); } finally { updateRefreshBtn(); } };

  refresh(false);
})();
