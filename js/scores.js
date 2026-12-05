/* Scores page: lists every finished song of a room, highest score first.
 * Data: rooms/{CODE}/scores/{id} = {score, title, singer, at} (written by the TV). */
(function () {
  'use strict';
  var S = window.KaraokeSync;
  var $ = function (id) { return document.getElementById(id); };
  var esc = S.escapeHtml;

  var code = S.cleanCode(new URLSearchParams(location.search).get('room') || localStorage.getItem('karaoke-remote-room') || localStorage.getItem('karaoke-tv-room'));
  if (!S.isValidCode(code)) {
    $('roomForm').style.display = 'flex';
    $('list').innerHTML = '<li class="empty">Enter your room code to see its scores.</li>';
    $('roomInput').addEventListener('input', function (e) { e.target.value = S.cleanCode(e.target.value); });
    $('roomForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var c = S.cleanCode($('roomInput').value);
      if (S.isValidCode(c)) location.search = '?room=' + c;
    });
    return;
  }
  $('back').href = 'remote?room=' + code;
  $('sub').firstChild.textContent = 'Room ' + code + ' · highest score first. ';

  function fmt(t) {
    var d = new Date(t);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' +
      d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  S.connect(code).on(function (room) {
    var all = room.scores || {};
    var rows = Object.keys(all).map(function (k) { return all[k]; })
      .filter(function (r) { return r && typeof r.score === 'number'; })
      .sort(function (a, b) { return (b.score - a.score) || (b.at - a.at); }); // ties: newest first
    if (!rows.length) { $('list').innerHTML = '<li class="empty">No scores yet. Finish a song on the TV and it shows up here.</li>'; return; }
    $('list').innerHTML = rows.map(function (r, i) {
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
      return '<li><span class="rank">' + medal + '</span><span class="num">' + r.score + '</span>' +
        '<div class="info"><p class="title">' + esc(r.title || '(untitled song)') + '</p>' +
        '<p class="meta"><span class="who">🎤 ' + esc(r.singer || 'Unknown singer') + '</span> · ' + esc(fmt(r.at)) + '</p></div></li>';
    }).join('');
  });
})();
