/* ===== 到期管家 · 数据存储层 =====
 * localStorage 即时写兜底；宿主模式（window.XJ 存在，../../js/sync.js 提供 XJSync）
 * 按 seq 分区协议同步：exp.items 单分区；
 * 独立运行（直接打开模块页）为纯 localStorage，无服务器配置。
 * 数据模型（单分区数组，便于排序/统计）：
 *   item = { id, name, cat, mode:'end'|'dur', start, durN, durUnit:'y'|'m'|'d',
 *            end(留空 = 长期有效，如储值卡), balance, qty, batch, note, done,
 *            flows: [{date, amount(正充负消), balance}] }   flows 仅会员卡常用
 * 备份导出：AndroidBridge.saveBackup(json, fileName)
 */
window.EX = window.EX || {};
window.EX.version = '1.2.0';

(function () {
  'use strict';

  var SECTION = 'exp.items';
  var DATA_KEY = 'ex_items_v1';
  var META_KEY = 'ex_meta_items_v1';

  var CATS = ['家电', '数码', '会员卡', '药品', '食品', '证件', '其他'];
  var CAT_ICONS = { '家电': '🔌', '数码': '📱', '会员卡': '💳', '药品': '💊', '食品': '🍞', '证件': '🪪', '其他': '📦' };

  function emptyMeta() { return { ver: '', ts: 0, dirty: false }; }

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw != null) return JSON.parse(raw);
    } catch (e) { /* 忽略损坏数据 */ }
    return fallback;
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); }
    catch (e) { if (store.onQuota) store.onQuota(); }
  }
  function genVer() {
    var n = new Date();
    function p(x) { x = String(x); return x.length < 2 ? '0' + x : x; }
    return 'v' + n.getFullYear() + p(n.getMonth() + 1) + p(n.getDate()) +
      p(n.getHours()) + p(n.getMinutes()) + p(n.getSeconds()) +
      Math.random().toString(36).slice(2, 6);
  }
  function newId() {
    return 'e' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  }

  /* ---------- 日期工具 ---------- */
  function pad2(x) { x = String(x); return x.length < 2 ? '0' + x : x; }
  function todayStr() {
    var n = new Date();
    return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate());
  }
  function addDuration(dateStr, n, unit) { // n 可为负（回溯推算开始日）
    var parts = dateStr.split('-');
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var day = d.getDate();
    if (unit === 'y') d.setFullYear(d.getFullYear() + n);
    else if (unit === 'm') d.setMonth(d.getMonth() + n);
    else d.setDate(d.getDate() + n);
    if (unit !== 'd' && d.getDate() < day) d.setDate(0);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function diffDays(fromStr, toStr) { // to - from
    var a = fromStr.split('-'), b = toStr.split('-');
    var da = new Date(+a[0], +a[1] - 1, +a[2]);
    var db = new Date(+b[0], +b[1] - 1, +b[2]);
    return Math.round((db - da) / 86400000);
  }

  /* ---------- 规范化 ---------- */
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function normFlows(flows) {
    if (!Array.isArray(flows)) return [];
    var out = [];
    flows.forEach(function (f) {
      if (!f) return;
      if (!isDate(f.date)) return;
      out.push({
        date: f.date,
        amount: Math.round((+f.amount || 0) * 100) / 100,
        balance: (f.balance === '' || f.balance == null) ? null : Math.max(0, Math.round((+f.balance || 0) * 100) / 100)
      });
    });
    out.sort(function (a, b) { return b.date.localeCompare(a.date); });
    return out.slice(0, 100);
  }
  function normItem(it) {
    it = it || {};
    var mode = it.mode === 'dur' ? 'dur' : 'end';
    var end = isDate(it.end) ? it.end : '';
    var start = isDate(it.start) ? it.start : '';
    var durN = Math.round(+it.durN || 0);
    var durUnit = ['y', 'm', 'd'].indexOf(it.durUnit) >= 0 ? it.durUnit : 'y';
    // 由 起始日+时长 重算到期日（仅时长模式）；到期日留空 = 长期有效，不做自动推导
    if (mode === 'dur' && start && durN > 0) end = addDuration(start, durN, durUnit);
    return {
      id: it.id || '',
      name: String(it.name || '').trim().slice(0, 40) || '未命名',
      cat: CATS.indexOf(it.cat) >= 0 ? it.cat : '其他',
      mode: mode,
      start: start,
      durN: durN,
      durUnit: durUnit,
      end: end,
      balance: (it.balance === '' || it.balance == null) ? null : Math.max(0, Math.round((+it.balance || 0) * 100) / 100),
      qty: (it.qty === '' || it.qty == null) ? null : Math.max(0, Math.round(+it.qty || 0)),
      batch: String(it.batch || '').trim().slice(0, 40),
      note: String(it.note || '').slice(0, 300),
      done: !!it.done,
      flows: normFlows(it.flows)
    };
  }

  /* ---------- 主体 ---------- */
  var store = {
    items: [],
    meta: emptyMeta(),
    onChange: null,
    onQuota: null,
    CATS: CATS,
    CAT_ICONS: CAT_ICONS,
    todayStr: todayStr,
    addDuration: addDuration,
    diffDays: diffDays,
    genVer: genVer
  };
  window.EX.store = store;

  function persist() {
    saveJSON(DATA_KEY, store.items);
    saveJSON(META_KEY, store.meta);
  }

  // 远端数据落地（seq 分区协议 write）
  store.adopt = function (arr, ts, ver) {
    store.items = (Array.isArray(arr) ? arr : []).map(normItem).filter(function (r) { return r.id; });
    store.meta = { ver: ver || genVer(), ts: ts || 0, dirty: false };
    persist();
    if (store.onChange) store.onChange();
  };

  store.load = function () {
    var raw = loadJSON(DATA_KEY, []);
    store.items = (Array.isArray(raw) ? raw : []).map(normItem).filter(function (r) { return r.id; });
    var m = loadJSON(META_KEY, null);
    store.meta = (m && typeof m.ts === 'number') ? m : emptyMeta();
    if (store.meta.dirty === undefined) store.meta.dirty = false;
    // 存量数据补版本号：只生成本地版本号不标脏，避免新设备空数据覆盖服务器；
    // 有存量数据时标记待上传
    if (!store.meta.ver) {
      store.meta = { ver: genVer(), ts: Date.now(), dirty: store.items.length > 0 };
      saveJSON(META_KEY, store.meta);
    }
  };

  store.save = persist;

  // 数据版本刷新 + 标脏；数据与 meta 一并落盘（所有写操作都经此持久化）
  store.bump = function () {
    store.meta = { ver: genVer(), ts: Date.now(), dirty: true };
    persist();
    if (window.XJSync) window.XJSync.markDirty(SECTION);
  };

  /* ---------- CRUD ---------- */
  store.item = function (id) {
    for (var i = 0; i < store.items.length; i++) {
      if (store.items[i].id === id) return store.items[i];
    }
    return null;
  };
  store.addItem = function (patch) {
    var it = normItem(patch);
    it.id = newId();
    store.items.push(it);
    store.items = store.items.map(normItem).filter(function (r) { return r.id; });
    store.bump();
    return it.id;
  };
  store.updateItem = function (id, patch) {
    var it = store.item(id);
    if (!it) return;
    Object.keys(patch).forEach(function (k) { if (k !== 'id') it[k] = patch[k]; });
    store.items = store.items.map(normItem).filter(function (r) { return r.id; });
    store.bump();
  };
  store.removeItem = function (id) {
    store.items = store.items.filter(function (it) { return it.id !== id; });
    store.bump();
  };

  /* 续期：以原到期日（已逾期同样按原到期日；无到期日则今天）为基准加 n 个 unit，
   * 得新到期日并记为时长模式，清除已处理标记；flows 保持不变 */
  store.renewItem = function (id, n, unit) {
    var it = store.item(id);
    if (!it) return null;
    var nn = n > 0 ? Math.round(n) : 1;
    var uu = ['y', 'm', 'd'].indexOf(unit) >= 0 ? unit : 'y';
    var base = it.end || todayStr(); // 无到期日项目：续期 = 以今天为基准设定到期日
    var newEnd = addDuration(base, nn, uu);
    store.updateItem(id, {
      start: base,
      mode: 'dur',
      durN: nn,
      durUnit: uu,
      end: newEnd,
      done: false
    });
    return newEnd;
  };

  /* 续期为长期有效：清空到期日（类似储值卡），清除已处理标记；flows 保持不变 */
  store.renewItemForever = function (id) {
    var it = store.item(id);
    if (!it) return false;
    store.updateItem(id, {
      mode: 'end',
      end: '',
      done: false
    });
    return true;
  };

  /* 记一笔充值/消费流水（会员卡等）；balance 有值时同步刷新条目余额 */
  store.addFlow = function (id, date, amount, balance) {
    var it = store.item(id);
    if (!it) return;
    it.flows = normFlows((it.flows || []).concat([{
      date: isDate(date) ? date : todayStr(),
      amount: amount,
      balance: balance === '' || balance == null ? null : balance
    }]));
    if (balance !== '' && balance != null) it.balance = Math.max(0, Math.round((+balance || 0) * 100) / 100);
    store.bump();
  };

  /* ---------- 状态分级 ----------
   * expired  已过期（红）
   * s7       7 天内到期（橙）
   * s30      30 天内到期（黄）
   * ok       其余（灰）
   * done     已处理（置灰）
   */
  store.status = function (it) {
    if (it.done) return 'done';
    if (!it.end) return 'ok';
    var left = store.diffDays(todayStr(), it.end);
    if (left < 0) return 'expired';
    if (left <= 7) return 's7';
    if (left <= 30) return 's30';
    return 'ok';
  };
  store.daysLeft = function (it) {
    return it.end ? store.diffDays(todayStr(), it.end) : null;
  };
  // 排序：未处理优先，按剩余天数升序（已过期最前）；无到期日垫底
  store.sorted = function () {
    return store.items.slice().sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      var da = a.end ? store.daysLeft(a) : 9e9;
      var db = b.end ? store.daysLeft(b) : 9e9;
      return da - db || a.end.localeCompare(b.end) || a.name.localeCompare(b.name);
    });
  };
  // 主页角标：未处理 且 已过期或 7 天内到期
  store.badgeCount = function () {
    var n = 0;
    store.items.forEach(function (it) {
      if (it.done || !it.end) return;
      if (store.daysLeft(it) <= 7) n++;
    });
    return n;
  };
  // 统计
  store.stats = function () {
    var st = { over: 0, s7: 0, s30: 0, all: store.items.length, done: 0 };
    store.items.forEach(function (it) {
      var s = store.status(it);
      if (s === 'expired') st.over++;
      else if (s === 's7') st.s7++;
      else if (s === 's30') st.s30++;
      else if (s === 'done') st.done++;
    });
    return st;
  };
  store.catCounts = function () {
    var out = {};
    CATS.forEach(function (c) { out[c] = 0; });
    store.items.forEach(function (it) { if (out[it.cat] !== undefined) out[it.cat]++; });
    return out;
  };

  /* ---------- 导出 / 导入 ---------- */
  store.exportJSON = function () {
    return JSON.stringify({
      app: window.XJ ? window.XJ.APP : 'mini-family',
      type: 'expiry-mgr',
      version: window.EX.version,
      exportedAt: new Date().toISOString(),
      sections: { items: store.items }
    }, null, 2);
  };
  store.importJSON = function (text) {
    var obj = JSON.parse(text);
    var sec = obj && obj.sections && typeof obj.sections === 'object' ? obj.sections : obj;
    if (!sec || typeof sec !== 'object' || !Array.isArray(sec.items)) throw new Error('文件中没有到期管家数据');
    store.items = sec.items.map(normItem).filter(function (r) { return r.id; });
    store.bump();
    return true;
  };
  store.clearAll = function () {
    store.items = [];
    store.bump();
  };

  /* ---------- 与小家庭服务器同步（seq 分区协议） ---------- */
  if (window.XJSync) {
    window.XJSync.register(SECTION, {
      read: function () { return { ver: store.meta.ver, ts: store.meta.ts, data: store.items }; },
      write: function (data, ts, ver) { store.adopt(data, ts, ver); },
      isDirty: function () { return store.meta.dirty === true; },
      setDirty: function (v) {
        store.meta.dirty = !!v;
        saveJSON(META_KEY, store.meta);
      },
      isEmpty: function (d) { return !Array.isArray(d) || d.length === 0; },
      merge: function (remote) { return window.XJSync.unionById(store.items, remote); }
    });
  }

  store.load();
})();
