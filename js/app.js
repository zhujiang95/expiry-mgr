/* ===== 到期管家 · 界面与交互 ===== */
(function () {
  'use strict';

  var S = window.EX.store;
  var VERSION = window.EX.version;
  var hosted = !!window.XJ;

  /* ---------- 小工具 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtMoney(n) {
    n = +n || 0;
    return n % 1 === 0 ? String(n) : n.toFixed(2);
  }
  function daysText(left) {
    if (left === null) return '长期有效'; // 无到期日（留空）= 长期有效
    if (left < 0) return '已过 ' + Math.abs(left) + ' 天';
    if (left === 0) return '今天到期';
    if (left <= 30) return '剩 ' + left + ' 天';
    if (left <= 365) return '剩 ' + Math.ceil(left / 30) + ' 个月';
    return '剩 ' + (left / 365).toFixed(1) + ' 年';
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------- 确认弹窗 ---------- */
  var modalCb = null;
  function confirmDo(title, msg, danger, cb) {
    $('modalTitle').textContent = title;
    $('modalMsg').textContent = msg;
    $('modalOk').className = danger ? 'danger' : 'primary';
    modalCb = cb;
    $('modalMask').classList.add('show');
  }
  function closeModal() {
    $('modalMask').classList.remove('show');
    modalCb = null;
  }

  /* ---------- 底部弹层 ---------- */
  function openSheet(html) {
    $('sheetBody').innerHTML = html;
    $('sheetMask').classList.add('show');
    var body = $('sheetBody');
    body.scrollTop = 0;
  }
  function closeSheet() { $('sheetMask').classList.remove('show'); }

  /* ---------- 全局状态 ---------- */
  var state = {
    tab: 'home',
    cat: '',        // 类别筛选（''=全部）
    status: 'todo', // todo=待处理 all=全部 done=已处理
    search: '',
    searchOpen: false
  };

  /* ---------- 顶部栏 ---------- */
  function renderHeader() {
    var badge = S.badgeCount();
    var sub;
    if (!S.items.length) sub = '记录一切会过期的东西';
    else if (badge > 0) sub = S.items.length + ' 项 · ' + badge + ' 项需要处理';
    else sub = S.items.length + ' 项 · 暂无临期';
    $('hdrSub').textContent = sub;
    $('btnHome').style.display = hosted ? '' : 'none';
    $('searchRow').style.display = state.searchOpen ? '' : 'none';
    if (state.searchOpen) $('searchInput').focus();
  }

  /* ---------- 列表 ---------- */
  function matches(it) {
    if (state.cat && it.cat !== state.cat) return false;
    if (state.status === 'todo' && it.done) return false;
    if (state.status === 'done' && !it.done) return false;
    if (state.search) {
      var q = state.search.toLowerCase();
      var hay = (it.name + ' ' + (it.note || '') + ' ' + (it.batch || '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }

  function daysClass(it) {
    var st = S.status(it);
    if (st === 'done') return 'done';
    if (st === 'expired') return 'over';
    if (st === 's7') return 's7';
    if (st === 's30') return 's30';
    return 'ok';
  }

  function renderHome() {
    var wrap = $('homeWrap');
    var st = S.stats();
    var cc = S.catCounts();
    var html =
      '<div class="stat-line">' +
      '<div class="stat-box over"><b>' + st.over + '</b><span>已过期</span></div>' +
      '<div class="stat-box s7"><b>' + st.s7 + '</b><span>7天内</span></div>' +
      '<div class="stat-box s30"><b>' + st.s30 + '</b><span>30天内</span></div>' +
      '<div class="stat-box all"><b>' + st.all + '</b><span>全部记录</span></div>' +
      '</div>' +
      '<div class="filter-chips status" id="statusChips">' +
      [['todo', '待处理'], ['all', '全部'], ['done', '已处理']].map(function (p) {
        return '<button data-s="' + p[0] + '" class="' + (state.status === p[0] ? 'on' : '') + '">' + p[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="filter-chips" id="catChips">' +
      '<button data-c="" class="' + (state.cat === '' ? 'on' : '') + '">全部(' + st.all + ')</button>' +
      S.CATS.map(function (c) {
        return '<button data-c="' + c + '" class="' + (state.cat === c ? 'on' : '') + '">' + c + '(' + cc[c] + ')</button>';
      }).join('') + '</div>';

    var list = S.sorted().filter(matches);
    if (!list.length) {
      html += '<div class="empty-tip"><div class="empty-art">⏳</div>' +
        (S.items.length ? '没有符合条件的项目' : '还没有记录<br>点右下角「+ 添加」记一个') + '</div>';
    } else {
      html += list.map(function (it) {
        var left = S.daysLeft(it);
        var cls = daysClass(it);
        if (!it.end && !it.done) cls = 'forever'; // 无到期日 → 长期有效徽标
        var icon = S.CAT_ICONS[it.cat] || '📦';
        var tags = ['<span class="it-cat">' + esc(it.cat) + '</span>'];
        if (it.balance !== null) tags.push('<span class="it-tag balance">余额 ¥' + fmtMoney(it.balance) + '</span>');
        if (it.qty !== null) tags.push('<span class="it-tag">数量 ' + it.qty + '</span>');
        if (it.batch) tags.push('<span class="it-tag">批号 ' + esc(it.batch) + '</span>');
        if (it.flows && it.flows.length) tags.push('<span class="it-tag flows">流水 ' + it.flows.length + ' 笔</span>');
        if (it.note) tags.push('<span class="it-tag">' + esc(it.note.length > 16 ? it.note.slice(0, 16) + '…' : it.note) + '</span>');
        return '<div class="item-card' + (it.done ? ' is-done' : '') + '" data-id="' + it.id + '">' +
          '<div class="it-top">' +
          '<span class="it-icon">' + icon + '</span>' +
          '<div class="it-main"><div class="it-name">' + esc(it.name) + '</div>' +
          '<div class="it-sub">' + (it.end ? '到期 ' + it.end : '长期有效') +
          (it.start ? ' · 自 ' + it.start : '') + '</div></div>' +
          '<div class="it-right"><div class="it-days ' + cls + '">' +
          (it.done ? '已处理' : daysText(left)) + '</div>' +
          '<div class="it-end">' + (cls === 'over' ? '请尽快处理' : '&nbsp;') + '</div></div>' +
          '</div>' +
          (tags.length ? '<div class="it-extra">' + tags.join('') + '</div>' : '') +
          '</div>';
      }).join('');
    }
    wrap.innerHTML = html;
  }

  $('homeWrap').addEventListener('click', function (e) {
    var sChip = e.target.closest('#statusChips button');
    if (sChip) {
      state.status = sChip.getAttribute('data-s');
      renderHome();
      return;
    }
    var cChip = e.target.closest('#catChips button');
    if (cChip) {
      state.cat = cChip.getAttribute('data-c');
      renderHome();
      return;
    }
    var card = e.target.closest('.item-card');
    if (card) openDetail(card.getAttribute('data-id'));
  });

  /* ---------- 添加/编辑表单 ---------- */
  function openForm(id) {
    var it = id ? S.item(id) : null;
    var d = {
      name: it ? it.name : '',
      cat: it ? it.cat : guessCat(''),
      mode: it ? it.mode : 'end',
      start: it ? it.start : '',
      durN: it && it.mode === 'dur' ? it.durN : 1,
      durUnit: it ? it.durUnit : 'y',
      end: it ? it.end : '',
      balance: it && it.balance !== null ? it.balance : '',
      qty: it && it.qty !== null ? it.qty : '',
      batch: it ? it.batch : '',
      note: it ? it.note : ''
    };
    openSheet(
      '<div class="f-title">' + (it ? '编辑「' + esc(it.name) + '」' : '添加记录') + '</div>' +
      '<div class="f-sub">家电保修 / 会员卡余额 / 药品食品效期…都能记</div>' +
      '<div class="f-field"><label>名称 *</label><input class="f-input" id="efName" value="' + esc(d.name) + '" placeholder="如：冰箱保修 / 理发卡 / 阿莫西林"></div>' +
      '<div class="f-field"><label>类别</label><div class="cat-chips" id="efCats">' +
      S.CATS.map(function (c) {
        return '<button data-c="' + c + '" class="' + (c === d.cat ? 'on' : '') + '">' + (S.CAT_ICONS[c] || '📦') + ' ' + c + '</button>';
      }).join('') + '</div></div>' +
      '<div class="f-field"><label>到期方式</label><div class="f-seg" id="efMode">' +
      '<button data-m="end" class="' + (d.mode === 'end' ? 'on' : '') + '">直接填到期日</button>' +
      '<button data-m="dur" class="' + (d.mode === 'dur' ? 'on' : '') + '">开始日 + 时长</button></div></div>' +
      '<div id="efEndWrap" class="f-field" style="display:' + (d.mode === 'end' ? '' : 'none') + '">' +
      '<label>到期日（选填）</label><input class="f-input" id="efEnd" type="date" value="' + esc(d.end) + '" placeholder="留空 = 长期有效"></div>' +
      '<div id="efDurWrap" style="display:' + (d.mode === 'dur' ? '' : 'none') + '">' +
      '<div class="f-row">' +
      '<div class="f-field"><label>开始日（购买/充值/生产日）</label><input class="f-input" id="efStart" type="date" value="' + esc(d.start) + '"></div>' +
      '</div>' +
      '<div class="f-row">' +
      '<div class="f-field"><label>时长</label><input class="f-input" id="efDurN" type="number" min="1" value="' + esc(d.durN) + '"></div>' +
      '<div class="f-field"><label>单位</label><div class="f-seg" id="efUnit">' +
      [['y', '年'], ['m', '月'], ['d', '天']].map(function (u) {
        return '<button data-u="' + u[0] + '" class="' + (d.durUnit === u[0] ? 'on' : '') + '">' + u[1] + '</button>';
      }).join('') + '</div></div>' +
      '</div></div>' +
      '<div id="efExtra"></div>' +
      '<div class="f-field"><label>备注</label><textarea class="f-textarea" id="efNote" maxlength="300">' + esc(d.note) + '</textarea></div>' +
      '<button class="btn primary block f-submit" id="efSave">保存</button>'
    );
    var sheetBody = $('sheetBody');
    renderExtra(sheetBody, d);

    $('efName').focus();
    $('efCats').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-c]');
      if (!b) return;
      d.cat = b.getAttribute('data-c');
      Array.prototype.forEach.call($('efCats').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      renderExtra(sheetBody, d);
    });
    $('efMode').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-m]');
      if (!b) return;
      d.mode = b.getAttribute('data-m');
      Array.prototype.forEach.call($('efMode').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      $('efEndWrap').style.display = d.mode === 'end' ? '' : 'none';
      $('efDurWrap').style.display = d.mode === 'dur' ? '' : 'none';
    });
    $('efUnit').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-u]');
      if (!b) return;
      d.durUnit = b.getAttribute('data-u');
      Array.prototype.forEach.call($('efUnit').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
    });
    $('efSave').addEventListener('click', function () {
      var name = $('efName').value.trim();
      if (!name) { toast('请填写名称'); return; }
      var end = '';
      if (d.mode === 'dur') {
        var start = $('efStart').value;
        var n = Math.round(+$('efDurN').value || 0);
        if (start) {
          if (n <= 0) { toast('时长需大于 0'); return; }
          end = S.addDuration(start, n, d.durUnit);
        }
        // 开始日留空 → 不产生到期日，保存为长期有效
      } else {
        end = $('efEnd').value; // 留空 = 长期有效（如储值卡）
      }
      var patch = {
        name: name, cat: d.cat, mode: d.mode,
        start: d.mode === 'dur' ? $('efStart').value : (d.start || ''),
        durN: Math.round(+$('efDurN').value || 0) || (it ? it.durN : 0),
        durUnit: d.durUnit, end: end,
        balance: d.cat === '会员卡' && $('efBalance') ? ( $('efBalance').value === '' ? null : Math.max(0, +$('efBalance').value || 0) ) : (it ? it.balance : null),
        qty: (d.cat === '药品' || d.cat === '食品') && $('efQty') ? ($('efQty').value === '' ? null : Math.max(0, Math.round(+$('efQty').value || 0))) : (it ? it.qty : null),
        batch: $('efBatch') ? $('efBatch').value.trim() : (it ? it.batch : ''),
        note: $('efNote').value.trim(),
        done: it ? it.done : false
      };
      if (it) { S.updateItem(it.id, patch); toast(end ? '已保存' : '已保存 · 长期有效'); }
      else { S.addItem(patch); toast(end ? '已添加' : '已添加 · 长期有效'); }
      closeSheet();
      refresh();
    });
  }

  function guessCat(name) {
    if (/卡|会员|券/i.test(name)) return '会员卡';
    if (/药|胶囊|口服液|膏/i.test(name)) return '药品';
    return '家电';
  }

  // 类别联动附加字段：会员卡→余额；药品/食品→数量+批号
  function renderExtra(body, d) {
    var old = {};
    ['efBalance', 'efQty', 'efBatch'].forEach(function (k) {
      var el = body.querySelector('#' + k);
      if (el) old[k] = el.value;
    });
    var html = '';
    if (d.cat === '会员卡') {
      html += '<div class="f-field"><label>当前余额 (元，选填)</label>' +
        '<input class="f-input" id="efBalance" type="number" min="0" step="0.01" value="' + esc(old.efBalance !== undefined ? old.efBalance : (d.balance === null ? '' : d.balance)) + '" placeholder="如 300"></div>';
    }
    if (d.cat === '药品' || d.cat === '食品') {
      html += '<div class="f-row">' +
        '<div class="f-field"><label>数量（选填）</label><input class="f-input" id="efQty" type="number" min="0" value="' + esc(old.efQty !== undefined ? old.efQty : (d.qty === null ? '' : d.qty)) + '" placeholder="如 2 盒"></div>' +
        '<div class="f-field"><label>批号（选填）</label><input class="f-input" id="efBatch" value="' + esc(old.efBatch !== undefined ? old.efBatch : d.batch) + '" placeholder="如 2026A05"></div>' +
        '</div>';
    }
    body.querySelector('#efExtra').innerHTML = html;
  }

  /* ---------- 详情 ---------- */
  function openDetail(id) {
    var it = S.item(id);
    if (!it) return;
    var left = S.daysLeft(it);
    var cls = daysClass(it);
    if (!it.end && !it.done) cls = 'forever'; // 无到期日 → 长期有效徽标
    var icon = S.CAT_ICONS[it.cat] || '📦';
    var rows =
      row('类别', esc(it.cat) + ' ' + icon) +
      (it.start ? row('开始日', esc(it.start)) : '') +
      row('到期日', esc(it.end || '长期有效')) +
      row('剩余', '<span class="it-days ' + cls + '">' + (it.done ? '已处理' : daysText(left)) + '</span>') +
      (it.balance !== null ? row('余额', '¥' + fmtMoney(it.balance)) : '') +
      (it.qty !== null ? row('数量', String(it.qty)) : '') +
      (it.batch ? row('批号', esc(it.batch)) : '') +
      (it.note ? row('备注', esc(it.note)) : '');
    var flowsHtml = '';
    if (it.balance !== null || (it.flows && it.flows.length)) {
      var rows2 = (it.flows || []).map(function (f) {
        var plus = f.amount >= 0;
        return '<div class="flow-row">' +
          '<span class="fr-date">' + esc(f.date) + '</span>' +
          '<span class="fr-amount ' + (plus ? 'plus' : 'minus') + '">' + (plus ? '+' : '') + fmtMoney(f.amount) + ' 元</span>' +
          '<span class="fr-bal">' + (f.balance === null ? '—' : '余 ¥' + fmtMoney(f.balance)) + '</span>' +
          '</div>';
      }).join('');
      flowsHtml = '<div class="d-sec-title">充值 / 消费流水</div>' +
        (rows2 || '<div class="f-hint">暂无流水，可在下方记一笔</div>') +
        '<div class="flow-add">' +
        '<input class="f-input" id="flDate" type="date" value="' + esc(S.todayStr()) + '" style="flex:none;width:130px">' +
        '<input class="f-input" id="flAmount" type="number" step="0.01" placeholder="金额，消费填负数">' +
        '<input class="f-input" id="flBal" type="number" min="0" step="0.01" placeholder="处理后余额" style="flex:none;width:110px">' +
        '<button class="btn sm primary" id="flAdd">记</button>' +
        '</div>';
    }
    openSheet(
      '<div class="f-title">' + esc(it.name) + '</div>' +
      '<div class="f-sub">' + (it.done ? '已处理' : '') + '</div>' +
      '<div class="d-info-row-group" style="display:contents">' + rows + '</div>' +
      flowsHtml +
      '<div class="d-acts">' +
      '<button class="btn" id="dtRenew">续期</button>' +
      '<button class="btn" id="dtDone">' + (it.done ? '取消处理' : '标记已处理') + '</button>' +
      '<button class="btn" id="dtEdit">编辑</button>' +
      '<button class="btn danger" id="dtDel">删除</button>' +
      '</div>' +
      '<div class="f-hint">「续期」＝ 可选时长从当前到期日顺延，也可设为长期有效；无到期日项目续期＝以今天为基准设定到期日。</div>'
    );
    if ($('flAdd')) $('flAdd').addEventListener('click', function () {
      var amount = +$('flAmount').value || 0;
      if (!amount) { toast('请填写金额'); return; }
      var bal = $('flBal').value === '' ? null : Math.max(0, +$('flBal').value || 0);
      S.addFlow(it.id, $('flDate').value, amount, bal);
      toast('流水已记');
      openDetail(it.id);
      refresh();
    });
    if ($('dtRenew')) $('dtRenew').addEventListener('click', function () {
      openRenewSheet(it);
    });
    $('dtDone').addEventListener('click', function () {
      S.updateItem(it.id, { done: !it.done });
      toast(it.done ? '已恢复为待处理' : '已标记处理');
      closeSheet();
      refresh();
    });
    $('dtEdit').addEventListener('click', function () { closeSheet(); openForm(it.id); });
    $('dtDel').addEventListener('click', function () {
      confirmDo('删除记录', '删除「' + it.name + '」？', true, function () {
        S.removeItem(it.id);
        toast('已删除');
        closeSheet();
        refresh();
      });
    });
    function row(label, val) {
      return '<div class="d-info-row"><div class="ir-label">' + label + '</div><div class="ir-val">' + val + '</div></div>';
    }
  }

  /* ---------- 续期：弹层选时长 ---------- */
  var RENEW_OPTS = [
    { n: 1, u: 'm', label: '1个月' },
    { n: 3, u: 'm', label: '3个月' },
    { n: 6, u: 'm', label: '6个月' },
    { n: 1, u: 'y', label: '1年' },
    { n: 2, u: 'y', label: '2年' },
    { n: 3, u: 'y', label: '3年' },
    { f: true, label: '长期' }
  ];
  // 默认预选：与原时长（时长模式的 durN/durUnit）匹配的选项，无匹配则 1 年
  function defaultRenewIdx(it) {
    if (it.mode === 'dur' && it.durN > 0) {
      for (var i = 0; i < RENEW_OPTS.length; i++) {
        var o = RENEW_OPTS[i];
        if (!o.f && o.n === it.durN && o.u === it.durUnit) return i;
      }
    }
    return 3; // 1年
  }

  function openRenewSheet(it) {
    var sel = defaultRenewIdx(it);
    var base = it.end || S.todayStr(); // 基准：原到期日（已逾期同）；无到期日用今天
    openSheet(
      '<div class="f-title">续期「' + esc(it.name) + '」</div>' +
      '<div class="f-sub">' + (it.end
        ? '以当前到期日 ' + it.end + ' 为基准顺延（已逾期同样按原到期日算）'
        : '当前长期有效，将以今天 ' + base + ' 为基准设定到期日') + '</div>' +
      '<div class="cat-chips" id="rnOpts">' +
      RENEW_OPTS.map(function (o, i) {
        return '<button data-i="' + i + '" class="' + (i === sel ? 'on' : '') + '">' + o.label + '</button>';
      }).join('') + '</div>' +
      '<div class="f-hint" id="rnHint"></div>' +
      '<button class="btn primary block f-submit" id="rnGo">确定续期</button>'
    );
    function syncHint() {
      var o = RENEW_OPTS[sel];
      $('rnGo').textContent = o.f ? '设为长期有效' : '确定续期';
      $('rnHint').textContent = o.f
        ? '将清空到期日，该项目变为长期有效（类似储值卡）。'
        : '新到期日：' + S.addDuration(base, o.n, o.u);
    }
    syncHint();
    $('rnOpts').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]');
      if (!b) return;
      sel = +b.getAttribute('data-i');
      Array.prototype.forEach.call($('rnOpts').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      syncHint();
    });
    $('rnGo').addEventListener('click', function () {
      var o = RENEW_OPTS[sel];
      if (o.f) {
        S.renewItemForever(it.id);
        toast('已设为长期有效');
      } else {
        var newEnd = S.renewItem(it.id, o.n, o.u);
        toast('已续期到 ' + newEnd);
      }
      closeSheet();
      refresh();
    });
  }

  /* ---------- 我的 ---------- */
  function syncStatusText() {
    if (hosted) {
      var server = window.XJ.getServer();
      return server ? ('数据由「小家庭」统一管理 · ' + server) : '数据由「小家庭」统一管理（配置服务器后自动同步）';
    }
    return '独立运行 · 数据仅保存在本设备浏览器';
  }
  function renderMe() {
    $('meWrap').innerHTML =
      '<div class="me-card">' +
      '<div class="mc-head">数据同步</div>' +
      '<div class="me-item"><span class="mi-icon">🔄</span><div class="mi-main">同步状态<div class="mi-sub">' + esc(syncStatusText()) + '</div></div></div>' +
      '<div class="me-item"><span class="mi-icon">☁️</span><div class="mi-main">多端共享<div class="mi-sub">' + (hosted ? '数据统一保存在小家庭的数据服务，手机与电脑自动同步' : '在「小家庭」中添加本模块后，数据可在手机与电脑间同步') + '</div></div></div>' +
      (hosted ? '<div class="me-item" id="opHome"><span class="mi-icon">🏠</span><div class="mi-main">返回小家庭<div class="mi-sub">回到小家庭主屏幕</div></div><span class="mi-arrow">›</span></div>' : '') +
      '</div>' +
      '<div class="me-card">' +
      '<div class="mc-head">数据管理</div>' +
      '<div class="me-item" id="opExport"><span class="mi-icon">📤</span><div class="mi-main">导出备份<div class="mi-sub">JSON 全量备份</div></div><span class="mi-arrow">›</span></div>' +
      '<div class="me-item" id="opImport"><span class="mi-icon">📥</span><div class="mi-main">导入恢复<div class="mi-sub">从备份 JSON 文件恢复</div></div><span class="mi-arrow">›</span></div>' +
      '<div class="me-item danger" id="opClear"><span class="mi-icon">🗑</span><div class="mi-main">清空数据<div class="mi-sub">删除全部记录，谨慎操作</div></div><span class="mi-arrow">›</span></div>' +
      '</div>' +
      '<div class="me-card"><div class="me-about">到期管家 v' + VERSION + '<br>小家庭 · 保质期 / 保修期 / 会员卡到期与余额<br>红＝已过期 · 橙＝7 天内 · 黄＝30 天内</div></div>';
    var el;
    if ((el = $('opHome'))) el.addEventListener('click', function () { location.href = '../../index.html'; });
    $('opExport').addEventListener('click', exportBackup);
    $('opImport').addEventListener('click', function () { $('importInput').click(); });
    $('opClear').addEventListener('click', function () {
      confirmDo('清空数据', '将删除全部到期记录并同步到其他设备，确定？', true, function () {
        S.clearAll();
        toast('已清空');
        refresh();
      });
    });
  }

  function exportBackup() {
    var name = 'expiry-mgr_' + S.todayStr().replace(/-/g, '') + '_v' + VERSION + '.json';
    var json = S.exportJSON();
    if (window.AndroidBridge && window.AndroidBridge.saveBackup) {
      try {
        window.AndroidBridge.saveBackup(json, name);
        toast('已保存到 bak 目录：' + name);
        return;
      } catch (e) { /* 回退浏览器下载 */ }
    }
    var blob = new Blob([json], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('已下载备份文件');
  }
  $('importInput').addEventListener('change', function () {
    var file = this.files[0];
    this.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        S.importJSON(reader.result);
        toast('导入成功');
        refresh();
      } catch (e) {
        toast('导入失败：' + (e && e.message ? e.message : '文件格式不正确'));
      }
    };
    reader.readAsText(file);
  });

  /* ---------- 标签页 / 搜索 ---------- */
  function switchTab(tab) {
    state.tab = tab;
    ['home', 'me'].forEach(function (t) {
      $('view-' + t).classList.toggle('active', t === tab);
      $('tab-' + t).classList.toggle('on', t === tab);
    });
    $('fabCol').style.display = tab === 'home' ? '' : 'none';
    refresh();
  }
  $('tab-home').addEventListener('click', function () { switchTab('home'); });
  $('tab-me').addEventListener('click', function () { switchTab('me'); });

  $('btnSearch').addEventListener('click', function () {
    state.searchOpen = !state.searchOpen;
    if (!state.searchOpen) {
      state.search = '';
      $('searchInput').value = '';
      refresh();
    }
    renderHeader();
  });
  $('searchInput').addEventListener('input', function () {
    state.search = this.value.trim();
    renderHome();
  });

  $('fab').addEventListener('click', function () { openForm(null); });

  /* ---------- 弹层关闭 ---------- */
  $('sheetMask').addEventListener('click', function (e) {
    if (e.target === this) closeSheet();
  });
  $('modalCancel').addEventListener('click', closeModal);
  $('modalOk').addEventListener('click', function () {
    var cb = modalCb;
    closeModal();
    if (cb) cb();
  });
  $('btnHome').addEventListener('click', function () { location.href = '../../index.html'; });

  /* ---------- 总刷新 ---------- */
  function refresh() {
    renderHeader();
    if (state.tab === 'home') renderHome();
    else renderMe();
  }
  S.onChange = refresh;

  /* ---------- 启动 ---------- */
  function boot() {
    $('dataVer').textContent = 'v' + VERSION;
    if (window.XJSync) window.XJSync.init();
    switchTab('home');
  }
  boot();
})();
