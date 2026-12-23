;(function () {
  var facade = globalThis.__ModuleLoader__
  if (!facade || typeof facade.load !== 'function') return

  facade.load({
    id: '@dsh-dev/tab-diag',
    factory: function () {
      var RING_LIMIT = 40
      var events = []
      var recentKeys = Object.create(null)

      function redact(text) {
        if (typeof text !== 'string') return ''
        return text
          .replace(/((?:[?&]|\b)token=)[^\s&"'<>]+/gi, '$1<redacted>')
          .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1<redacted>')
          .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-<redacted>')
          .replace(/((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)"(?:\\.|[^"\\\r\n])*?"/gi, '$1"<redacted>"')
          .replace(/((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))["']?\s*[=:]\s*)'(?:\\.|[^'\\\r\n])*?'/gi, "$1'<redacted>'")
          .replace(/((?:[a-z0-9_-]*(?:api[_-]?key|token|secret|password))\s*[=:]\s*)[^\s&"',;}\]]+/gi, '$1<redacted>')
      }

      function currentSessionId() {
        try {
          var path = String(window.location.pathname || '')
          var m = /\/sessions\/([^/?#]+)/.exec(path)
          if (m && m[1]) return decodeURIComponent(m[1])
          var params = new URLSearchParams(window.location.search || '')
          return params.get('session') || params.get('sessionId') || ''
        } catch (_err) {
          return ''
        }
      }

      function pushEvent(kind, message, detail) {
        var msg = redact(String(message || '')).replace(/\s+/g, ' ').trim().slice(0, 400)
        if (!msg) return
        var now = Date.now()
        var dedupeKey = kind + ':' + msg
        if (recentKeys[dedupeKey] && now - recentKeys[dedupeKey] < 3000) return
        var keys = Object.keys(recentKeys)
        if (keys.length > 80) {
          for (var i = 0; i < keys.length; i += 1) {
            if (now - recentKeys[keys[i]] >= 3000) delete recentKeys[keys[i]]
          }
        }
        recentKeys[dedupeKey] = now

        var payload = {
          ts: new Date(now).toISOString(),
          kind: kind,
          message: msg,
          sessionId: currentSessionId(),
          path: redact(String(window.location.pathname || '') + String(window.location.search || '')),
          detail: detail ? redact(String(detail)).slice(0, 300) : '',
        }
        events.push(payload)
        if (events.length > RING_LIMIT) events.shift()

        try {
          var target = new URL('api/dev-diag/event', document.baseURI).toString()
          var origFetch = globalThis.__DSH_DEV_DIAG_RAW_FETCH__ || window.fetch
          void origFetch.call(window, target, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            keepalive: true,
          }).catch(function () {})
        } catch (_err) {}
      }

      var titleWrites = []
      var titleLoopPausedUntil = 0
      var reapplyingTitle = false
      var CONSOLE_TRIPWIRE_RE = /web boot:\s*warning|slot entry crashed|connection lost|gap repair|discontinuous/i

      function formatConsoleArgs(argsLike) {
        var out = []
        for (var i = 0; i < argsLike.length; i += 1) {
          var item = argsLike[i]
          if (item instanceof Error) {
            out.push((item.name && item.name !== 'Error' ? item.name + ': ' : '') + item.message)
          } else if (typeof item === 'string') {
            out.push(item)
          } else {
            try {
              out.push(JSON.stringify(item))
            } catch (_err) {
              out.push(String(item))
            }
          }
        }
        return out.join(' ')
      }

      function ensureTitleTag() {
        try {
          if (reapplyingTitle) return
          var port = window.location.port || 'web'
          var tag = '[dev:' + port + ']'
          var title = String(document.title || '')
          if (title === tag || title.indexOf(tag + ' ') === 0) return
          var now = Date.now()
          if (now < titleLoopPausedUntil) return
          titleWrites.push(now)
          while (titleWrites.length > 0 && now - titleWrites[0] > 200) titleWrites.shift()
          if (titleWrites.length > 20) {
            titleLoopPausedUntil = now + 2000
            pushEvent('title-loop', 'title MutationObserver loop paused after >20 rewrites in 200ms', title)
            return
          }
          var cleaned = title.replace(/^\[dev:[^\]]+\]\s*/u, '')
          var next = cleaned ? tag + ' ' + cleaned : tag
          reapplyingTitle = true
          try {
            document.title = next
          } finally {
            reapplyingTitle = false
          }
        } catch (_err) {}
      }

      function scanAlertsInNode(node) {
        if (!node || node.nodeType !== 1) return
        var el = node
        try {
          var role = el.getAttribute && el.getAttribute('role')
          var cls = typeof el.className === 'string' ? el.className : ''
          var isToastLike =
            role === 'alert' ||
            (role === 'status' && /占用|error|fail|失败|拒绝|异常|in use|denied|unavailable/i.test(el.textContent || '')) ||
            (el.hasAttribute && el.hasAttribute('data-sonner-toast')) ||
            /\bdsha-toast\b/i.test(cls) ||
            (/\btoast\b/i.test(cls) && /占用|error|fail|失败|拒绝|异常/i.test(el.textContent || ''))
          if (isToastLike) {
            pushEvent('ui-alert', el.textContent || '', cls)
            return
          }
          if (el.querySelectorAll) {
            var nested = el.querySelectorAll('[role="alert"], [role="status"], [data-sonner-toast], .dsha-toast')
            for (var i = 0; i < nested.length; i += 1) {
              var n = nested[i]
              var nr = n.getAttribute && n.getAttribute('role')
              var nt = n.textContent || ''
              if (nr === 'status' && !/占用|error|fail|失败|拒绝|异常|in use|denied|unavailable/i.test(nt)) continue
              pushEvent('ui-alert', nt, typeof n.className === 'string' ? n.className : '')
            }
          }
        } catch (_err) {}
      }

      return {
        inject: [],
        apply: function (ctx) {
          globalThis.__DSH_DEV_DIAG__ = {
            events: function () { return events.slice() },
          }

          ctx.effect(function () {
            ensureTitleTag()

            var onError = function (ev) {
              var msg = ev && ev.message ? ev.message : 'window error'
              pushEvent('window-error', msg, ev && ev.filename ? ev.filename + ':' + ev.lineno : '')
            }
            var onRejection = function (ev) {
              var reason = ev && ev.reason
              var msg = reason instanceof Error ? reason.message : String(reason || 'unhandled rejection')
              pushEvent('unhandled-rejection', msg, '')
            }
            window.addEventListener('error', onError)
            window.addEventListener('unhandledrejection', onRejection)

            var rawFetch = window.fetch
            var disposed = false
            globalThis.__DSH_DEV_DIAG_RAW_FETCH__ = rawFetch
            var wrappedFetch = function (input, init) {
              var fetchCtx = !this || this === globalThis ? window : this
              if (disposed) return rawFetch.apply(fetchCtx, arguments)
              var urlStr = typeof input === 'string'
                ? input
                : (input && typeof input.href === 'string'
                  ? input.href
                  : (input && input.url ? String(input.url) : ''))
              var isSelfDiag = urlStr.indexOf('/api/dev-diag/') !== -1 || urlStr.indexOf('api/dev-diag/') !== -1
              return rawFetch.apply(fetchCtx, arguments).then(
                function (res) {
                  if (!isSelfDiag && res) {
                    if (res.status >= 400) {
                      pushEvent('http-error', 'HTTP ' + res.status + ' ' + redact(urlStr), '')
                    } else if (res.ok && urlStr.indexOf('/api/') !== -1 && typeof res.clone === 'function' && res.headers && typeof res.headers.get === 'function') {
                      var ctype = String(res.headers.get('content-type') || '')
                      if (/application\/json/i.test(ctype)) {
                        void res.clone().json().then(function (body) {
                          if (!body || typeof body !== 'object') return
                          var rpcErr = body.error || (body.result && body.result.ok === false ? body.result.error : null)
                          if (rpcErr) {
                            var errText = typeof rpcErr === 'string'
                              ? rpcErr
                              : (rpcErr.message ? String(rpcErr.message) : JSON.stringify(rpcErr))
                            pushEvent('rpc-error', redact(urlStr) + ': ' + errText, '')
                          }
                        }).catch(function () {})
                      }
                    }
                  }
                  return res
                },
                function (err) {
                  if (!isSelfDiag) {
                    pushEvent('fetch-throw', redact(urlStr) + ': ' + (err && err.message ? err.message : String(err)), '')
                  }
                  throw err
                },
              )
            }
            window.fetch = wrappedFetch

            var hasConsole = typeof console !== 'undefined' && console
            var rawConsoleError = hasConsole && typeof console.error === 'function' ? console.error : null
            var rawConsoleWarn = hasConsole && typeof console.warn === 'function' ? console.warn : null
            var wrappedConsoleError = null
            var wrappedConsoleWarn = null
            var inConsoleHook = false
            if (rawConsoleError) {
              wrappedConsoleError = function () {
                if (!disposed && !inConsoleHook) {
                  inConsoleHook = true
                  try {
                    pushEvent('console-error', formatConsoleArgs(arguments), '')
                  } finally {
                    inConsoleHook = false
                  }
                }
                return rawConsoleError.apply(console, arguments)
              }
              console.error = wrappedConsoleError
            }
            if (rawConsoleWarn) {
              wrappedConsoleWarn = function () {
                if (!disposed && !inConsoleHook) {
                  inConsoleHook = true
                  try {
                    var warnText = formatConsoleArgs(arguments)
                    if (CONSOLE_TRIPWIRE_RE.test(warnText)) {
                      pushEvent('console-warn', warnText, '')
                    }
                  } finally {
                    inConsoleHook = false
                  }
                }
                return rawConsoleWarn.apply(console, arguments)
              }
              console.warn = wrappedConsoleWarn
            }

            var RawWebSocket = typeof window.WebSocket === 'function' ? window.WebSocket : null
            var WrappedWebSocket = null
            if (RawWebSocket && typeof Proxy === 'function') {
              WrappedWebSocket = new Proxy(RawWebSocket, {
                construct: function (target, argArray, newTarget) {
                  var ws = Reflect.construct(target, argArray, newTarget)
                  try {
                    if (ws && typeof ws.addEventListener === 'function') {
                      var wsUrl = argArray && argArray[0] ? redact(String(argArray[0])) : ''
                      ws.addEventListener('close', function (ev) {
                        var code = ev && typeof ev.code === 'number' ? ev.code : 0
                        if (code !== 1000 && code !== 1001) {
                          pushEvent('ws-close', 'WS close ' + code + ' ' + wsUrl, ev && ev.reason ? String(ev.reason) : '')
                        }
                      })
                      ws.addEventListener('error', function () {
                        pushEvent('ws-error', 'WS error ' + wsUrl, '')
                      })
                    }
                  } catch (_err) {}
                  return ws
                },
              })
              window.WebSocket = WrappedWebSocket
            }

            var bodyObserver
            var titleObserver
            if (typeof MutationObserver === 'function') {
              if (document.body) {
                bodyObserver = new MutationObserver(function (mutations) {
                  for (var i = 0; i < mutations.length; i += 1) {
                    var m = mutations[i]
                    if (m.type === 'characterData' && m.target) {
                      scanAlertsInNode(m.target.parentElement || m.target.parentNode)
                      continue
                    }
                    var added = m.addedNodes
                    if (!added) continue
                    for (var j = 0; j < added.length; j += 1) {
                      var addedNode = added[j]
                      if (addedNode && addedNode.nodeType === 3) {
                        scanAlertsInNode(addedNode.parentElement || addedNode.parentNode)
                      } else {
                        scanAlertsInNode(addedNode)
                      }
                    }
                  }
                })
                bodyObserver.observe(document.body, { childList: true, characterData: true, subtree: true })
              }
              var titleEl = document.querySelector('title')
              if (titleEl) {
                titleObserver = new MutationObserver(ensureTitleTag)
                titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true })
              }
            }

            return function () {
              disposed = true
              window.removeEventListener('error', onError)
              window.removeEventListener('unhandledrejection', onRejection)
              if (window.fetch === wrappedFetch) window.fetch = rawFetch
              if (hasConsole && wrappedConsoleError && console.error === wrappedConsoleError) console.error = rawConsoleError
              if (hasConsole && wrappedConsoleWarn && console.warn === wrappedConsoleWarn) console.warn = rawConsoleWarn
              if (RawWebSocket && WrappedWebSocket && window.WebSocket === WrappedWebSocket) window.WebSocket = RawWebSocket
              if (bodyObserver) bodyObserver.disconnect()
              if (titleObserver) titleObserver.disconnect()
              try {
                var portTag = '[dev:' + (window.location.port || 'web') + ']'
                var curTitle = String(document.title || '')
                if (curTitle.indexOf(portTag + ' ') === 0) {
                  document.title = curTitle.slice(portTag.length + 1)
                } else if (curTitle === portTag) {
                  document.title = ''
                }
              } catch (_err) {}
              try {
                delete globalThis.__DSH_DEV_DIAG__
                delete globalThis.__DSH_DEV_DIAG_RAW_FETCH__
              } catch (_err) {}
            }
          }, 'dev-tab-diag.browser')
        },
      }
    },
  })
})()
