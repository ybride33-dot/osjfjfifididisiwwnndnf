/* J.A.R.V.I.S Web-Pilot Content-Script Bridge (Manifest V3, Zero eval) */
(function () {
  'use strict';
  try {
    document.documentElement.setAttribute('data-jvs-webpilot', '1.0.0');
  } catch (_) {}

  window.addEventListener('message', function (ev) {
    if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
    if (ev.data.type === 'JVS_WEB_PILOT_PING') {
      window.postMessage({
        type: 'JVS_WEB_PILOT_PONG',
        reqId: ev.data.reqId || '',
        version: '1.0.0'
      }, '*');
      return;
    }
    if (ev.data.type !== 'JVS_WEB_PILOT_EXEC') return;
    var reqId = ev.data.reqId;
    chrome.runtime.sendMessage({
      type: 'JVS_BG_EXEC_MISSION',
      mission: ev.data.mission
    }, function (resp) {
      var err = chrome.runtime.lastError ? chrome.runtime.lastError.message : null;
      window.postMessage({
        type: 'JVS_WEB_PILOT_RESULT',
        reqId: reqId,
        ok: Boolean(resp && resp.ok && !err),
        error: err || (resp && resp.error) || null,
        result: resp || null
      }, '*');
    });
  });
})();
