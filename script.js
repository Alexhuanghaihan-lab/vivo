/* ==========================================================================
   简记 · 跨端记事本  script.js
   纯原生 JS，无框架、无构建。电脑端双击 index.html 即可使用基础功能。
   --------------------------------------------------------------------------
   目录：
     1. 配置区（只改这一块）
     2. 常量 / DOM / 状态
     3. 通用工具
     4. 本地存储与数据模型
     5. 云端（Supabase REST）与加密
     6. 同步引擎
     7. 提醒与通知（含可选 Web Push）
     8. 渲染
     9. 编辑器
    10. 设置面板
    11. 事件绑定与启动
   ========================================================================== */

(function () {
  'use strict';

  /* ======================================================================
     1. 配置区 —— 只需要替换下面三项即可开箱可用
     ====================================================================== */

  var CONFIG = {
    // 【必填 1】Supabase 项目地址，形如 https://abcdefghijk.supabase.co（结尾不要带 / ）
    SUPABASE_URL: 'https://mrmitrcqmylgjaqppems.supabase.co/rest/v1/',

    // 【必填 2】Supabase 的公开密钥，二选一：
    //   · 新版（推荐）：Settings → API Keys → Publishable key，形如 sb_publishable_xxxx
    //   · 旧版：Settings → API Keys → Legacy API keys → anon public，形如 eyJhbGciOi...
    //   注意：不要填 secret key / service_role key（那是管理密钥，绝不能放前端）
    SUPABASE_ANON_KEY: 'sb_publishable_4jE_Lr0bumGMRJlAaPFiXA_POY6eFej',

    // 【必填 3】数据表名，与 supabase/schema.sql 中保持一致，默认无需修改
    NOTES_TABLE: 'notes',
    SUBS_TABLE: 'push_subscriptions',

    // 【选填】真·后台推送（APP 未打开也能收到锁屏通知）。需要部署可选函数，见 README
    VAPID_PUBLIC_KEY: '',          // 留空则不启用后台推送
    PUSH_AUTO: false,              // true = 支持时自动订阅后台推送

    // 【选填】同步节奏
    PULL_INTERVAL_MS: 45000,       // 后台自动拉取间隔
    PUSH_DEBOUNCE_MS: 1200,        // 编辑后延迟上传
    REMIND_TICK_MS: 15000          // 到点检查间隔
  };

  /* ======================================================================
     2. 常量 / DOM / 状态
     ====================================================================== */

  var LS = {
    notes: 'jianji.notes',
    account: 'jianji.account',   // 登录的手机号
    secret: 'jianji.secret',     // 登录密码（本机保存，用于下次自动登录）
    lastSync: 'jianji.lastSync',
    theme: 'jianji.theme',
    push: 'jianji.pushEnabled'
  };

  var THEME_COLOR = { light: '#ffffff', dark: '#17181c' };

  // 板块（分类）：给不同事项打不同颜色，用于列表与日历辨识
  var BOARDS = [
    { id: 'work', name: '工作', color: '#2f6bff' },
    { id: 'life', name: '生活', color: '#22c55e' },
    { id: 'study', name: '学习', color: '#8b5cf6' },
    { id: 'event', name: '重要', color: '#ef4444' },
    { id: 'other', name: '其他', color: '#f59e0b' }
  ];
  var BOARD_MAP = {};
  BOARDS.forEach(function (b) { BOARD_MAP[b.id] = b; });

  function boardOf(id) { return (id && BOARD_MAP[id]) || null; }

  // 提醒提前量（分钟）
  function leadLabel(min) {
    min = Number(min) || 0;
    if (min <= 0) return '准时';
    if (min < 60) return '提前 ' + min + ' 分钟';
    if (min < 1440) return '提前 ' + (min / 60) + ' 小时';
    return '提前 ' + (min / 1440) + ' 天';
  }

  var $ = function (id) { return document.getElementById(id); };

  var el = {
    html: document.documentElement,
    paneList: $('paneList'),
    paneEditor: $('paneEditor'),
    editorEmpty: $('editorEmpty'),
    noteList: $('noteList'),
    emptyState: $('emptyState'),
    listStat: $('listStat'),
    tagBar: $('tagBar'),
    boardBar: $('boardBar'),
    searchInput: $('searchInput'),
    btnClearSearch: $('btnClearSearch'),
    searchRow: $('searchRow'),
    btnViewList: $('btnViewList'),
    btnViewCalendar: $('btnViewCalendar'),
    calendarView: $('calendarView'),
    calPrev: $('calPrev'),
    calNext: $('calNext'),
    calTitle: $('calTitle'),
    calGrid: $('calGrid'),
    calAgendaTitle: $('calAgendaTitle'),
    calAgenda: $('calAgenda'),
    btnExpandDay: $('btnExpandDay'),
    statusBar: $('statusBar'),
    statusText: $('statusText'),
    statusTime: $('statusTime'),
    btnSync: $('btnSync'),
    btnTheme: $('btnTheme'),
    btnSettings: $('btnSettings'),
    fab: $('fab'),
    editTitle: $('editTitle'),
    editBody: $('editBody'),
    editTags: $('editTags'),
    boardPick: $('boardPick'),
    editRemind: $('editRemind'),
    editLead: $('editLead'),
    btnPin: $('btnPin'),
    btnClearRemind: $('btnClearRemind'),
    remindHint: $('remindHint'),
    editMeta: $('editMeta'),
    btnSave: $('btnSave'),
    btnDelete: $('btnDelete'),
    btnBack: $('btnBack'),
    sheet: $('sheet'),
    sheetMask: $('sheetMask'),
    btnCloseSheet: $('btnCloseSheet'),
    daySheet: $('daySheet'),
    dayMask: $('dayMask'),
    dayTitle: $('dayTitle'),
    dayList: $('dayList'),
    btnCloseDay: $('btnCloseDay'),
    btnAddDay: $('btnAddDay'),
    cloudState: $('cloudState'),
    notifyState: $('notifyState'),
    envState: $('envState'),
    btnOpenLogin: $('btnOpenLogin'),
    btnDisconnect: $('btnDisconnect'),
    btnForceSync: $('btnForceSync'),
    // 登录门
    loginGate: $('loginGate'),
    gatePhone: $('gatePhone'),
    gatePassword: $('gatePassword'),
    gateSubmit: $('gateSubmit'),
    gateSkip: $('gateSkip'),
    btnNotify: $('btnNotify'),
    btnTestNotify: $('btnTestNotify'),
    pushToggle: $('pushToggle'),
    btnInstall: $('btnInstall'),
    btnExport: $('btnExport'),
    btnImport: $('btnImport'),
    importFile: $('importFile'),
    toast: $('toast')
  };

  var state = {
    notes: [],            // 本地全量笔记（含删除墓碑）
    view: 'list',         // list | editor（移动端控制显示哪一屏）
    listMode: 'list',     // list | calendar（列表栏展示列表还是日历）
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    calSelected: todayKey(),
    editingId: null,
    query: '',
    activeTag: '',
    activeBoard: '',      // 按板块筛选列表
    account: '',          // 已登录手机号
    secret: '',           // 已登录密码（仅存本机，用于自动登录）
    userKey: '',
    cryptoKey: null,
    cryptoOK: true,
    syncing: false,
    lastSync: 0,
    pushEnabled: false,
    installPrompt: null,
    pushTimer: null,
    saveTimer: null,
    toastTimer: null,
    decryptWarned: false
  };

  /* ======================================================================
     3. 通用工具
     ====================================================================== */

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  function nowISO() { return new Date().toISOString(); }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.toast.hidden = true; }, ms || 2400);
  }

  function truncate(str, n) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return '今天 ' + hm;
    var yst = new Date(now.getTime() - 86400000);
    if (d.toDateString() === yst.toDateString()) return '昨天 ' + hm;
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function fmtFull(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function toLocalInput(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  // 日期键：本地时区的 YYYY-MM-DD，用于把日程归到某一天
  function dayKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayKey() { return dayKey(new Date()); }

  function parseTags(raw) {
    return String(raw || '')
      .split(/[\s,，、;；]+/)
      .map(function (t) { return t.trim().replace(/^#/, ''); })
      .filter(function (t, i, arr) { return t && arr.indexOf(t) === i; })
      .slice(0, 12);
  }

  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8ToB64(str) { return btoa(unescape(encodeURIComponent(str))); }
  function b64ToUtf8(b64) { return decodeURIComponent(escape(atob(b64))); }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  /* ======================================================================
     4. 本地存储与数据模型
     ====================================================================== */

  function lsGet(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function lsSet(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch (e) { toast('本地存储写入失败：' + e.message, 4000); return false; }
  }

  function lsDel(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }

  function normalizeNote(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var created = raw.created_at || nowISO();
    return {
      id: raw.id || uuid(),
      title: typeof raw.title === 'string' ? raw.title : '',
      body: typeof raw.body === 'string' ? raw.body : '',
      tags: Array.isArray(raw.tags) ? raw.tags.filter(Boolean).slice(0, 12) : [],
      cat: boardOf(raw.cat) ? raw.cat : '',
      lead: Number(raw.lead) > 0 ? Number(raw.lead) : 0,
      pinned: !!raw.pinned,
      created_at: created,
      updated_at: raw.updated_at || created,
      remind_at: raw.remind_at || null,
      remind_fired: !!raw.remind_fired,
      deleted: !!raw.deleted,
      dirty: raw.dirty !== false
    };
  }

  function createNote() {
    var now = nowISO();
    return {
      id: uuid(), title: '', body: '', tags: [], cat: '', lead: 0, pinned: false,
      created_at: now, updated_at: now,
      remind_at: null, remind_fired: false, deleted: false, dirty: true
    };
  }

  function loadLocal() {
    var raw = lsGet(LS.notes, '[]');
    var list = [];
    try { list = JSON.parse(raw) || []; } catch (e) { list = []; }
    state.notes = list.map(normalizeNote).filter(Boolean);
    if (!Array.isArray(list) || state.notes.length !== list.length) saveLocal();
    state.lastSync = parseInt(lsGet(LS.lastSync, '0'), 10) || 0;
    state.account = lsGet(LS.account, '') || '';
    state.secret = lsGet(LS.secret, '') || '';
    state.pushEnabled = lsGet(LS.push, '') === '1';
    el.pushToggle.checked = state.pushEnabled;
  }

  function saveLocal() {
    lsSet(LS.notes, JSON.stringify(state.notes));
  }

  function findNote(id) {
    for (var i = 0; i < state.notes.length; i++) if (state.notes[i].id === id) return state.notes[i];
    return null;
  }

  function isBlank(n) {
    return !n.title.trim() && !n.body.trim() && !n.tags.length && !n.remind_at;
  }

  function pruneBlank() {
    var before = state.notes.length;
    state.notes = state.notes.filter(function (n) { return !(n.dirty && !n.deleted && isBlank(n)); });
    if (state.notes.length !== before) saveLocal();
  }

  /* ======================================================================
     5. 云端（Supabase REST）与加密
     ====================================================================== */

  // 容错：URL 结尾带斜杠、或误填成 https://xxx.supabase.co/rest/v1/ 都能自动纠正
  function supabaseBase() {
    return String(CONFIG.SUPABASE_URL || '').trim()
      .replace(/\/+$/, '')
      .replace(/\/rest\/v1$/i, '')
      .replace(/\/rest$/i, '')
      .replace(/\/+$/, '');
  }

  function cloudConfigured() {
    var u = supabaseBase();
    var k = String(CONFIG.SUPABASE_ANON_KEY || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(u)) return false;
    if (!k || /在这里|你的/.test(k)) return false;
    // 新版 publishable key（sb_publishable_xxx）较短；旧版 anon key 是较长的 JWT
    return /^sb_publishable_/.test(k) ? k.length > 20 : k.length > 60;
  }

  function restUrl(path) {
    return supabaseBase() + '/rest/v1/' + path;
  }

  function rest(path, opt) {
    opt = opt || {};
    var headers = {
      apikey: CONFIG.SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY,
      Accept: 'application/json'
    };
    var init = { method: opt.method || 'GET', headers: headers, cache: 'no-store' };
    if (opt.body !== undefined && opt.body !== null) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opt.body);
    }
    if (opt.prefer) headers.Prefer = opt.prefer;

    return fetch(restUrl(path), init).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (txt) {
          throw new Error('Supabase ' + res.status + ' ' + txt.slice(0, 160));
        });
      }
      if (init.method === 'GET') return res.json();
      return res.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }

  /* ---- 账号（手机号）→ user_key / 密码 → 加密密钥 ---- */

  function fallbackHash(str) {
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < str.length; i++) {
      h1 = (h1 ^ str.charCodeAt(i)) * 16777619 >>> 0;
      h2 = (h2 + str.charCodeAt(i) * (i + 7)) >>> 0;
    }
    return ('np' + h1.toString(16) + h2.toString(16)).padEnd(40, '0');
  }

  function sha256Hex(str) {
    if (window.crypto && crypto.subtle) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
        .then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (b) {
            return b.toString(16).padStart(2, '0');
          }).join('');
        });
    }
    state.cryptoOK = false;
    return Promise.resolve(fallbackHash(str));
  }

  // 账号命名空间：只由手机号决定 —— 同一手机号在任意设备共享同一批云端记录
  function accountKey(phone) {
    return sha256Hex('jianji-acct|' + phone);
  }

  // 内容加密密钥：由「密码 + 手机号」派生 —— 密码不正确就无法解密云端内容
  function deriveKey(password, phone) {
    if (!(window.crypto && crypto.subtle)) { state.cryptoOK = false; return Promise.resolve(null); }
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: enc.encode('jianji-acct|' + phone), iterations: 120000, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
        );
      });
  }

  function encryptContent(plain) {
    if (!state.cryptoKey) return Promise.resolve('PLAIN:' + utf8ToB64(plain));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, state.cryptoKey, new TextEncoder().encode(plain))
      .then(function (ct) { return bytesToB64(iv) + '.' + bytesToB64(new Uint8Array(ct)); });
  }

  function decryptContent(cipher) {
    if (!cipher) return Promise.resolve({ title: '', body: '', tags: [] });
    if (cipher.indexOf('PLAIN:') === 0) {
      return Promise.resolve(JSON.parse(b64ToUtf8(cipher.slice(6))));
    }
    if (!state.cryptoKey) return Promise.reject(new Error('缺少解密密钥'));
    var parts = cipher.split('.');
    if (parts.length !== 2) return Promise.reject(new Error('密文格式错误'));
    return crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(parts[0]) }, state.cryptoKey, b64ToBytes(parts[1])
    ).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }

  /* ======================================================================
     6. 同步引擎（按 id 合并，updated_at 新者胜）
     ====================================================================== */

  function noteToRow(n) {
    var plain = JSON.stringify({ title: n.title, body: n.body, tags: n.tags, cat: n.cat || '', lead: n.lead || 0, pinned: !!n.pinned });
    return encryptContent(plain).then(function (cipher) {
      return {
        id: n.id,
        user_key: state.userKey,
        cipher: cipher,
        remind_at: n.remind_at || null,
        remind_title: n.remind_at ? (n.title || '笔记提醒').slice(0, 60) : null,
        remind_fired: !!n.remind_fired,
        deleted: !!n.deleted,
        created_at: n.created_at,
        updated_at: n.updated_at
      };
    });
  }

  function rowToNote(row, content) {
    return {
      id: row.id,
      title: content.title || '',
      body: content.body || '',
      tags: Array.isArray(content.tags) ? content.tags : [],
      cat: boardOf(content.cat) ? content.cat : '',
      lead: Number(content.lead) > 0 ? Number(content.lead) : 0,
      pinned: !!content.pinned,
      created_at: row.created_at || nowISO(),
      updated_at: row.updated_at || row.created_at || nowISO(),
      remind_at: row.remind_at || null,
      remind_fired: !!row.remind_fired,
      deleted: !!row.deleted,
      dirty: false
    };
  }

  function mergeRemote(rows) {
    var chain = Promise.resolve(false);
    rows.forEach(function (row) {
      chain = chain.then(function (failed) {
        return decryptContent(row.cipher).then(function (content) {
          var remote = rowToNote(row, content);
          var local = findNote(row.id);
          if (!local) {
            state.notes.push(remote);
          } else {
            var lt = Date.parse(local.updated_at) || 0;
            var rt = Date.parse(remote.updated_at) || 0;
            if (rt > lt) {
              // 云端更新：整体覆盖本地副本（保留 dirty=false）
              Object.assign(local, remote);
            }
            // 本地更新：保留本地，dirty 仍为 true，稍后推送
          }
          return failed;
        }).catch(function () { return true; });
      });
    });
    return chain;
  }

  function pushDirty() {
    var dirty = state.notes.filter(function (n) { return n.dirty; });
    if (!dirty.length) return Promise.resolve(0);
    return Promise.all(dirty.map(noteToRow)).then(function (rows) {
      var chunks = [];
      for (var i = 0; i < rows.length; i += 50) chunks.push(rows.slice(i, i + 50));
      return chunks.reduce(function (p, chunk) {
        return p.then(function () {
          return rest(CONFIG.NOTES_TABLE + '?on_conflict=id', {
            method: 'POST',
            body: chunk,
            prefer: 'resolution=merge-duplicates,return=minimal'
          });
        });
      }, Promise.resolve()).then(function () {
        dirty.forEach(function (n) { n.dirty = false; });
        return rows.length;
      });
    });
  }

  function syncNow(reason, opts) {
    opts = opts || {};
    if (!state.userKey || !cloudConfigured()) return Promise.resolve(false);
    if (state.syncing) return Promise.resolve(false);
    if (!navigator.onLine) { setSyncUI('offline'); return Promise.resolve(false); }

    state.syncing = true;
    setSyncUI('syncing');
    var table = CONFIG.NOTES_TABLE + '?user_key=eq.' + encodeURIComponent(state.userKey) + '&select=*';
    var failedDecrypt = false;

    return rest(table)
      .then(function (rows) { return mergeRemote(rows || []); })
      .then(function (failed) { failedDecrypt = failed; return pushDirty(); })
      .then(function (pushed) {
        state.lastSync = Date.now();
        lsSet(LS.lastSync, String(state.lastSync));
        state.decryptWarned = false;
        if (reason === 'manual') toast('同步完成，已上传 ' + pushed + ' 条变更');
      })
      .catch(function (err) {
        if (reason === 'manual' || reason === 'connect') toast('同步失败：' + err.message, 5000);
        console.warn('[jianji] sync failed', err);
      })
      .then(function () {
        state.syncing = false;
        saveLocal();
        render();
        setSyncUI();
        if (failedDecrypt && !state.decryptWarned) {
          state.decryptWarned = true;
          toast('有云端笔记无法解密：登录密码可能与另一端不一致', 5000);
        }
        return true;
      });
  }

  function schedulePush() {
    if (!state.userKey || !cloudConfigured()) return;
    clearTimeout(state.pushTimer);
    state.pushTimer = setTimeout(function () { syncNow('auto'); }, CONFIG.PUSH_DEBOUNCE_MS);
  }

  // 登录 / 注册：首次登录即完成注册（该手机号下若已有数据会被拉取回来）
  function connectAccount(phone, password) {
    var p = String(phone || '').trim();
    var pw = String(password || '');
    if (!/^1[3-9]\d{9}$/.test(p)) { toast('请输入正确的 11 位手机号'); return Promise.resolve(false); }
    if (pw.length < 6) { toast('密码至少 6 位'); return Promise.resolve(false); }
    if (!cloudConfigured()) { toast('请先在 script.js 顶部填写 Supabase 配置'); return Promise.resolve(false); }

    return accountKey(p).then(function (key) {
      state.account = p;
      state.secret = pw;
      state.userKey = key;
      return deriveKey(pw, p);
    }).then(function (k) {
      state.cryptoKey = k;
      lsSet(LS.account, p);
      lsSet(LS.secret, pw);
      // 本机现有笔记视为待上传：首次登录即把它们归入该账号
      state.notes.forEach(function (n) { n.dirty = true; });
      saveLocal();
      closeLoginGate();
      refreshSheet();
      toast('已登录，正在同步该账号的数据…');
      return syncNow('connect');
    });
  }

  // 云端是否可用：已配置 Supabase 且非本地文件打开
  function cloudUsable() {
    return cloudConfigured() && location.protocol !== 'file:';
  }

  function openLoginGate() {
    if (!cloudUsable()) return;
    el.loginGate.hidden = false;
    el.gatePhone.value = state.account || '';
    el.gatePassword.value = '';
    setTimeout(function () { (state.account ? el.gatePassword : el.gatePhone).focus(); }, 80);
  }

  function closeLoginGate() {
    el.loginGate.hidden = true;
  }

  function disconnectAccount() {
    state.account = '';
    state.secret = '';
    state.userKey = '';
    state.cryptoKey = null;
    state.lastSync = 0;
    lsDel(LS.account);
    lsDel(LS.secret);
    lsDel(LS.lastSync);
    closeSheet();
    refreshSheet();
    setSyncUI();
    toast('已退出登录，本机数据保留');
    openLoginGate();
  }

  function initCloud() {
    if (!cloudConfigured()) { state.cryptoOK = true; return Promise.resolve(); }
    if (!state.account || !state.secret) return Promise.resolve();
    return accountKey(state.account).then(function (key) {
      state.userKey = key;
      return deriveKey(state.secret, state.account);
    }).then(function (k) {
      state.cryptoKey = k;
      return syncNow('init', { silent: true });
    });
  }

  /* ======================================================================
     7. 提醒与通知
     ====================================================================== */

  function notifySupported() { return 'Notification' in window; }

  function notifyPermission() {
    try { return notifySupported() ? Notification.permission : 'denied'; } catch (e) { return 'denied'; }
  }

  function showNotification(title, body, tag) {
    var options = {
      body: body || '',
      tag: tag || 'jianji',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      renotify: true,
      requireInteraction: true,
      vibrate: [80, 40, 80],
      data: { tag: tag || '' }
    };

    function fallback() {
      try {
        new Notification(title, options);
        return true;
      } catch (e) {
        toast('提醒到点：' + title + (body ? ' · ' + body : ''), 6000);
        return false;
      }
    }

    if (notifyPermission() !== 'granted') {
      toast('提醒到点：' + title + (body ? ' · ' + body : ''), 6000);
      return Promise.resolve(false);
    }
    if ('serviceWorker' in navigator) {
      return navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && reg.showNotification) {
          return reg.showNotification(title, options).then(function () { return true; });
        }
        return fallback();
      }).catch(function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  function requestNotifyPermission() {
    if (!notifySupported()) { toast('当前环境不支持系统通知（需 https 部署）'); return Promise.resolve(false); }
    if (notifyPermission() === 'granted') { toast('通知权限已开启'); return Promise.resolve(true); }
    if (notifyPermission() === 'denied') { toast('通知已被拒绝，请在系统/浏览器设置中手动开启'); return Promise.resolve(false); }
    return Notification.requestPermission().then(function (p) {
      refreshSheet();
      if (p === 'granted') toast('通知权限已开启');
      else toast('未授予通知权限，提醒将改为页面内提示');
      return p === 'granted';
    });
  }

  // 实际提醒时刻 = 事项时间 - 提前量（分钟）
  function remindTime(n) {
    var t = Date.parse(n.remind_at);
    if (isNaN(t)) return NaN;
    return t - (Number(n.lead) || 0) * 60000;
  }

  function checkReminders() {
    var now = Date.now();
    var changed = false;
    state.notes.forEach(function (n) {
      if (n.deleted || !n.remind_at || n.remind_fired) return;
      var t = remindTime(n);
      if (isNaN(t) || t > now) return;
      n.remind_fired = true;
      n.updated_at = nowISO();
      n.dirty = true;
      changed = true;
      // 超过 12 小时才打开 APP：视为错过的提醒，静默标记，避免一次弹出大量通知
      if (now - t < 12 * 3600 * 1000) {
        var sub = truncate(n.body, 80);
        if (!sub) sub = (Number(n.lead) ? leadLabel(n.lead) + ' · ' : '') + '事项时间 ' + fmtTime(n.remind_at);
        showNotification(n.title || '日程提醒', sub, n.id);
      }
    });
    if (changed) { saveLocal(); schedulePush(); render(); }
  }

  function startReminderLoop() {
    setInterval(checkReminders, CONFIG.REMIND_TICK_MS);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) checkReminders();
    });
  }

  /* ---- 可选：Web Push（真后台通知，需 https + 可选函数）---- */

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;
  }

  // Service Worker 就绪（8 秒超时，避免 file:// 或注册失败时永久等待）
  function swReady() {
    return new Promise(function (resolve, reject) {
      if (!('serviceWorker' in navigator)) { reject(new Error('不支持 Service Worker')); return; }
      var timer = setTimeout(function () { reject(new Error('Service Worker 未就绪')); }, 8000);
      navigator.serviceWorker.ready.then(function (reg) {
        clearTimeout(timer);
        resolve(reg);
      }, function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function saveSubscription(sub) {
    var json = sub.toJSON();
    var endpoint = json.endpoint;
    var id = uuid();
    return rest(CONFIG.SUBS_TABLE + '?endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' })
      .catch(function () { return null; })
      .then(function () {
        return rest(CONFIG.SUBS_TABLE, {
          method: 'POST',
          body: [{
            id: id,
            user_key: state.userKey,
            endpoint: endpoint,
            p256dh: (json.keys && json.keys.p256dh) || '',
            auth: (json.keys && json.keys.auth) || '',
            user_agent: navigator.userAgent.slice(0, 200)
          }],
          prefer: 'return=minimal'
        });
      });
  }

  function enablePush() {
    if (!state.userKey) { toast('请先登录账号'); return Promise.resolve(false); }
    if (!pushSupported()) { toast('当前环境不支持后台推送（需 https 且浏览器支持 Push）'); return Promise.resolve(false); }
    if (!CONFIG.VAPID_PUBLIC_KEY) { toast('请在 script.js 中填写 VAPID_PUBLIC_KEY'); return Promise.resolve(false); }
    if (notifyPermission() !== 'granted') {
      return requestNotifyPermission().then(function (ok) { return ok ? enablePush() : false; });
    }
    return swReady().then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return sub;
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(CONFIG.VAPID_PUBLIC_KEY)
        });
      });
    }).then(saveSubscription).then(function () {
      state.pushEnabled = true;
      lsSet(LS.push, '1');
      el.pushToggle.checked = true;
      toast('后台推送已开启');
      refreshSheet();
      return true;
    }).catch(function (err) {
      toast('开启后台推送失败：' + err.message, 4000);
      return false;
    });
  }

  function disablePush() {
    state.pushEnabled = false;
    lsDel(LS.push);
    el.pushToggle.checked = false;
    if (!pushSupported()) { refreshSheet(); return Promise.resolve(); }
    return swReady().then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      return rest(CONFIG.SUBS_TABLE + '?endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' })
        .catch(function () { return null; })
        .then(function () { return sub.unsubscribe(); });
    }).then(function () {
      toast('已关闭后台推送');
      refreshSheet();
    }).catch(function () { refreshSheet(); });
  }

  /* ======================================================================
     8. 渲染
     ====================================================================== */

  function visibleNotes() {
    var q = state.query.trim().toLowerCase();
    var list = state.notes.filter(function (n) { return !n.deleted; });
    if (state.activeBoard) list = list.filter(function (n) { return n.cat === state.activeBoard; });
    if (state.activeTag) list = list.filter(function (n) { return n.tags.indexOf(state.activeTag) >= 0; });
    if (q) {
      list = list.filter(function (n) {
        return (n.title + '\n' + n.body + '\n' + n.tags.join(' ')).toLowerCase().indexOf(q) >= 0;
      });
    }
    return list.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0);
    });
  }

  function allTags() {
    var map = {};
    state.notes.forEach(function (n) {
      if (n.deleted) return;
      n.tags.forEach(function (t) { map[t] = (map[t] || 0) + 1; });
    });
    return Object.keys(map).sort(function (a, b) { return map[b] - map[a] || a.localeCompare(b); })
      .map(function (t) { return { tag: t, count: map[t] }; });
  }

  var PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v5"/></svg>';

  function cardHtml(n) {
    var b = boardOf(n.cat);
    var board = b ? '<span class="chip board">' + escapeHtml(b.name) + '</span>' : '';
    var tags = n.tags.map(function (t) {
      return '<span class="chip tag">' + escapeHtml(t) + '</span>';
    }).join('');
    var remind = '';
    if (n.remind_at) {
      remind = '<span class="chip remind' + (n.remind_fired ? ' done' : '') + '">' +
        (n.remind_fired ? '提醒已过 ' : '提醒 ') + escapeHtml(fmtTime(n.remind_at)) +
        (Number(n.lead) ? ' · ' + escapeHtml(leadLabel(n.lead)) : '') + '</span>';
    }
    var excerpt = truncate(n.body, 90);
    var foot = (board || tags || remind) ? '<div class="nc-foot">' + board + tags + remind + '</div>' : '';
    return '<li class="note-card' + (n.id === state.editingId ? ' active' : '') +
      (b ? ' has-board' : '') + (n.pinned ? ' pinned' : '') + '" data-id="' + n.id + '"' +
      (b ? ' style="--bc:' + b.color + '"' : '') + '>' +
      '<div class="nc-head">' + (n.pinned ? '<span class="nc-pin">' + PIN_SVG + '</span>' : '') +
      '<h3>' + (escapeHtml(n.title) || '无标题') + '</h3>' +
      '<span class="nc-time">' + escapeHtml(fmtTime(n.updated_at)) + '</span></div>' +
      '<p class="nc-excerpt' + (excerpt ? '' : ' is-empty') + '">' + (escapeHtml(excerpt) || '无正文') + '</p>' +
      foot +
      '</li>';
  }

  function renderList() {
    var list = visibleNotes();
    el.noteList.innerHTML = list.map(cardHtml).join('');
    el.emptyState.hidden = list.length > 0;
    var hasFilter = !!state.query.trim() || !!state.activeTag || !!state.activeBoard;
    el.listStat.textContent = hasFilter
      ? '筛选到 ' + list.length + ' 条'
      : '共 ' + list.length + ' 条笔记';
  }

  // 板块筛选条：只展示有笔记的板块
  function renderBoardFilter() {
    var counts = {};
    state.notes.forEach(function (n) {
      if (n.deleted || !n.cat) return;
      counts[n.cat] = (counts[n.cat] || 0) + 1;
    });
    var used = BOARDS.filter(function (b) { return counts[b.id]; });
    if (!used.length) {
      state.activeBoard = '';
      el.boardBar.hidden = true;
      el.boardBar.innerHTML = '';
      return;
    }
    el.boardBar.hidden = false;
    el.boardBar.innerHTML = used.map(function (b) {
      return '<button class="board-chip' + (b.id === state.activeBoard ? ' on' : '') + '" data-board="' + b.id +
        '" style="--bc:' + b.color + '" type="button"><span class="bc-dot"></span>' +
        escapeHtml(b.name) + ' ' + counts[b.id] + '</button>';
    }).join('');
  }

  // 编辑器里的板块选择（含「无」）
  function renderBoardPick(cur) {
    var html = '<button class="board-pick-chip' + (!cur ? ' on' : '') + '" data-board="" type="button">无</button>';
    html += BOARDS.map(function (b) {
      return '<button class="board-pick-chip' + (cur === b.id ? ' on' : '') + '" data-board="' + b.id +
        '" style="--bc:' + b.color + '" type="button"><span class="bc-dot"></span>' + escapeHtml(b.name) + '</button>';
    }).join('');
    el.boardPick.innerHTML = html;
  }

  function renderTags() {
    var tags = allTags();
    if (!tags.length) { el.tagBar.hidden = true; el.tagBar.innerHTML = ''; return; }
    el.tagBar.hidden = false;
    el.tagBar.innerHTML = tags.map(function (t) {
      return '<button class="tag-chip' + (t.tag === state.activeTag ? ' on' : '') +
        '" data-tag="' + escapeHtml(t.tag) + '" type="button">' + escapeHtml(t.tag) + ' ' + t.count + '</button>';
    }).join('');
  }

  /* ---- 日历视图 ---- */

  // 把带提醒的笔记按自然日分组：{ 'YYYY-MM-DD': [note, ...] }，组内按时间升序
  function remindMap() {
    var map = {};
    state.notes.forEach(function (n) {
      if (n.deleted || !n.remind_at) return;
      var d = new Date(n.remind_at);
      if (isNaN(d.getTime())) return;
      var k = dayKey(d);
      if (!map[k]) map[k] = [];
      map[k].push(n);
    });
    Object.keys(map).forEach(function (k) {
      map[k].sort(function (a, b) { return Date.parse(a.remind_at) - Date.parse(b.remind_at); });
    });
    return map;
  }

  function renderCalendar() {
    if (state.listMode !== 'calendar') return;
    var y = state.calYear, m = state.calMonth;   // m: 0-11
    el.calTitle.textContent = y + '年' + (m + 1) + '月';

    var map = remindMap();
    var todayK = todayKey();

    // 生成 6 行 × 7 列所需的日期格子（含上下月补位）
    var cells = [];
    var firstDow = new Date(y, m, 1).getDay();
    var dim = new Date(y, m + 1, 0).getDate();
    var prevDim = new Date(y, m, 0).getDate();
    var i;
    for (i = firstDow - 1; i >= 0; i--) {
      cells.push({ d: prevDim - i, muted: true, date: new Date(y, m - 1, prevDim - i) });
    }
    for (i = 1; i <= dim; i++) cells.push({ d: i, muted: false, date: new Date(y, m, i) });
    var tail = (7 - cells.length % 7) % 7;
    for (i = 1; i <= tail; i++) cells.push({ d: i, muted: true, date: new Date(y, m + 1, i) });

    el.calGrid.innerHTML = cells.map(function (c) {
      var key = dayKey(c.date);
      var items = map[key] || [];
      var dots = '';
      if (items.length) {
        var show = Math.min(items.length, 4);
        var html = '';
        for (var j = 0; j < show; j++) {
          var bj = boardOf(items[j].cat);
          html += '<span class="cal-dot' + (items[j].remind_fired ? ' done' : '') + '"' +
            (bj ? ' style="--bc:' + bj.color + '"' : '') + '></span>';
        }
        if (items.length > show) html += '<span class="cal-dot more">+' + (items.length - show) + '</span>';
        dots = '<span class="cal-dots">' + html + '</span>';
      }
      var cls = 'cal-cell' + (c.muted ? ' muted' : '') +
        (key === todayK ? ' today' : '') + (key === state.calSelected ? ' selected' : '');
      return '<button class="' + cls + '" type="button" data-date="' + key + '" ' +
        'aria-label="' + (c.date.getMonth() + 1) + '月' + c.d + '日' + (items.length ? '，' + items.length + ' 项日程' : '') + '">' +
        '<span class="cal-day">' + c.d + '</span>' + dots + '</button>';
    }).join('');

    renderCalAgenda(map);
  }

  // 选中日期的日程清单
  function renderCalAgenda(map) {
    var key = state.calSelected;
    var list = map[key] || [];
    var p = key.split('-');
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var wd = '日一二三四五六'.charAt(dt.getDay());

    el.calAgendaTitle.textContent = (dt.getMonth() + 1) + '月' + dt.getDate() + '日 周' + wd +
      (list.length ? ' · ' + list.length + ' 项日程' : '');

    if (!list.length) {
      el.calAgenda.innerHTML = '<li class="cal-empty">这一天没有日程，点右下角「+」新建并设置提醒</li>';
      return;
    }

    el.calAgenda.innerHTML = list.map(function (n) {
      var d = new Date(n.remind_at);
      var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      var b = boardOf(n.cat);
      var sub = truncate(n.body, 30) || (n.tags.length ? '#' + n.tags.join(' #') : '');
      return '<li class="cal-item' + (n.remind_fired ? ' past' : '') + '" data-id="' + n.id + '"' +
        (b ? ' style="--bc:' + b.color + '"' : '') + '>' +
        '<span class="ci-time">' + hm + '</span>' +
        '<div class="ci-main"><h4>' + (escapeHtml(n.title) || '无标题') + '</h4>' +
        (sub ? '<p>' + escapeHtml(sub) + '</p>' : '') + '</div>' +
        (b ? '<span class="ci-board">' + escapeHtml(b.name) + '</span>' : '') + '</li>';
    }).join('');
  }

  /* ---- 当日日程·放大查看 ---- */

  function openDaySheet() {
    el.daySheet.hidden = false;
    el.dayMask.hidden = false;
    renderDaySheet();
  }

  function closeDaySheet() {
    el.daySheet.hidden = true;
    el.dayMask.hidden = true;
  }

  function renderDaySheet() {
    var key = state.calSelected;
    var list = remindMap()[key] || [];
    var p = key.split('-');
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var wd = '日一二三四五六'.charAt(dt.getDay());
    el.dayTitle.textContent = (dt.getMonth() + 1) + '月' + dt.getDate() + '日 周' + wd;

    if (!list.length) {
      el.dayList.innerHTML = '<li class="cal-empty">这一天没有日程，可点下方按钮新建</li>';
      return;
    }

    el.dayList.innerHTML = list.map(function (n) {
      var d = new Date(n.remind_at);
      var hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
      var b = boardOf(n.cat);
      var body = truncate(n.body, 140);
      var lead = Number(n.lead) ? '<span class="ci-lead">' + escapeHtml(leadLabel(n.lead)) + '提醒</span>' : '';
      return '<li class="cal-item big' + (n.remind_fired ? ' past' : '') + '" data-id="' + n.id + '"' +
        (b ? ' style="--bc:' + b.color + '"' : '') + '>' +
        '<span class="ci-time">' + hm + '</span>' +
        '<div class="ci-main"><h4>' + (escapeHtml(n.title) || '无标题') + '</h4>' +
        '<div class="ci-tags">' + (b ? '<span class="ci-board">' + escapeHtml(b.name) + '</span>' : '') + lead + '</div>' +
        (body ? '<p>' + escapeHtml(body) + '</p>' : '') + '</div></li>';
    }).join('');
  }

  // 在选中日期新建一条带该日提醒的笔记
  function newNoteOnDay() {
    var note = createNote();
    var d = new Date(state.calSelected + 'T09:00');
    if (!isNaN(d.getTime())) note.remind_at = d.toISOString();
    state.notes.push(note);
    saveLocal();
    closeDaySheet();
    openEditor(note.id);
    toast('已新建 ' + state.calSelected + ' 的日程，记得填写内容');
  }

  // 根据 listMode 切换「列表 / 日历」两套 UI 的显示
  function syncListMode() {
    var cal = state.listMode === 'calendar';
    el.btnViewList.classList.toggle('on', !cal);
    el.btnViewCalendar.classList.toggle('on', cal);
    el.btnViewList.setAttribute('aria-selected', String(!cal));
    el.btnViewCalendar.setAttribute('aria-selected', String(cal));

    el.searchRow.hidden = cal;
    el.listStat.hidden = cal;
    el.noteList.hidden = cal;
    el.calendarView.hidden = !cal;

    if (cal) {
      el.tagBar.hidden = true;
      el.boardBar.hidden = true;
      el.emptyState.hidden = true;
    } else {
      el.emptyState.hidden = visibleNotes().length > 0;
    }
  }

  function setListMode(mode) {
    if (state.listMode === mode) return;
    state.listMode = mode;
    render();
  }

  function shiftCalMonth(delta) {
    var m = state.calMonth + delta;
    var y = state.calYear + Math.floor(m / 12);
    state.calYear = y;
    state.calMonth = ((m % 12) + 12) % 12;
    renderCalendar();
  }

  function backToToday() {
    var now = new Date();
    state.calYear = now.getFullYear();
    state.calMonth = now.getMonth();
    state.calSelected = todayKey();
    renderCalendar();
  }

  function render() {
    renderTags();
    renderBoardFilter();
    renderList();
    renderCalendar();
    syncListMode();
  }

  function setSyncUI(phase) {
    var text = '';
    var cls = '';
    var pending = state.notes.filter(function (n) { return n.dirty && !n.deleted; }).length;

    if (!cloudConfigured()) {
      text = '本地模式 · 数据仅保存在本机（未配置 Supabase）';
    } else if (!state.userKey) {
      text = '未登录 · 点击设置登录后自动同步';
    } else if (!navigator.onLine) {
      text = '离线中 · ' + pending + ' 条待上传';
      cls = 'is-warn';
    } else if (phase === 'syncing' || state.syncing) {
      text = '正在同步…';
    } else if (pending) {
      text = '待上传 ' + pending + ' 条';
    } else {
      text = '云端已同步';
      cls = 'is-ok';
    }

    el.statusText.textContent = text;
    el.statusBar.className = 'statusbar' + (cls ? ' ' + cls : '');
    el.statusTime.textContent = state.lastSync ? '上次同步 ' + fmtTime(new Date(state.lastSync)) : '';
    el.btnSync.classList.toggle('spinning', !!(phase === 'syncing' || state.syncing));
  }

  function maskPhone(p) {
    return p && p.length === 11 ? p.slice(0, 3) + '****' + p.slice(7) : (p || '');
  }

  function refreshSheet() {
    var cloud = cloudConfigured()
      ? '云端：已配置（' + String(CONFIG.SUPABASE_URL).replace(/^https:\/\//, '') + '）<br>账号：' +
        (state.userKey ? '已登录 ' + maskPhone(state.account) : '未登录') +
        '<br>上次同步：' + (state.lastSync ? fmtFull(new Date(state.lastSync).toISOString()) : '尚未同步')
      : '未检测到 Supabase 配置，当前为纯本地模式。请在 script.js 顶部填写 SUPABASE_URL 与 SUPABASE_ANON_KEY。';
    if (cloudConfigured() && !state.cryptoOK) {
      cloud += '<br><strong>注意：当前环境不支持浏览器加密（需 https），云端内容将以明文形式存储。</strong>';
    }
    el.cloudState.innerHTML = cloud;

    var loggedIn = !!state.userKey;
    el.btnOpenLogin.hidden = loggedIn;
    el.btnDisconnect.hidden = !loggedIn;
    el.btnForceSync.hidden = !loggedIn;

    var perm = notifyPermission();
    el.notifyState.textContent = !notifySupported()
      ? '当前环境不支持系统通知（用 https 打开或安装到桌面后可用）'
      : '通知权限：' + (perm === 'granted' ? '已允许' : perm === 'denied' ? '已拒绝（需到系统设置中开启）' : '未授权');

    el.pushToggle.checked = state.pushEnabled;
    el.pushToggle.disabled = !CONFIG.VAPID_PUBLIC_KEY;

    el.envState.innerHTML =
      '运行环境：' + (location.protocol === 'file:' ? '本地文件（file://，同步/通知受限）' : location.host || location.protocol) +
      '<br>Service Worker：' + ('serviceWorker' in navigator ? (navigator.serviceWorker.controller ? '已启用' : '可注册（刷新后生效）') : '不支持') +
      '<br>后台推送：' + (pushSupported() ? (CONFIG.VAPID_PUBLIC_KEY ? '可用' : '未配置 VAPID 公钥') : '不支持') +
      '<br>本机笔记：' + state.notes.filter(function (n) { return !n.deleted; }).length + ' 条';
  }

  /* ======================================================================
     9. 编辑器
     ====================================================================== */

  function isDesktop() { return window.matchMedia('(min-width: 860px)').matches; }

  function applyLayout() {
    var desktop = isDesktop();
    if (desktop) {
      el.paneList.hidden = false;
      el.paneEditor.hidden = false;
      el.paneEditor.classList.toggle('no-note', !state.editingId);
      el.editorEmpty.hidden = !!state.editingId;
    } else {
      el.paneEditor.classList.remove('no-note');
      el.editorEmpty.hidden = true;
      el.paneList.hidden = state.view === 'editor';
      el.paneEditor.hidden = state.view !== 'editor';
    }
    el.fab.hidden = false;
  }

  function openEditor(id) {
    var note = id ? findNote(id) : null;
    if (id && (!note || note.deleted)) return;
    state.editingId = note ? note.id : null;
    state.view = 'editor';

    el.editTitle.value = note ? note.title : '';
    el.editBody.value = note ? note.body : '';
    el.editTags.value = note ? note.tags.join(' ') : '';
    renderBoardPick(note ? note.cat : '');
    el.editRemind.value = note && note.remind_at ? toLocalInput(note.remind_at) : '';
    el.editLead.value = String(note ? (Number(note.lead) || 0) : 0);
    el.btnDelete.hidden = !note;
    updatePinBtn(note);
    renderRemindHint(note);

    if (note) {
      el.editMeta.textContent = '创建 ' + fmtFull(note.created_at) + ' · 修改 ' + fmtFull(note.updated_at);
    } else {
      el.editMeta.textContent = '新笔记';
    }

    applyLayout();
    render();
    if (!isDesktop()) window.scrollTo(0, 0);
    if (!note) setTimeout(function () { el.editTitle.focus(); }, 60);
  }

  function updatePinBtn(note) {
    el.btnPin.classList.toggle('on', !!(note && note.pinned));
    el.btnPin.hidden = !note;
  }

  function renderRemindHint(note) {
    var v = el.editRemind.value;
    if (!v) { el.remindHint.textContent = note && note.remind_fired ? '提醒已触发' : '未设置提醒'; return; }
    var d = new Date(v);
    if (isNaN(d.getTime())) { el.remindHint.textContent = ''; return; }
    var lead = Number(el.editLead.value) || 0;
    var eff = new Date(d.getTime() - lead * 60000);
    var past = eff.getTime() <= Date.now();
    el.remindHint.textContent = (lead ? leadLabel(lead) + '，' : '') +
      (past ? '提醒时间已过，保存后会立即提醒' : '将于 ' + fmtFull(eff.toISOString()) + ' 提醒') +
      (notifyPermission() === 'granted' ? '' : '（尚未开启通知权限，将显示页面内提示）');
  }

  function backToList() {
    el.editBody.blur();
    commitEditor(true);
    state.view = 'list';
    state.editingId = null;
    applyLayout();
    render();
  }

  // 把编辑区内容写回当前笔记。keep 表示保留当前选中（仅用于自动保存）
  function commitEditor(closeIt) {
    var id = state.editingId;
    if (!id) return null;
    var note = findNote(id);
    if (!note) return null;

    var title = el.editTitle.value.trim();
    var body = el.editBody.value;
    var tags = parseTags(el.editTags.value);
    var lead = Number(el.editLead.value) || 0;
    var remindInput = el.editRemind.value;
    var remindAt = null;
    if (remindInput) {
      var d = new Date(remindInput);
      if (!isNaN(d.getTime())) remindAt = d.toISOString();
    }

    var changed = note.title !== title || note.body !== body ||
      note.tags.join(' ') !== tags.join(' ') || (note.remind_at || '') !== (remindAt || '') ||
      (Number(note.lead) || 0) !== lead;
    if (note.remind_at !== remindAt || (Number(note.lead) || 0) !== lead) note.remind_fired = false;

    if (!changed) { if (closeIt) pruneBlank(); return note; }

    note.title = title;
    note.body = body;
    note.tags = tags;
    note.lead = lead;
    note.remind_at = remindAt;
    note.updated_at = nowISO();
    note.dirty = true;
    saveLocal();

    if (closeIt) pruneBlank();
    render();
    setSyncUI();
    schedulePush();
    return note;
  }

  function queueAutoSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      var note = commitEditor(false);
      if (note) el.editMeta.textContent = '创建 ' + fmtFull(note.created_at) + ' · 修改 ' + fmtFull(note.updated_at);
      renderRemindHint(note);
    }, 500);
  }

  function deleteCurrent() {
    var note = findNote(state.editingId);
    if (!note) return;
    if (!window.confirm('确定删除「' + (note.title || '无标题') + '」？')) return;
    note.deleted = true;
    note.updated_at = nowISO();
    note.dirty = true;
    saveLocal();
    state.view = 'list';
    state.editingId = null;
    applyLayout();
    render();
    setSyncUI();
    schedulePush();
    toast('已删除，云端同步后另一台设备也会移除');
  }

  /* ======================================================================
     10. 设置面板
     ====================================================================== */

  function openSheet() {
    el.sheet.hidden = false;
    el.sheetMask.hidden = false;
    refreshSheet();
  }

  function closeSheet() {
    el.sheet.hidden = true;
    el.sheetMask.hidden = true;
  }

  /* ---- 主题 ---- */

  function applyTheme(mode) {
    var resolved = mode;
    if (mode === 'auto') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    el.html.setAttribute('data-theme', resolved);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      if (i === 0) {
        metas[i].removeAttribute('media');
        metas[i].setAttribute('content', THEME_COLOR[resolved] || THEME_COLOR.light);
      } else {
        metas[i].parentNode.removeChild(metas[i]);
      }
    }
  }

  function initTheme() {
    var saved = lsGet(LS.theme, 'auto');
    applyTheme(saved);
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function () { if (lsGet(LS.theme, 'auto') === 'auto') applyTheme('auto'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return saved;
  }

  /* ---- 导入导出 ---- */

  function exportBackup() {
    var data = {
      app: 'jianji-notepad',
      version: 1,
      exported_at: nowISO(),
      notes: state.notes
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'jianji-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('已导出 ' + state.notes.length + ' 条记录');
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result)); }
      catch (e) { toast('文件格式错误，无法解析'); return; }
      var incoming = (data && data.notes) || (Array.isArray(data) ? data : []);
      if (!Array.isArray(incoming)) { toast('未找到 notes 数组'); return; }
      var added = 0, updated = 0;
      incoming.forEach(function (raw) {
        var n = normalizeNote(raw);
        if (!n) return;
        n.dirty = true;
        var local = findNote(n.id);
        if (!local) { state.notes.push(n); added++; return; }
        if ((Date.parse(n.updated_at) || 0) > (Date.parse(local.updated_at) || 0)) {
          Object.assign(local, n);
          updated++;
        }
      });
      saveLocal();
      render();
      setSyncUI();
      schedulePush();
      toast('导入完成：新增 ' + added + ' 条，更新 ' + updated + ' 条');
    };
    reader.readAsText(file);
  }

  /* ======================================================================
     11. 事件绑定与启动
     ====================================================================== */

  function bindEvents() {
    // 顶栏
    el.btnSync.addEventListener('click', function () {
      if (!cloudConfigured()) { toast('未配置 Supabase，当前为纯本地模式'); return; }
      if (!state.userKey) { openSheet(); syncNow('manual'); return; }
      syncNow('manual');
    });
    el.btnSettings.addEventListener('click', openSheet);
    el.btnCloseSheet.addEventListener('click', closeSheet);
    el.sheetMask.addEventListener('click', closeSheet);
    el.btnTheme.addEventListener('click', function () {
      var cur = el.html.getAttribute('data-theme');
      var next = cur === 'dark' ? 'light' : 'dark';
      lsSet(LS.theme, next);
      applyTheme(next);
      toast(next === 'dark' ? '已切换深色模式' : '已切换浅色模式');
    });

    // 列表
    el.fab.addEventListener('click', function () {
      var note = createNote();
      state.notes.push(note);
      saveLocal();
      openEditor(note.id);
    });

    el.noteList.addEventListener('click', function (e) {
      var li = e.target.closest('.note-card');
      if (!li) return;
      openEditor(li.getAttribute('data-id'));
    });

    el.searchInput.addEventListener('input', function () {
      state.query = el.searchInput.value;
      el.btnClearSearch.hidden = !state.query;
      renderList();
    });
    el.btnClearSearch.addEventListener('click', function () {
      el.searchInput.value = '';
      state.query = '';
      el.btnClearSearch.hidden = true;
      renderList();
    });

    el.tagBar.addEventListener('click', function (e) {
      var chip = e.target.closest('.tag-chip');
      if (!chip) return;
      var tag = chip.getAttribute('data-tag');
      state.activeTag = state.activeTag === tag ? '' : tag;
      render();
    });

    el.boardBar.addEventListener('click', function (e) {
      var chip = e.target.closest('.board-chip');
      if (!chip) return;
      var bid = chip.getAttribute('data-board');
      state.activeBoard = state.activeBoard === bid ? '' : bid;
      render();
    });

    // 列表 / 日历 视图切换
    el.btnViewList.addEventListener('click', function () { setListMode('list'); });
    el.btnViewCalendar.addEventListener('click', function () { setListMode('calendar'); });

    // 日历：月份切换 / 回到今天 / 选择某天 / 点日程进详情
    el.calPrev.addEventListener('click', function () { shiftCalMonth(-1); });
    el.calNext.addEventListener('click', function () { shiftCalMonth(1); });
    el.calTitle.addEventListener('click', backToToday);
    el.calGrid.addEventListener('click', function (e) {
      var cell = e.target.closest('.cal-cell');
      if (!cell) return;
      var key = cell.getAttribute('data-date');
      state.calSelected = key;
      var p = key.split('-');
      var y = Number(p[0]), m = Number(p[1]) - 1;
      if (y !== state.calYear || m !== state.calMonth) {
        state.calYear = y;
        state.calMonth = m;
      }
      renderCalendar();
    });
    el.calAgenda.addEventListener('click', function (e) {
      var item = e.target.closest('.cal-item');
      if (!item) return;
      openEditor(item.getAttribute('data-id'));
    });

    // 当日日程放大查看
    el.btnExpandDay.addEventListener('click', openDaySheet);
    el.btnCloseDay.addEventListener('click', closeDaySheet);
    el.dayMask.addEventListener('click', closeDaySheet);
    el.dayList.addEventListener('click', function (e) {
      var item = e.target.closest('.cal-item');
      if (!item) return;
      closeDaySheet();
      openEditor(item.getAttribute('data-id'));
    });
    el.btnAddDay.addEventListener('click', newNoteOnDay);

    // 编辑器
    el.btnBack.addEventListener('click', backToList);
    el.editTitle.addEventListener('input', queueAutoSave);
    el.editBody.addEventListener('input', queueAutoSave);
    el.editTags.addEventListener('input', queueAutoSave);
    el.boardPick.addEventListener('click', function (e) {
      var chip = e.target.closest('.board-pick-chip');
      if (!chip) return;
      var note = findNote(state.editingId);
      if (!note) return;
      var bid = chip.getAttribute('data-board') || '';
      bid = boardOf(bid) ? bid : '';
      if ((note.cat || '') === bid) return;
      note.cat = bid;
      note.updated_at = nowISO();
      note.dirty = true;
      saveLocal();
      renderBoardPick(bid);
      render();
      setSyncUI();
      schedulePush();
    });
    el.btnPin.addEventListener('click', function () {
      var note = findNote(state.editingId);
      if (!note) { toast('请先新建或选择一条笔记'); return; }
      note.pinned = !note.pinned;
      note.updated_at = nowISO();
      note.dirty = true;
      saveLocal();
      updatePinBtn(note);
      render();
      setSyncUI();
      schedulePush();
      toast(note.pinned ? '已置顶' : '已取消置顶');
    });
    el.editLead.addEventListener('change', function () {
      var note = findNote(state.editingId);
      renderRemindHint(note);
      queueAutoSave();
    });
    el.editRemind.addEventListener('change', function () {
      var note = findNote(state.editingId);
      if (el.editRemind.value) {
        if (note) { note.remind_fired = false; note.dirty = true; }
        if (notifyPermission() === 'default') requestNotifyPermission();
      } else if (note) {
        note.remind_fired = false;
      }
      renderRemindHint(note);
      queueAutoSave();
    });
    el.btnClearRemind.addEventListener('click', function () {
      el.editRemind.value = '';
      var note = findNote(state.editingId);
      if (note) { note.remind_fired = false; note.dirty = true; }
      renderRemindHint(note);
      queueAutoSave();
      toast('已取消提醒');
    });
    el.btnSave.addEventListener('click', function () {
      clearTimeout(state.saveTimer);
      var note = commitEditor(true);
      if (!note) { backToList(); return; }
      toast('已保存');
      if (!isDesktop()) backToList();
    });
    el.btnDelete.addEventListener('click', deleteCurrent);

    // 快捷键
    document.addEventListener('keydown', function (e) {
      var mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (state.editingId) { clearTimeout(state.saveTimer); commitEditor(false); toast('已保存'); }
      } else if (e.key === 'Escape') {
        if (!el.sheet.hidden) closeSheet();
        else if (state.view === 'editor' && !isDesktop()) backToList();
      }
    });

    // 登录门
    el.gateSubmit.addEventListener('click', function () {
      connectAccount(el.gatePhone.value, el.gatePassword.value);
    });
    el.gatePassword.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); connectAccount(el.gatePhone.value, el.gatePassword.value); }
    });
    el.gateSkip.addEventListener('click', function () { closeLoginGate(); });

    // 设置面板
    el.btnOpenLogin.addEventListener('click', function () { closeSheet(); openLoginGate(); });
    el.btnDisconnect.addEventListener('click', function () {
      if (!state.userKey) { toast('当前未登录'); return; }
      if (window.confirm('退出登录不会删除本机数据，但会停止云端同步。继续？')) disconnectAccount();
    });
    el.btnForceSync.addEventListener('click', function () {
      if (!state.userKey) { toast('请先登录账号'); return; }
      syncNow('manual');
    });
    el.btnNotify.addEventListener('click', requestNotifyPermission);
    el.btnTestNotify.addEventListener('click', function () {
      requestNotifyPermission().then(function () {
        showNotification('简记测试通知', '如果你看到这条消息，说明通知权限正常。', 'test');
      });
    });
    el.pushToggle.addEventListener('change', function () {
      if (el.pushToggle.checked) enablePush().then(function (ok) { if (!ok) el.pushToggle.checked = state.pushEnabled; });
      else disablePush();
    });
    el.btnExport.addEventListener('click', exportBackup);
    el.btnImport.addEventListener('click', function () { el.importFile.click(); });
    el.importFile.addEventListener('change', function () {
      var f = el.importFile.files && el.importFile.files[0];
      if (f) importBackup(f);
      el.importFile.value = '';
    });
    el.btnInstall.addEventListener('click', function () {
      if (state.installPrompt) {
        state.installPrompt.prompt();
        state.installPrompt.userChoice.then(function () { state.installPrompt = null; });
        return;
      }
      toast('若未自动弹出安装界面：手机浏览器菜单 → 添加到主屏幕；电脑 Chrome 地址栏右侧 → 安装', 6000);
    });

    // 布局与生命周期
    var onResize = function () { applyLayout(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.installPrompt = e;
    });
    window.addEventListener('appinstalled', function () {
      state.installPrompt = null;
      toast('已添加到桌面');
    });

    window.addEventListener('online', function () { setSyncUI(); syncNow('online'); });
    window.addEventListener('offline', function () { setSyncUI(); toast('已离线，编辑会先保存在本机'); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { clearTimeout(state.saveTimer); commitEditor(false); saveLocal(); return; }
      if (state.userKey && Date.now() - state.lastSync > 20000) syncNow('focus');
    });
    window.addEventListener('beforeunload', function () { commitEditor(false); saveLocal(); });

    setInterval(function () {
      if (document.hidden || !state.userKey) return;
      syncNow('interval');
    }, CONFIG.PULL_INTERVAL_MS);
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return; // file:// 下浏览器不允许注册 Service Worker
    navigator.serviceWorker.register('service-worker.js').catch(function (err) {
      console.warn('[jianji] service worker 注册失败', err);
    });
  }

  function init() {
    initTheme();
    loadLocal();
    pruneBlank();
    bindEvents();
    applyLayout();
    render();
    setSyncUI();
    startReminderLoop();
    registerSW();

    // 从桌面快捷方式「新建笔记」进入
    if (new URLSearchParams(location.search).get('action') === 'new') {
      setTimeout(function () { el.fab.click(); }, 300);
    }

    initCloud().then(function () {
      setSyncUI();
      refreshSheet();
      if (CONFIG.PUSH_AUTO && CONFIG.VAPID_PUBLIC_KEY && state.userKey && !state.pushEnabled) enablePush();
      // 未登录：进入应用时先弹登录门，登录后即自动同步
      if (cloudUsable() && !state.userKey) openLoginGate();
    });

    if (location.protocol === 'file:') {
      setTimeout(function () {
        toast('提示：以 file:// 打开时仅本地功能可用。要使用同步与提醒，请部署到 https 后访问。', 6000);
      }, 1500);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
