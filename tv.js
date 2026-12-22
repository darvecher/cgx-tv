// CGX Check. No external dependencies, network calls or persistent storage.
// Conservative syntax for Tizen 5.5. Do not log URLs, user input or raw errors.
(function () {
  'use strict';
  var version = '0.1.2';
  var demo = (location.protocol === 'file:' || location.hostname === '127.0.0.1') && /\/demo\.html$/i.test(location.pathname);
  if (window !== window.top || (!demo && location.origin !== 'https://web.cgx.tv')) return;
  if (window.__cgxCheck) return;
  var start = Date.now(), events = [], issues = [], formats = {}, players = {};
  var lastMedia = null, hud, box, badge, note = '', expanded = false;
  var CURSOR = 1, MENU = 2, VIDEO = 3;
  var mode = (window.tizen || /Tizen|Smart[- ]?TV/i.test(navigator.userAgent)) ? CURSOR : 0;
  var modeNames = ['CGX', 'Курсор', 'Меню', 'Видео'], flashTimer, focusNode, focusStyle;
  var cursor, x = innerWidth / 2, y = innerHeight / 2, hover, lastMove = start;
  var direction = 0, heldSince, lastPress, lastFrame, frame;
  var docPhase = document.readyState;
  function stamp() { return Math.floor((Date.now() - start) / 1000) + 's '; }
  function add(list, text, limit) {
    if (list.length && list[list.length - 1].slice(list[list.length - 1].indexOf(' ') + 1) === text) return;
    list.push(stamp() + text);
    if (list.length > limit) list.shift();
  }
  function issue(msg) { add(issues, msg, 5); }
  function event(msg) { add(events, msg, 6); }
  function info(error) {
    var name = error && error.name || '';
    var msg = String(error && error.message || error || '');
    var names = ['NotAllowedError','NotSupportedError','AbortError','InvalidStateError',
      'SecurityError','QuotaExceededError','NetworkError','TypeError','ReferenceError',
      'SyntaxError','RangeError','MediaError','EncodingError','TimeoutError','ChunkLoadError'];
    var label = names.indexOf(name) === -1 ? 'Error' : name;
    var clues = [/unexpected token/i,/unexpected identifier/i,/is not a function/i,
      /is not defined/i,/cannot read propert/i,/loading chunk/i,/failed to fetch/i,
      /user gesture|user didn.t interact/i,/no supported source/i,/codec/i,/key system/i,
      /script error/i,/cors/i,/content security policy/i,/module script/i];
    var tags = ['token','identifier','function','undefined','property','chunk','fetch',
      'gesture','source','codec','key system','opaque','CORS','CSP','module'];
    for (var i = 0; i < clues.length; i++) if (clues[i].test(msg)) return label + '/' + tags[i];
    return label;
  }
  window.addEventListener('error', function (e) {
    var el = e.target;
    if (el && (el.tagName === 'VIDEO' || el.tagName === 'AUDIO')) {
      issue(el.tagName + ' E' + (el.error ? el.error.code : '?'));
    } else if (el && (el.tagName === 'SCRIPT' || el.tagName === 'SOURCE')) {
      issue(el.tagName + ' load fail');
    } else if (el === window) {
      issue('JS ' + info(e.error || e.message) + ' L' + (e.lineno || 0) + ':' + (e.colno || 0));
    }
  }, true);
  window.addEventListener('unhandledrejection', function (e) { issue('Promise ' + info(e.reason)); });
  document.addEventListener('securitypolicyviolation', function (e) {
    var d = e.effectiveDirective;
    if (['script-src','script-src-elem','media-src','connect-src','worker-src','frame-src'].indexOf(d) >= 0)
      issue('CSP ' + d + (e.disposition === 'report' ? ' report' : ''));
  });
  function resource(entry) {
    var path = entry.name.split(/[?#]/)[0];
    var ext = /\.(m3u8|mpd|mp4|m4s|ts|webm|aac|m4a)$/i.exec(path);
    if (ext) formats[ext[1].toLowerCase()] = true;
    if (entry.initiatorType === 'script') {
      var known = /(?:^|[.\/_-])(hls|shaka|dash|videojs|vimeo|mux|jwplayer|bitmovin|theoplayer|plyr)(?:[.\/_-]|$)/i.exec(path);
      if (known) players[known[1].toLowerCase()] = true;
    }
    var code = entry.responseStatus;
    if (code >= 400 && (ext || /^(video|script|fetch|xmlhttprequest)$/.test(entry.initiatorType))) {
      issue('HTTP ' + code + ' ' + (ext ? ext[1].toLowerCase() : entry.initiatorType));
    }
  }
  try {
    performance.getEntriesByType('resource').forEach(resource);
    new PerformanceObserver(function (list) { list.getEntries().forEach(resource); }).observe({entryTypes:['resource']});
  } catch (_) { event('ResourceTiming limited'); }
  'loadstart loadedmetadata loadeddata canplay playing waiting stalled pause seeking seeked ended encrypted waitingforkey abort emptied'.split(' ').forEach(function (type) {
    document.addEventListener(type, function (e) {
      var v = e.target;
      if (v.tagName !== 'VIDEO' && v.tagName !== 'AUDIO') return;
      if (v.tagName === 'VIDEO') lastMedia = v;
      event(v.tagName[0] + ' ' + type + ' @' + Math.floor(v.currentTime || 0));
    }, true);
  });
  function area(el) {
    var b = el.getBoundingClientRect();
    return Math.max(0, Math.min(b.right, innerWidth) - Math.max(b.left, 0)) *
           Math.max(0, Math.min(b.bottom, innerHeight) - Math.max(b.top, 0));
  }
  function video(visibleOnly) {
    var nodes = document.querySelectorAll('video'), best = null, score = 0;
    for (var i = 0; i < nodes.length; i++) {
      var v = nodes[i], a = area(v);
      if (a && getComputedStyle(v).visibility !== 'hidden' && (a > score || (a === score && v === lastMedia))) {
        best = v; score = a;
      }
    }
    return best || (!visibleOnly && (lastMedia || nodes[0])) || null;
  }
  function supported(fn) { try { return fn() ? '+' : '-'; } catch (_) { return '?'; } }
  var mse = !!window.MediaSource;
  var probe = document.createElement('video');
  var features = 'MSE' + (mse ? '+' : '-') +
    '  AVC' + supported(function () { return mse && MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'); }) +
    '  AAC' + supported(function () { return mse && MediaSource.isTypeSupported('audio/mp4; codecs="mp4a.40.2"'); }) +
    '  EME' + (navigator.requestMediaKeySystemAccess ? '+' : '-') +
    '  HLS' + supported(function () { return probe.canPlayType('application/vnd.apple.mpegurl'); });
  var engine = /(?:Chrome|Chromium)\/(\d+)/.exec(navigator.userAgent);
  function report() {
    var v = video(false);
    var lines = ['CGX Check ' + version + '   UA ' + (engine ? engine[1] : '?') + '   ' + docPhase,
      features, 'video ' + document.querySelectorAll('video').length + '   audio ' + document.querySelectorAll('audio').length +
      '   iframe ' + document.querySelectorAll('iframe').length,
      'Файлы ' + (Object.keys(formats).join(' ') || '—') + '   JS ' + (Object.keys(players).join(' ') || '—')];
    if (v) {
      var src = v.currentSrc || v.getAttribute('src') || '';
      lines.push((v.isConnected ? '' : 'Снят с DOM  ') + (src ? (/^blob:/.test(src) ? 'blob' : 'URL') : v.srcObject ? 'object' : 'нет src') +
        '  keys' + (v.mediaKeys ? '+' : '-') + '  R' + v.readyState + ' N' + v.networkState +
        '  E' + (v.error ? v.error.code : 0));
      lines.push(v.videoWidth + '×' + v.videoHeight + '  ' + (v.paused ? 'пауза' : 'play') + '  ' +
        (v.currentTime || 0).toFixed(1) + ' / ' + (isFinite(v.duration) ? Math.floor(v.duration) : '?') + ' c');
    } else { lines.push('Нет доступного <video>'); }
    lines.push('Ошибки', issues.join('\n') || '—', 'События', events.join('\n') || '—');
    return lines.join('\n');
  }
  function paint() {
    if (!document.body) return;
    var root = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    if (root.tagName === 'VIDEO' || root.tagName === 'IFRAME') root = document.body;
    if (!hud) {
      hud = document.createElement('div'); hud.id = 'cgx-check-hud';
      hud.style.cssText = 'position:fixed;right:2vw;top:3vh;z-index:2147483647;pointer-events:none;max-width:95vw;text-align:left;background:#0b1d2bf2;border:1px solid #397085;border-radius:10px;overflow:hidden;box-shadow:0 2px 18px #0006';
      badge = document.createElement('div'); box = document.createElement('div');
      badge.style.cssText = 'color:#a6ffe3;font:bold 1.2vw Arial,sans-serif;padding:7px 12px;';
      box.style.cssText = 'padding:0 14px 12px;white-space:pre-wrap;font:1.29vw/1.35 monospace;color:white;';
      hud.appendChild(badge); hud.appendChild(box);
    }
    if (root !== hud.parentNode) root.appendChild(hud);
    if (mode === CURSOR) {
      if (!cursor) {
        cursor = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        cursor.id = 'cgx-check-cursor';
        cursor.setAttribute('viewBox', '0 0 30 38');
        cursor.style.cssText = 'position:fixed;top:0;left:0;width:2.4vw;height:3.04vw;min-width:24px;min-height:30px;pointer-events:none;z-index:2147483647;transform-origin:0 0;fill:white;filter:drop-shadow(1px 2px 2px #0008)';
        var arrow = document.createElementNS(cursor.namespaceURI, 'path');
        arrow.setAttribute('d', 'M2 2L27 21H16L22 33L15 36L9 23L2 30Z');
        arrow.setAttribute('stroke', '#071824');
        arrow.setAttribute('stroke-width', '2.5');
        arrow.setAttribute('stroke-linejoin', 'round');
        cursor.appendChild(arrow);
      }
      if (root !== cursor.parentNode) root.appendChild(cursor);
      positionCursor();
    } else if (cursor) cursor.style.display = 'none';
    badge.textContent = note || ('CGX ' + version + ' · ' + modeNames[mode] + (expanded ? '  |  D закрыть' : '  ·  D'));
    box.style.display = expanded ? 'block' : 'none';
    if (expanded) box.textContent = report();
    hud.style.opacity = expanded || note || mode ? '1' : '0.62';
    if (mode === CURSOR && lastMove !== start && !expanded && !note) hud.style.opacity = '0';
  }
  function flash(message) {
    note = message; paint(); clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { note = ''; paint(); }, 2800);
  }
  function positionCursor() {
    x = Math.max(0, Math.min(innerWidth - 1, x));
    y = Math.max(0, Math.min(innerHeight - 1, y));
    var sx = x > innerWidth * 0.96 ? -1 : 1, sy = y > innerHeight * 0.93 ? -1 : 1;
    cursor.style.display = 'block';
    cursor.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) scale(' + sx + ',' + sy + ')';
  }
  function pointTarget() {
    var el = document.elementFromPoint(Math.round(x), Math.round(y));
    while (el && el.shadowRoot && el.shadowRoot.elementFromPoint) {
      var child = el.shadowRoot.elementFromPoint(Math.round(x), Math.round(y));
      if (!child || child === el) break;
      el = child;
    }
    return el;
  }
  function mouse(el, type, related) {
    return el.dispatchEvent(new MouseEvent(type, {
      bubbles:true, cancelable:true, composed:true, view:window, relatedTarget:related || null,
      clientX:Math.round(x), clientY:Math.round(y), buttons:type === 'mousedown' ? 1 : 0,
      detail:type === 'click' ? 1 : 0
    }));
  }
  function moveCursor(step) {
    var dy = direction === 38 ? -step : direction === 40 ? step : 0;
    x += direction === 37 ? -step : direction === 39 ? step : 0;
    y += dy;
    var scroll = y < 0 || y >= innerHeight;
    lastMove = Date.now();
    positionCursor();
    if (!expanded && !note) hud.style.opacity = '0';
    var el = pointTarget();
    if (scroll) {
      // Scroll the container under the tip first, then the page.
      var parent = el;
      while (parent && parent !== document.scrollingElement) {
        if (parent.scrollHeight > parent.clientHeight && /(auto|scroll)/.test(getComputedStyle(parent).overflowY) &&
            (dy < 0 ? parent.scrollTop > 0 : parent.scrollTop + parent.clientHeight < parent.scrollHeight)) break;
        parent = parent.parentElement;
      }
      if (parent && parent !== document.scrollingElement) parent.scrollTop += dy;
      else window.scrollBy(0, dy);
      el = pointTarget();
    }
    if (hover !== el) {
      if (hover) mouse(hover, 'mouseout', el);
      if (el) mouse(el, 'mouseover', hover);
      hover = el;
    }
    if (el) mouse(el, 'mousemove');
  }
  function stopMoving() {
    if (direction) cancelAnimationFrame(frame);
    direction = 0;
  }
  function glide() {
    var now = Date.now(), held = now - heldSince;
    // Bound movement if the TV loses keyup when opening a system panel.
    if (now - lastPress > 2000) { stopMoving(); return; }
    if (held > 180) {
      var speed = Math.min(0.65, 0.14 + (held - 180) / 1100);
      moveCursor(innerWidth * speed * Math.min(50, now - lastFrame) / 1000);
    }
    lastFrame = now;
    if (direction) frame = requestAnimationFrame(glide);
  }
  function clickCursor() {
    stopMoving();
    lastMove = Date.now();
    if (cursor.style.display === 'none') { positionCursor(); return; }
    var el = pointTarget();
    if (!el || el.closest(':disabled,[aria-disabled="true"]')) return;
    if (el.tagName === 'IFRAME') { flash('Курсор недоступен внутри iframe'); return; }
    cursor.style.fill = '#00e2ab';
    setTimeout(function () { cursor.style.fill = 'white'; }, 180);
    if (mouse(el, 'mousedown')) {
      var target = el.closest('input,textarea,select,button,a[href],[contenteditable],[tabindex]');
      if (target) target.focus();
    }
    mouse(el, 'mouseup');
    if (el.isConnected) mouse(el, 'click');
  }
  function clearFocus() {
    if (focusNode && focusStyle) {
      focusNode.style.outline = focusStyle[0]; focusNode.style.outlineOffset = focusStyle[1];
    }
    focusNode = null;
  }
  function cycleFocus(backwards) {
    var scope = document.querySelector('dialog[open],[aria-modal="true"]') || document;
    var nodes = scope.querySelectorAll('a[href],button,input,select,textarea,[role="button"],[tabindex]');
    var list = Array.prototype.filter.call(nodes, function (el) {
      return !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getAttribute('tabindex') !== '-1' &&
        el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    });
    if (!list.length) { flash('Нет доступных кнопок'); return; }
    var i = list.indexOf(focusNode || document.activeElement);
    clearFocus();
    i = i < 0 ? (backwards ? list.length - 1 : 0) : (i + list.length + (backwards ? -1 : 1)) % list.length;
    focusNode = list[i]; focusStyle = [focusNode.style.outline, focusNode.style.outlineOffset];
    focusNode.focus(); focusNode.scrollIntoView({block:'center', inline:'nearest'});
    focusNode.style.outline = '4px solid #00e2ab'; focusNode.style.outlineOffset = '2px';
  }
  function control(key) {
    var v = video(true);
    if (!v) { flash('Нет видимого видео'); return; }
    function failed(e) { var msg = 'play ' + info(e); issue(msg); flash(msg); }
    try {
      if (key === 37 || key === 39) {
        if (!isFinite(v.duration) || !v.seekable.length) { flash('Перемотка пока недоступна'); return; }
        v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (key === 37 ? -10 : 10)));
        flash(key === 37 ? '−10 c' : '+10 c');
      } else if (v.paused) {
        event('manual play');
        var result = v.play();
        if (result && result.catch) result.catch(failed);
      } else { v.pause(); }
    } catch (e) { failed(e); }
  }
  function toggle() {
    expanded = !expanded; note = ''; paint();
    if (expanded && window.console) console.log(report());
  }
  window.addEventListener('keydown', function (e) {
    var k = e.keyCode, t = e.composedPath ? e.composedPath()[0] : e.target;
    if (mode === CURSOR && !cursor) return;
    var editing = t && (t.isContentEditable || /^(SELECT|TEXTAREA)$/.test(t.tagName) ||
      (t.tagName === 'INPUT' && !/^(button|submit|reset|radio|checkbox|image)$/.test(t.type)));
    if (editing && mode === CURSOR && (k === 65376 || k === 65385 || k === 27 || k === 10009)) {
      // Tizen IME Done/Cancel can leave the field focused after closing the keyboard.
      t.blur();
      if (k === 27 || k === 10009) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (editing && k !== 405 && k !== 406 && !(mode === MENU && (k === 38 || k === 40))) return;
    var action = null;
    if (k === 406 || k === 68) action = toggle;
    else if (k === 405 || k === 78) action = function () {
      stopMoving(); clearFocus();
      if (hover) { mouse(hover, 'mouseout'); hover = null; }
      mode = (mode + 1) % modeNames.length;
      lastMove = Date.now();
      flash(['CGX · обычный режим','Курсор · стрелки, OK нажать','Меню · ↑ ↓ выбор, OK нажать','Видео · OK пауза, ← → 10 c'][mode]);
    };
    else if (mode === CURSOR && k >= 37 && k <= 40) action = function () {
      lastPress = Date.now();
      if (direction === k) return;
      stopMoving();
      direction = k;
      heldSince = lastFrame = lastPress;
      moveCursor(Math.max(6, innerWidth / 140));
      if (direction) frame = requestAnimationFrame(glide);
    };
    else if (mode === CURSOR && k === 13) action = clickCursor;
    else if (mode === MENU && k >= 37 && k <= 40) action = function () { cycleFocus(k === 37 || k === 38); };
    else if (mode === MENU && k === 13 && focusNode && focusNode === document.activeElement &&
             !editing && focusNode.isConnected && area(focusNode)) action = function () {
      var el = focusNode; clearFocus(); el.click();
    };
    else if (mode === VIDEO && [13,37,39,10252,179].indexOf(k) !== -1) action = function () { control(k); };
    if (action) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat || (k >= 37 && k <= 40)) action();
    }
  }, true);
  window.addEventListener('keyup', function (e) {
    if (direction && e.keyCode === direction) {
      stopMoving();
      e.preventDefault(); e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('blur', stopMoving);
  window.addEventListener('resize', paint);
  document.addEventListener('visibilitychange', stopMoving);
  document.addEventListener('focusin', stopMoving);
  window.__cgxCheck = {report:report, toggle:toggle};
  document.addEventListener('fullscreenchange', paint);
  document.addEventListener('DOMContentLoaded', paint);
  setInterval(function () {
    if (expanded || !hud || !hud.isConnected || (mode === CURSOR && cursor && !cursor.isConnected)) paint();
    if (mode === CURSOR && cursor && cursor.style.display !== 'none' && Date.now() - lastMove > 5000) {
      var v = video(true);
      if (v && !v.paused) cursor.style.display = 'none';
    }
  }, 1000);
  paint();
}());
