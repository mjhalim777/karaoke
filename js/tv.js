/* TV page: plays the shared queue and advances automatically. */
(function () {
  'use strict';
  var S = window.KaraokeSync;
  var $ = function (id) { return document.getElementById(id); };

  // ----- room code (kept across refreshes) -----
  var params = new URLSearchParams(location.search);
  var code = S.cleanCode(params.get('room') || localStorage.getItem('karaoke-tv-room'));
  if (!S.isValidCode(code)) code = S.makeRoomCode();
  localStorage.setItem('karaoke-tv-room', code);

  var joinUrl = new URL('remote?room=' + code, location.href).href;
  ['startCode', 'idleCode', 'sideCode'].forEach(function (id) { $(id).textContent = code; });
  $('joinUrl').textContent = joinUrl.replace(/^https?:\/\//, '');

  function drawQr(el, size) {
    if (!window.QRCode) { el.textContent = ''; return; }
    el.innerHTML = '';
    // draw large and sharp; level L = fewer, bigger squares, easier for older phone cameras to read off a TV
    new window.QRCode(el, { text: joinUrl, width: 512, height: 512, colorDark: '#000000', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.L });
  }

  $('newRoomLink').addEventListener('click', function (e) {
    e.preventDefault();
    localStorage.removeItem('karaoke-tv-room');
    location.href = location.pathname; // drop ?room=
  });

  var room = S.connect(code);
  S.trackOnline('tv');
  S.touchRoom(code);
  if (room.mode === 'demo') {
    $('modeNote').textContent = 'Demo mode: Firebase is not set up, so only tabs in this browser can join.';
    $('modeNote').classList.remove('hidden');
  }

  // ----- state -----
  var data = {};
  var started = false;
  var player = null, playerReady = false;
  var loadedKey = null;        // key of the song loaded in the player
  var advancingFrom;           // key we asked to move past (undefined = not advancing)
  var appliedPaused = false;

  // ----- queue control (only the TV moves songs from queue to "current") -----
  function advance(reason) {
    if (scoring) { scoring = false; clearTimeout(scoreTimer); $('score').classList.add('hidden'); } // e.g. skipped from a phone during the score
    var fromKey = data.current ? data.current.key : null;
    if (advancingFrom !== undefined && advancingFrom === fromKey) return; // already on it
    advancingFrom = fromKey;
    var next = S.sortedQueue(data)[0];
    var updates = { skip: null, paused: false };
    if (next) {
      S.touchRoom(code);
      updates.current = {
        key: next.key, videoId: next.videoId, title: next.title || '',
        singer: next.singer || '', startedAt: Date.now()
      };
      updates['queue/' + next.key] = null;
    } else {
      updates.current = null;
    }
    room.update(updates);
  }

  function render() {
    var cur = data.current;
    var queue = S.sortedQueue(data);

    $('nowTitle').textContent = cur ? (cur.title || 'Loading…') : 'Nothing playing';
    $('nowSinger').textContent = cur && cur.singer ? '🎤 ' + cur.singer : '';

    $('nextCount').textContent = queue.length ? '(' + queue.length + ')' : '';
    var list = $('nextList');
    if (!queue.length) {
      list.innerHTML = '<li class="empty">Queue is empty — add songs from your phone</li>';
    } else {
      list.innerHTML = queue.slice(0, 6).map(function (q) {
        return '<li><span class="t">' + S.escapeHtml(q.title || q.videoId) + '</span>' +
          (q.singer ? '<span class="s">🎤 ' + S.escapeHtml(q.singer) + '</span>' : '') + '</li>';
      }).join('') + (queue.length > 6 ? '<li class="more">+ ' + (queue.length - 6) + ' more</li>' : '');
    }

    $('idle').classList.toggle('hidden', !!cur);
    $('playerWrap').classList.toggle('hidden', !cur);
    $('pausedBadge').classList.toggle('hidden', !(cur && data.paused));
    $('pauseBtn').textContent = data.paused ? '▶ Play' : '⏸ Pause';
  }

  function sync() {
    render();
    if (!started) return;
    var cur = data.current;

    // a new "current" arrived -> we're no longer mid-advance
    if ((cur ? cur.key : null) !== advancingFrom) advancingFrom = undefined;

    // idle and songs waiting -> start the next one
    if (!cur && S.sortedQueue(data).length) { advance('idle'); return; }

    // phone asked to skip the song that is playing now
    if (cur && data.skip && data.skip.target === cur.key) { advance('skip'); return; }
    if (data.skip && (!cur || data.skip.target !== cur.key)) room.set('skip', null); // stale request

    if (!playerReady) return;

    if (cur && cur.key !== loadedKey) {
      loadedKey = cur.key;
      appliedPaused = false;
      player.loadVideoById(cur.videoId);
      ensurePlaying(cur.key);
    } else if (!cur && loadedKey) {
      loadedKey = null;
      player.stopVideo();
    }

    if (cur && !!data.paused !== appliedPaused) {
      appliedPaused = !!data.paused;
      if (appliedPaused) player.pauseVideo(); else player.playVideo();
    }
  }

  var announced = false;
  room.on(function (val) {
    data = val || {};
    if (!announced) { announced = true; if (!data.createdAt) room.set('createdAt', Date.now()); }
    sync();
  });

  // ----- YouTube player -----
  window.onYouTubeIframeAPIReady = function () {
    player = new window.YT.Player('player', {
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, fs: 0 },
      events: {
        onReady: function () { playerReady = true; sync(); },
        onStateChange: function (e) {
          if (e.data === window.YT.PlayerState.ENDED) showScore();
          if (e.data === window.YT.PlayerState.PLAYING) {
            hidePrompt(); // it started after all
            if (player.isMuted && player.isMuted()) player.unMute();
            fillTitle();
          }
        },
        onError: function () {
          toast("Can't play this video here — skipping…");
          var key = loadedKey;
          setTimeout(function () { if (data.current && data.current.key === key) advance('error'); }, 2500);
        }
      }
    });
  };

  // used by js/newyear.js: pause the song while the New Year screen is open, resume when it closes
  window.KaraokeTvHooks = {
    isPlaying: function () { return !!(playerReady && data.current); },
    pause: function () { if (playerReady && data.current) player.pauseVideo(); },
    resume: function () { if (playerReady && data.current && !data.paused) player.playVideo(); }
  };

  // Browsers may block autoplay with sound until someone taps the page once.
  // We never mute: if the song can't start with sound, we wait and ask for one tap/OK, then play it with sound.
  // After that first tap the browser allows sound for the rest of the night.
  var needsUnmute = false;
  // Slow TV boxes can take several seconds to start a video, so don't ask for a tap too early:
  // nudge the player a few times first, and only ask if it still isn't playing after ~8 seconds.
  var ensureTimers = [];
  function isRunning() {
    var st = player.getPlayerState();
    return st === window.YT.PlayerState.PLAYING || st === window.YT.PlayerState.BUFFERING;
  }
  function ensurePlaying(key) {
    ensureTimers.forEach(clearTimeout);
    ensureTimers = [];
    function stillThisSong() { return player && data.current && data.current.key === key && !data.paused; }
    [2000, 4000, 6000].forEach(function (ms) {
      ensureTimers.push(setTimeout(function () {
        if (stillThisSong() && !isRunning()) player.playVideo();
      }, ms));
    });
    ensureTimers.push(setTimeout(function () {
      if (!stillThisSong() || isRunning()) return;
      needsUnmute = true;
      $('unmute').classList.remove('hidden');
    }, 8000));
  }
  function hidePrompt() {
    needsUnmute = false;
    $('unmute').classList.add('hidden');
  }
  function unmute() {
    if (!needsUnmute || !player) return;
    needsUnmute = false;
    player.unMute();
    player.setVolume(100);
    player.playVideo();
    $('unmute').classList.add('hidden');
  }
  document.addEventListener('click', unmute, true);
  document.addEventListener('keydown', unmute, true);
  document.addEventListener('touchstart', unmute, true);

  // ----- score pop-up: a random 60–100 after each finished song, then the next song starts -----
  var scoring = false;
  var scoreTimer = null;
  function scoreMessage(n) {
    if (n >= 98) return '🏆 PERFECT! Superstar!';
    if (n >= 90) return '🌟 Amazing!';
    if (n >= 80) return '👏 Great job!';
    if (n >= 70) return '🙂 Nice one!';
    return '😅 Keep practicing!';
  }
  function showScore() {
    var cur = data.current;
    if (!cur || scoring) return;
    var st = data.settings || {};
    if (st.score === false) { advance('ended'); return; } // score turned off from a phone
    scoring = true;
    // 60..100, derived from the song's key so two TV screens on one room show the same score
    var h = 0, ks = String(cur.key || Math.random());
    for (var i = 0; i < ks.length; i++) h = (h * 31 + ks.charCodeAt(i)) >>> 0;
    var finalScore = 60 + (h % 41);
    // save it in the room so scores.html can list it (deleted with the room, like the queue)
    room.set('scores/' + (cur.key || Date.now()), { score: finalScore, title: cur.title || '', singer: cur.singer || '', at: Date.now() });
    $('scoreWho').textContent = (cur.singer ? cur.singer + ' · ' : '') + (cur.title || '');
    $('scoreMsg').textContent = '';
    $('score').classList.remove('hidden');
    if (window.KaraokeSfx && st.scoreSound !== false) window.KaraokeSfx.celebrate(finalScore, 0.8);
    // count up for drama
    var shown = 0;
    var tick = setInterval(function () {
      shown = Math.min(finalScore, shown + Math.ceil((finalScore - shown) / 6) || 1);
      $('scoreNum').textContent = shown;
      if (shown >= finalScore) {
        clearInterval(tick);
        $('scoreMsg').textContent = scoreMessage(finalScore);
      }
    }, 60);
    scoreTimer = setTimeout(closeScore, 7000);
  }
  function closeScore() {
    if (!scoring) return;
    scoring = false;
    clearTimeout(scoreTimer);
    $('score').classList.add('hidden');
    advance('ended');
  }
  $('score').addEventListener('click', closeScore);
  document.addEventListener('keydown', function (e) {
    if (scoring && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); e.stopImmediatePropagation(); closeScore(); }
  }, true);

  // ----- progress bar (display only) -----
  setInterval(function () {
    var show = !!(playerReady && data.current && player.getDuration && player.getDuration() > 0);
    $('seek').classList.toggle('hidden', !show);
    if (!show) { $('seekFill').style.width = '0'; return; }
    var pct = Math.min(100, player.getCurrentTime() / player.getDuration() * 100);
    $('seekFill').style.width = pct + '%';
  }, 500);

  // pasted links may have no title yet: take it from the player
  function fillTitle() {
    var cur = data.current;
    if (!cur || cur.title || !player.getVideoData) return;
    var t = player.getVideoData().title;
    if (t) room.set('current/title', t);
  }

  function loadYouTubeApi() {
    var s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  }

  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 3000);
  }

  // ----- start (user gesture: needed for sound + fullscreen) -----
  function start() {
    if (started) return;
    started = true;
    var el = document.documentElement;
    var fs = el.requestFullscreen || el.webkitRequestFullscreen;
    if (fs) { try { var p = fs.call(el); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    $('start').classList.add('hidden');
    $('app').classList.remove('hidden');
    drawQr($('qrBig'), 320);
    drawQr($('qrSmall'), 140);
    loadYouTubeApi();
    sync();
    $('skipBtn').focus();
  }
  $('startBtn').addEventListener('click', start);
  start(); // don't wait for a click: songs added from a phone play right away

  // ----- TV controls -----
  $('skipBtn').addEventListener('click', function () { if (data.current) advance('tv-skip'); });
  $('pauseBtn').addEventListener('click', function () { if (data.current) room.set('paused', !data.paused); });

  document.addEventListener('keydown', function (e) {
    if (!started) return;
    var k = e.key;
    if (k === 'MediaPlayPause' || k === ' ' && document.activeElement === document.body) {
      e.preventDefault(); $('pauseBtn').click();
    } else if (k === 'MediaTrackNext') {
      $('skipBtn').click();
    } else if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      // move focus between the two big buttons with the remote's arrows
      e.preventDefault();
      ($('pauseBtn') === document.activeElement ? $('skipBtn') : $('pauseBtn')).focus();
    }
  });
})();
