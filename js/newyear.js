/* One-night New Year countdown for the TV page.
 * - Small button in the side panel (only shown in the ~24 hours around New Year).
 * - Click / OK opens a full-screen countdown. Paste a YouTube link there for background music.
 * - At midnight: "HAPPY NEW YEAR" + fireworks + the score fanfare.
 * Test it any time with  tv?room=CODE&nytest=20  (counts down from 20 seconds).
 * The music link is remembered on this device; ?nymusic=<link> also works. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var now = new Date();
  var test = parseInt(params.get('nytest'), 10);
  var target;
  if (test > 0) target = Date.now() + test * 1000;
  else if (now.getMonth() === 0 && now.getDate() === 1 && now.getHours() < 6) target = new Date(now.getFullYear(), 0, 1).getTime(); // just after midnight
  else target = new Date(now.getFullYear() + 1, 0, 1).getTime();
  var year = test > 0 ? now.getFullYear() + 1 : new Date(target).getFullYear();
  var SHOW_FROM = target - 24 * 3600 * 1000, SHOW_UNTIL = target + 6 * 3600 * 1000; // "just for tonight"

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? pad(h) + ':' : '') + pad(m) + ':' + pad(s % 60);
  }

  var open = false, celebrated = false, wasPlaying = false;

  function tick() {
    var left = target - Date.now(), t = Date.now();
    $('nyBtn').classList.toggle('hidden', !(t >= SHOW_FROM && t <= SHOW_UNTIL));
    if (left > 0) {
      var txt = fmt(left);
      $('nyMini').textContent = txt;
      if (open) {
        $('nyLabel').textContent = 'Countdown to ' + year;
        $('nyTime').classList.remove('big-msg');
        $('nyTime').textContent = left <= 10000 ? Math.ceil(left / 1000) : txt;
        $('nySub').textContent = '';
      }
    } else {
      $('nyMini').textContent = '🎉 Happy New Year!';
      // midnight: open the celebration by itself, even if nobody had the countdown open
      if (!open && !celebrated && -left < 10 * 60 * 1000) openNy();
      if (open) showHny();
    }
  }
  function showHny() {
    $('nyLabel').textContent = '🎆 🎇 🎆';
    $('nyTime').classList.add('big-msg');
    $('nyTime').textContent = 'HAPPY NEW YEAR ' + year + '!';
    $('nySub').textContent = 'Cheers to everyone singing tonight 🥂';
    if (!celebrated) {
      celebrated = true;
      if (window.KaraokeSfx) window.KaraokeSfx.celebrate(100, 0.8);
      fireworks();
    }
  }

  // ----- fireworks (simple canvas particles) -----
  var fxOn = false;
  function fireworks() {
    var c = $('nyFx'), g = c.getContext('2d'), ps = [];
    c.width = innerWidth; c.height = innerHeight;
    fxOn = true;
    var barrage = 0;
    function burst() {
      var x = Math.random() * c.width, y = Math.random() * c.height * 0.6, hue = Math.random() * 360;
      for (var i = 0; i < 90; i++) {
        var a = Math.random() * 6.283, v = 1 + Math.random() * 5;
        ps.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 60 + Math.random() * 30, hue: hue });
      }
    }
    (function frame() {
      if (!fxOn || !open) { fxOn = false; g.clearRect(0, 0, c.width, c.height); return; }
      g.fillStyle = 'rgba(13,11,26,0.2)'; g.fillRect(0, 0, c.width, c.height);
      if (barrage < 8 && ++barrage % 6 === 0) burst(); // opening barrage
      if (Math.random() < 0.12) burst();
      ps = ps.filter(function (p) { return p.life > 0; });
      ps.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life--;
        g.fillStyle = 'hsla(' + p.hue + ',100%,60%,' + Math.min(1, p.life / 40) + ')';
        g.fillRect(p.x, p.y, 3, 3);
      });
      requestAnimationFrame(frame);
    })();
  }

  // ----- background music (second YouTube player inside the overlay) -----
  var musicPlayer = null;
  // Accepts: one video link, SEVERAL video links (any separator), or a playlist link (list=...).
  function parseMusic(text) {
    text = (text || '').trim();
    var pl = text.match(/[?&]list=([\w-]{10,})/);
    if (pl && !/[?&]v=[\w-]{11}.*[?&]v=/.test(text)) return { list: pl[1] };
    var ids = [], re = /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/g, m;
    while ((m = re.exec(text))) if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
    if (!ids.length && /^[\w-]{11}$/.test(text)) ids.push(text);
    return ids.length ? { ids: ids } : null;
  }
  function playMusic(mu) {
    if (!mu) return;
    $('nyBox').style.display = 'block';
    if (!(window.YT && window.YT.Player)) { $('nySub').textContent = 'YouTube is still loading… try Play again in a moment.'; return; }
    if (musicPlayer && musicPlayer.loadPlaylist) {
      musicPlayer.loadPlaylist(mu.list ? { listType: 'playlist', list: mu.list } : mu.ids);
      musicPlayer.setLoop(true);
      return;
    }
    var vars = { autoplay: 1, controls: 1, rel: 0, playsinline: 1, loop: 1 };
    var opts = { width: '100%', height: '100%', playerVars: vars,
      events: { onError: function () { $('nySub').textContent = "Can't play one of those videos here. It will skip to the next."; } } };
    if (mu.list) { vars.listType = 'playlist'; vars.list = mu.list; }
    else { opts.videoId = mu.ids[0]; vars.playlist = mu.ids.join(','); }
    musicPlayer = new window.YT.Player('nyPlayer', opts);
  }
  function stopMusic() { if (musicPlayer && musicPlayer.stopVideo) musicPlayer.stopVideo(); }

  // ----- open / close -----
  function openNy() {
    open = true; window.KaraokeNyOpen = true;
    $('ny').classList.remove('hidden');
    if (window.KaraokeTvHooks) window.KaraokeTvHooks.pause();
    var el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) { try { el.requestFullscreen().catch(function () {}); } catch (e) {} }
    var saved = localStorage.getItem('karaoke-ny-music') || '';
    $('nyLink').value = saved;
    tick();
    if (saved) playMusic(parseMusic(saved));
    if (target - Date.now() <= 0 && celebrated) fireworks();
  }
  function closeNy() {
    open = false; window.KaraokeNyOpen = false;
    $('ny').classList.add('hidden');
    stopMusic();
    if (window.KaraokeTvHooks) window.KaraokeTvHooks.resume();
  }
  $('nyBtn').addEventListener('click', openNy);
  $('nyClose').addEventListener('click', closeNy);
  document.addEventListener('keydown', function (e) {
    if (open && e.key === 'Escape') { e.stopImmediatePropagation(); closeNy(); }
  }, true);
  $('nyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var mu = parseMusic($('nyLink').value);
    if (!mu) { $('nySub').textContent = "That doesn't look like a YouTube link."; return; }
    localStorage.setItem('karaoke-ny-music', $('nyLink').value.trim());
    $('nySub').textContent = mu.list ? 'Playing your playlist' : 'Playing ' + mu.ids.length + ' song' + (mu.ids.length > 1 ? 's' : '');
    playMusic(mu);
  });
  $('nyStop').addEventListener('click', stopMusic);
  if (params.get('nymusic')) localStorage.setItem('karaoke-ny-music', params.get('nymusic'));

  setInterval(tick, 250);
  tick();
})();
