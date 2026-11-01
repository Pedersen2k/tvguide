(function () {
  'use strict';
  var TZ = 'Europe/Oslo';
  var app = document.getElementById('app');
  var guide = window.GUIDE || null;
  var football = window.FOOTBALL || null;
  var lastKey = '';
  var slotChoice = null;
  var dayChoice = 0; // 0 = i dag, 1 = i morgen
  var kanEdit = false; // valgmodus for kanaler under Hele dagen

  /* ---------- tid ---------- */
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function parts(sec) {
    var p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(sec * 1000)).forEach(function (x) { p[x.type] = parseInt(x.value, 10); });
    return p;
  }
  // Sekunder for et klokkeslett (Oslo-tid) på samme dato som `sec`.
  function osloAt(sec, hh, mm) {
    var p = parts(sec);
    var guess = Date.UTC(p.year, p.month - 1, p.day, hh, mm) / 1000;
    var g = parts(guess), back = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) / 1000;
    return guess - (back - guess);
  }
  function hhmm(sec) {
    var p = parts(sec);
    return pad(p.hour) + '.' + pad(p.minute);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(sec) {
    return new Date(sec * 1000).toLocaleDateString('nb-NO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- data ---------- */
  function at(ch, t) {
    var l = ch.programs;
    for (var i = 0; i < l.length; i++) if (l[i][0] <= t && t < l[i][1]) return { p: l[i], next: l[i + 1] || null };
    return null;
  }
  function findChannel(id) {
    return guide.channels.filter(function (c) { return c.id === id; })[0] || guide.channels[0];
  }

  /* ---------- visninger ---------- */
  function topbar(t) {
    return '<div class="top"><div class="clock">' + hhmm(t) + '</div><div class="date">' + esc(dateText(t)) + '</div></div>';
  }
  function rowHtml(ch, hit, opts) {
    var tag = ch.demo ? '<em>eksempel</em>' : '';
    var head = '<div class="ch">' + esc(ch.name) + tag + '</div>';
    if (!hit) {
      return '<a class="row empty" style="--c:' + ch.color + '" href="#kanal-' + ch.id + '" role="button">' + head +
        '<div class="now">Programoversikten er ikke tilgjengelig akkurat nå</div></a>';
    }
    var p = hit.p, h = head + '<div class="now">' + esc(p[2]) + '</div><div class="t">' + hhmm(p[0]) + ' – ' + hhmm(p[1]) + '</div>';
    if (opts.progress) {
      var pct = Math.max(2, Math.min(100, Math.round((opts.t - p[0]) / (p[1] - p[0]) * 100)));
      h += '<div class="bar" role="img" aria-label="' + pct + ' prosent ferdig"><i style="width:' + pct + '%"></i></div>';
    }
    if (opts.next && hit.next) h += '<div class="next"><b>' + hhmm(hit.next[0]) + '</b> ' + esc(hit.next[2]) + '</div>';
    return '<a class="row" style="--c:' + ch.color + '" href="#kanal-' + ch.id + '" role="button">' + h + '</a>';
  }
  function demoNote() {
    return guide.channels.some(function (c) { return c.demo; }) ? '<p class="note">Kanaler merket «eksempel» viser oppdiktede programmer.</p>' : '';
  }

  // Forsiden viser alltid hva som går nå. Kveldsvalget ligger under «Se senere i kveld».
  function viewHome(t) {
    var rows = guide.channels.map(function (c) {
      return rowHtml(c, at(c, t), { progress: true, next: true, t: t });
    }).join('');
    return topbar(t) +
      '<div class="head">Nå på tv</div>' +
      '<div class="rows">' + rows + '</div>' +
      '<div class="actions">' +
      '<a class="btn solid" href="#tid" role="button" style="text-align:center;display:block">Se senere i kveld</a></div>' + demoNote();
  }

  function viewTime(t) {
    var slots = [['na', 'Nå'], ['19.00', '19.00'], ['20.00', '20.00'], ['21.00', '21.00'], ['22.00', '22.00'], ['23.00', '23.00']];
    var choice = slotChoice || (parts(t).hour < 20 ? '20.00' : 'na');
    var target = choice === 'na' ? t : osloAt(t, parseInt(choice, 10), 0);
    var chips = slots.map(function (s) {
      return '<button type="button" data-slot="' + s[0] + '" aria-pressed="' + (s[0] === choice) + '">' + s[1] + '</button>';
    }).join('');
    var rows = guide.channels.map(function (c) { return rowHtml(c, at(c, target), {}); }).join('');
    return '<a class="back" href="#hjem" role="button">‹ Tilbake</a>' + topbar(t) +
      '<div class="chips" id="chips" role="group" aria-label="Velg klokkeslett">' + chips + '</div>' +
      '<div class="head">' + (choice === 'na' ? 'Nå, kl. ' + hhmm(t) : 'Kl. ' + choice) + '</div>' +
      '<div class="rows">' + rows + '</div>' + demoNote();
  }

  function viewChannel(t, id) {
    var ch = findChannel(id);
    var from = osloAt(t, 18, 0), main = osloAt(t, 20, 0);
    if (parts(t).hour < 5) { from -= 86400; main -= 86400; }
    var list = ch.programs.filter(function (p) { return p[1] > from && p[0] < from + 7 * 3600; });
    var tabs = guide.channels.map(function (c) {
      return '<button type="button" data-ch="' + c.id + '" style="--c:' + c.color + '" aria-pressed="' + (c.id === ch.id) + '">' + esc(c.name) + '</button>';
    }).join('');
    var body = list.length ? list.map(function (p) {
      var cls = 'ev' + (p[0] <= main && main < p[1] ? ' main' : '') + (p[0] <= t && t < p[1] ? ' on' : '');
      var tag = (p[0] <= t && t < p[1]) ? '<small>Går nå</small>' : '';
      return '<div class="' + cls + '"><b>' + hhmm(p[0]) + '</b><span>' + esc(p[2]) + tag + '</span></div>';
    }).join('') : '<div class="ev one"><span>Programoversikten for denne kanalen er ikke tilgjengelig akkurat nå.</span></div>';
    return '<a class="back" href="#hjem" role="button">‹ Tilbake</a>' + topbar(t) +
      '<div class="tabs" id="tabs" role="group" aria-label="Velg kanal">' + tabs + '</div>' +
      '<div class="head">I kveld på ' + esc(ch.name) + '</div><div class="eve">' + body + '</div>' + demoNote();
  }

  /* ---------- hele dagen ---------- */
  // Valgte kanaler i «Hele dagen». Null betyr alle.
  function chanSel() {
    try { var v = JSON.parse(localStorage.getItem('tvguide-kanaler')); return Array.isArray(v) ? v : null; } catch (e) { return null; }
  }
  function setChanSel(list) {
    try { if (list) localStorage.setItem('tvguide-kanaler', JSON.stringify(list)); else localStorage.removeItem('tvguide-kanaler'); } catch (e) {}
  }
  // Alle programmer for valgt dag, per kanal. Programmene er hentet for i går, i dag og i morgen.
  function viewDay(t) {
    var sel = chanSel();
    var shown = guide.channels.filter(function (c) { return !sel || sel.indexOf(c.id) >= 0; });
    // Vanlig visning: et klikk på kanalen åpner hele dagen for den. Valgmodus: knappene slår kanaler av og på.
    var kanaler = guide.channels.map(function (c) {
      var on = !sel || sel.indexOf(c.id) >= 0;
      if (!kanEdit) return '<a href="#dag-' + c.id + '" style="--c:' + c.color + '">' + esc(c.name) + '</a>';
      return '<button type="button" data-kan="' + c.id + '" aria-pressed="' + on + '" style="--c:' + c.color + '">' + esc(c.name) + '</button>';
    }).join('');
    var from = osloAt(t + dayChoice * 86400, 0, 0), to = osloAt(t + (dayChoice + 1) * 86400, 0, 0);
    var chips = dayChips();
    var sections = shown.map(function (c) {
      return '<a class="head chan" style="--c:' + c.color + '" href="#dag-' + c.id + '">' + esc(c.name) + ' ›</a>' +
        '<div class="eve">' + dayItems(c, t) + '</div>';
    }).join('');
    return topbar(t) + '<div class="head">Hele dagen</div>' +
      '<div class="chips chips2" role="group" aria-label="Velg dag">' + chips + '</div>' +
      '<button type="button" class="kanedit" data-kanedit aria-pressed="' + kanEdit + '">' + (kanEdit ? 'Ferdig med å velge' : 'Velg kanaler') + '</button>' +
      '<div class="tabs kanaler" role="group" aria-label="Kanaler">' + kanaler + '</div>' +
      '<p class="note">' + esc(dateText(t + dayChoice * 86400)) + '</p>' +
      (shown.length ? sections : '<div class="ev one"><span>Velg minst én kanal over.</span></div>') + demoNote();
  }

  // Dagvalg: i dag og i morgen (programmene finnes ikke for flere dager).
  function dayChips() {
    return [[0, 'I dag'], [1, 'I morgen']].map(function (d) {
      return '<button type="button" data-day="' + d[0] + '" aria-pressed="' + (d[0] === dayChoice) + '">' + d[1] + '</button>';
    }).join('');
  }
  function dayItems(c, t) {
    var from = osloAt(t + dayChoice * 86400, 0, 0), to = osloAt(t + (dayChoice + 1) * 86400, 0, 0);
    var list = c.programs.filter(function (p) { return p[0] >= from && p[0] < to; });
    if (!list.length) return '<div class="ev one"><span>Ingen programmer lagt inn for denne dagen.</span></div>';
    return list.map(function (p) {
      var on = dayChoice === 0 && p[0] <= t && t < p[1];
      return '<div class="ev' + (on ? ' on' : '') + '"><b>' + hhmm(p[0]) + '</b><span>' + esc(p[2]) +
        (on ? '<small>Går nå</small>' : '') + '</span></div>';
    }).join('');
  }
  // Hele dagen for én kanal.
  function viewDayChannel(t, id) {
    var ch = findChannel(id);
    return '<a class="back" href="#dag" role="button">‹ Alle kanaler</a>' + topbar(t) +
      '<div class="head chan" style="--c:' + ch.color + '">' + esc(ch.name) + '</div>' +
      '<div class="chips chips2" role="group" aria-label="Velg dag">' + dayChips() + '</div>' +
      '<p class="note">' + esc(dateText(t + dayChoice * 86400)) + '</p>' +
      '<div class="eve">' + dayItems(ch, t) + '</div>' + demoNote();
  }

  /* ---------- fotball ---------- */
  // Kamper de neste tre dagene for én liga. Pågående kamp markeres.
  // Lagene i en liga, hentet fra kampene («Hjemmelag – Bortelag»).
  function teamsOf(lg) {
    var seen = {};
    lg.matches.forEach(function (m) { m[2].split(' – ').forEach(function (n) { seen[n.trim()] = true; }); });
    return Object.keys(seen).sort(function (a, b) { return a.localeCompare(b, 'nb'); });
  }
  function getFav(lid) {
    try { return localStorage.getItem('tvguide-fav-' + lid) || ''; } catch (e) { return ''; }
  }
  function setFav(lid, name) {
    try { if (name) localStorage.setItem('tvguide-fav-' + lid, name); else localStorage.removeItem('tvguide-fav-' + lid); } catch (e) {}
  }
  function viewFootball(t, lid) {
    var lg = football && football.leagues ? football.leagues.filter(function (l) { return l.id === lid; })[0] : null;
    var title = lid === 'en' ? 'Engelsk fotball' : 'Norsk fotball';
    var fav = lg ? getFav(lid) : '';
    var list = lg ? lg.matches.filter(function (m) {
      return m[1] > t && m[0] < t + 3 * 86400 && (!fav || m[2].split(' – ').indexOf(fav) >= 0);
    }) : [];
    var pick = lg ? '<label class="pick"><span>Mitt lag</span><select id="favLag" data-lid="' + lid + '"><option value="">Alle kamper</option>' +
      teamsOf(lg).map(function (n) { return '<option value="' + esc(n) + '"' + (n === fav ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
      '</select></label>' : '';
    var empty = !lg ? 'Kampprogrammet er ikke lagt inn ennå.' : fav ? 'Ingen kamper for ' + fav + ' de neste tre dagene.' : 'Ingen kamper de neste tre dagene.';
    var body = '<div class="ev one"><span>' + empty + '</span></div>';
    if (list.length) {
      var day = '';
      body = list.map(function (m) {
        var live = m[0] <= t && t < m[1];
        var head = dateText(m[0]) !== day ? (day = dateText(m[0]), '<div class="day">' + esc(day) + '</div>') : '';
        return head + '<div class="ev' + (live ? ' on' : '') + '"><b>' + hhmm(m[0]) + '</b><span>' + esc(m[2]) +
          '<small>' + (live ? 'Pågår nå · ' : '') + esc(m[3] || '') + '</small></span></div>';
      }).join('');
    }
    return topbar(t) + '<div class="head">' + esc(title) + (lg && lg.name ? ' · ' + esc(lg.name) : '') + '</div>' + pick +
      '<div class="eve">' + body + '</div>';
  }

  /* ---------- ruting og tegning ---------- */
  function setMenu(h) {
    var section = h === 'fotball-no' || h === 'fotball-en' ? h : (h === 'dag' || h.indexOf('dag-') === 0) ? 'dag' : 'hjem';
    document.querySelectorAll('#menu a').forEach(function (a) {
      if (a.dataset.nav === section) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function render(force) {
    if (!guide) return;
    var t = nowSec(), h = location.hash.replace('#', '') || 'hjem';
    var key = h + '|' + hhmm(t) + '|' + slotChoice + '|' + dayChoice + '|' + guide.updated + '|' + (football ? football.updated : 0);
    if (!force && key === lastKey) return;
    lastKey = key;
    var html;
    if (h === 'tid') html = viewTime(t);
    else if (h.indexOf('kanal-') === 0) html = viewChannel(t, h.slice(6));
    else if (h === 'dag') html = viewDay(t);
    else if (h.indexOf('dag-') === 0) html = viewDayChannel(t, h.slice(4));
    else if (h === 'fotball-no' || h === 'fotball-en') html = viewFootball(t, h.slice(8));
    else html = viewHome(t);
    setMenu(h);
    app.innerHTML = html;
  }

  app.addEventListener('change', function (e) {
    if (e.target.id === 'favLag') { setFav(e.target.dataset.lid, e.target.value); render(true); }
  });
  app.addEventListener('click', function (e) {
    if (e.target.closest('[data-kanedit]')) { kanEdit = !kanEdit; render(true); return; }
    var kan = e.target.closest('[data-kan]');
    if (kan) {
      var sel = chanSel() || guide.channels.map(function (c) { return c.id; });
      var id = kan.dataset.kan;
      sel = sel.indexOf(id) >= 0 ? sel.filter(function (x) { return x !== id; }) : guide.channels.map(function (c) { return c.id; }).filter(function (x) { return sel.indexOf(x) >= 0 || x === id; });
      setChanSel(sel.length === guide.channels.length ? null : sel);
      render(true); return;
    }
    var day = e.target.closest('[data-day]');
    if (day) { dayChoice = parseInt(day.dataset.day, 10); render(true); return; }
    var chip = e.target.closest('[data-slot]');
    if (chip) { slotChoice = chip.dataset.slot; render(true); return; }
    var tab = e.target.closest('[data-ch]');
    if (tab) { location.hash = 'kanal-' + tab.dataset.ch; }
  });
  window.addEventListener('hashchange', function () { render(true); window.scrollTo(0, 0); });

  /* ---------- tekststørrelse ---------- */
  function setSize(s) {
    document.documentElement.dataset.size = s;
    document.querySelectorAll('.sizes button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.size === String(s))); });
    try { localStorage.setItem('tvguide-size', s); } catch (e) {}
  }
  var saved = '2';
  try { saved = localStorage.getItem('tvguide-size') || '2'; } catch (e) {}
  setSize(saved);
  document.querySelector('.sizes').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (b) setSize(b.dataset.size);
  });

  /* ---------- last data ---------- */
  function loadFootball() {
    if (window.FOOTBALL) { football = window.FOOTBALL; return Promise.resolve(); }
    return fetch('data/football.json?v=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (f) { football = f; })
      .catch(function () { /* fotball er valgfritt: TV-guiden vises uansett */ });
  }
  function load() {
    if (window.GUIDE) { guide = window.GUIDE; loadFootball().then(function () { render(true); }); return; }
    fetch('data/guide.json?v=' + Math.floor(Date.now() / 600000), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (g) { guide = g; return loadFootball(); })
      .then(function () { render(true); })
      .catch(function () {
        if (!guide) app.innerHTML = '<div class="top"><div class="clock">Tv-guide</div></div><p>Fikk ikke hentet programmene. Sjekk nettforbindelsen og prøv igjen om litt.</p>';
      });
  }
  load();
  setInterval(function () { render(false); }, 15000);
  setInterval(load, 30 * 60 * 1000);
})();
