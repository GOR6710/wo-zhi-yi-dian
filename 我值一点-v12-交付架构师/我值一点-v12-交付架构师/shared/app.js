/* =============== script block 0 =============== */


// Tab switching + FAB visibility

document.querySelectorAll('.tab-item').forEach(item => {

  item.addEventListener('click', function() {

    if (!this.dataset.tab) return;

    const tab = this.dataset.tab;

    if (tab === 'profile') { openProfile(); }

    document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));

    this.classList.add('active');

    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    const tc = document.getElementById('tab-' + tab);

    if (tc) {

      tc.classList.add('active');

      tc.scrollTop = 0;

    }

    // 任务栏内悬浮发布按钮：仅在任务栏显示
    const taskPubFab = document.getElementById('taskPublishFab');
    if (taskPubFab) {
      if (tab === 'task') taskPubFab.classList.remove('hidden');
      else taskPubFab.classList.add('hidden');
    }

    // 恢复底部值圈 FAB 默认高亮
    const fabEl = document.getElementById('fab');
    if (fabEl) {
      fabEl.classList.remove('dim');
      fabEl.classList.remove('active');
    }

  });

});



// ===== V11 新增：置顶搜索栏交互 =====

// 点击签到图标 → 切换到签到 tab-content

function openSignin() {

  document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));

  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  const tc = document.getElementById('tab-signin');

  if (tc) {

    tc.classList.add('active');

    tc.scrollTop = 0;

  }

  // 同步签到页面数据
  if (typeof syncSigninPage === 'function') syncSigninPage();

  // 同步底部 tab 不高亮任何（因为签到不在底部）

  const fabEl = document.getElementById('fab');

  if (fabEl) {
    fabEl.classList.add('dim');
    fabEl.classList.remove('active');
  }

  // 签到页不显示任务栏悬浮发布按钮
  const taskPubFab = document.getElementById('taskPublishFab');
  if (taskPubFab) taskPubFab.classList.add('hidden');

}

// ===== V11: 值圈 =====
function openCircleTab() {
  document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  const tc = document.getElementById('tab-circle');
  if (tc) {
    tc.classList.add('active');
    tc.scrollTop = 0;
  }
  // 重置为圈内
  switchCircleTab('inner');
  // 值圈页不显示任务栏悬浮发布按钮
  const taskPubFab = document.getElementById('taskPublishFab');
  if (taskPubFab) taskPubFab.classList.add('hidden');
  // 底部值圈 FAB 高亮为橙色
  const fabEl = document.getElementById('fab');
  if (fabEl) {
    fabEl.classList.remove('dim');
    fabEl.classList.add('active');
  }
}

function switchCircleTab(mode) {
  const inner = document.getElementById('circleTabInner');
  const outer = document.getElementById('circleTabOuter');
  if (!inner || !outer) return;
  if (mode === 'inner') {
    inner.classList.add('active');
    outer.classList.remove('active');
  } else {
    // 圈外暂不开放
    alert('🚧 圈外为公共动态区域，暂未开放\\n敬请期待后续版本');
  }
}

// 打开发布任务编辑器（V11: 任务栏悬浮按钮）
function openTaskPublish() {
  document.getElementById('taskModal').classList.add('show');
}

// 值圈互动
function toggleCircleLike(el) {
  const countSpan = el.querySelector('.like-count');
  if (el.classList.contains('liked')) {
    el.classList.remove('liked');
    if (countSpan) {
      const c = parseInt(countSpan.textContent || '0');
      countSpan.textContent = Math.max(0, c - 1);
    }
  } else {
    el.classList.add('liked');
    if (countSpan) {
      const c = parseInt(countSpan.textContent || '0');
      countSpan.textContent = c + 1;
    }
    // 真实数据：点赞+1积分（防刷每日上限可后续加）
    REAL_DATA.user.points += 1;
    syncRealDataToUI();
  }
}

let circleCurrentCard = null;
let circleCurrentActionEl = null;

function commentCirclePost(el) {
  const card = el.closest('.circle-note-card');
  if (!card) return;
  circleCurrentCard = card;
  circleCurrentActionEl = el;

  // 填充动态内容
  const postHtml = card.querySelector('.circle-note-header').outerHTML +
                   card.querySelector('.circle-note-title').outerHTML +
                   card.querySelector('.circle-note-content').outerHTML;
  document.getElementById('commentModalPost').innerHTML = postHtml;

  // 初始化评论列表
  const list = document.getElementById('commentModalList');
  list.innerHTML = '<h4>评论</h4>' + getCircleCommentItems(card);

  document.getElementById('circleCommentInput').value = '';
  document.getElementById('circleCommentModal').classList.add('show');
}

function getCircleCommentItems(card) {
  const id = card.getAttribute('data-note-id');
  const defaults = {
    n1: [
      { name: '李雪', text: '共情式提问确实很受用，已加入本周实践清单。', time: '2026-07-10 15:02' },
      { name: '张工程师', text: '销售+心理学，底层能力值得深挖。', time: '2026-07-10 16:30' },
      { name: '刘经理', text: '下周一例会可以分享给大家。', time: '2026-07-10 18:05' }
    ],
    n2: [
      { name: '王大锤', text: '期待你的内部分享， checklist 能发我吗？', time: '2026-07-10 11:20' }
    ],
    n3: []
  };
  const items = defaults[id] || [];
  if (!items.length) return '<div style="text-align:center;color:#9ca3af;font-size:13px;padding:20px">暂无评论，快来抢沙发吧～</div>';
  return items.map(item => '<div class="circle-comment-item"><div class="circle-comment-avatar">' + item.name[0] + '</div><div class="circle-comment-main"><div class="circle-comment-author">' + item.name + '</div><div class="circle-comment-text">' + escapeHtml(item.text) + '</div><div class="circle-comment-time">' + item.time + '</div></div></div>').join('');
}

function submitCircleComment() {
  const input = document.getElementById('circleCommentInput');
  const text = input.value.trim();
  if (!text) return;
  if (!circleCurrentCard || !circleCurrentActionEl) return;

  const list = document.getElementById('commentModalList');
  const newComment = document.createElement('div');
  newComment.className = 'circle-comment-item';
  const now = new Date();
  const timeStr = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0') + ' ' + String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  newComment.innerHTML = '<div class="circle-comment-avatar">王</div><div class="circle-comment-main"><div class="circle-comment-author">王大锤</div><div class="circle-comment-text">' + escapeHtml(text) + '</div><div class="circle-comment-time">' + timeStr + '</div></div></div>';
  if (list.children.length > 1) list.insertBefore(newComment, list.children[1]);
  else list.appendChild(newComment);
  input.value = '';

  // 更新卡片评论数
  const countSpan = circleCurrentActionEl.querySelector('.comment-count');
  if (countSpan) {
    const c = parseInt(countSpan.textContent || '0');
    countSpan.textContent = c + 1;
  }

  // 真实数据：评论+2积分
  REAL_DATA.user.points += 2;
  syncRealDataToUI();
  showToast('✅ 评论已发布 +2 积分');
}

function shareCirclePost(el) {
  const card = el.closest('.circle-note-card');
  if (!card) return;
  circleCurrentCard = card;
  circleCurrentActionEl = el;

  const postHtml = card.querySelector('.circle-note-header').outerHTML +
                   card.querySelector('.circle-note-title').outerHTML +
                   card.querySelector('.circle-note-content').outerHTML;
  document.getElementById('shareModalPost').innerHTML = postHtml;

  document.getElementById('circleShareModal').classList.add('show');
}

function doCircleShare(target) {
  if (!circleCurrentCard || !circleCurrentActionEl) return;

  const targetNames = { circle: '我的值圈', wechat: '微信私信', moments: '朋友圈' };
  const targetName = targetNames[target] || '我的值圈';

  if (target === 'circle') {
    circleCurrentActionEl.classList.add('shared');
  }

  // 真实数据：分享+3积分
  REAL_DATA.user.points += 3;
  REAL_DATA.user.shareCount += 1;
  REAL_DATA.updateRadar();
  syncRealDataToUI();

  closeModal('circleShareModal');
  showToast('🔗 已转发至' + targetName + ' +3 积分');
}

// 值圈发布图片暂存（dataURL数组）
let _circlePostImages = [];

function handleCirclePostImages(input) {
  if (!input || !input.files) return;
  const preview = document.getElementById('circlePostPreview');
  Array.from(input.files).forEach(file => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = function(e) {
      const url = e.target.result;
      _circlePostImages.push(url);
      renderCirclePostPreview();
    };
    reader.readAsDataURL(file);
  });
  input.value = '';
}

function renderCirclePostPreview() {
  const preview = document.getElementById('circlePostPreview');
  if (!preview) return;
  preview.innerHTML = _circlePostImages.map((url, idx) => {
    return '<div class="circle-preview-item"><img src="' + url + '"><button class="circle-preview-remove" onclick="removeCirclePostImage(' + idx + ')">×</button></div>';
  }).join('');
}

function removeCirclePostImage(idx) {
  _circlePostImages.splice(idx, 1);
  renderCirclePostPreview();
}

function publishCirclePost() {
  const input = document.getElementById('circlePostInput');
  const content = input ? input.value.trim() : '';
  if (!content && _circlePostImages.length === 0) {
    alert('请输入动态内容或上传图片后再发布');
    return;
  }
  const feed = document.getElementById('circleFeed');
  if (!feed) return;
  const now = new Date();
  const timeStr = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0') + ' ' + String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const postId = 'n-new-' + Date.now();
  let imagesHtml = '';
  if (_circlePostImages.length > 0) {
    imagesHtml = '<div class="circle-note-images">' + _circlePostImages.map(url => '<div class="circle-note-img" style="padding:0;overflow:hidden"><img src="' + url + '" style="width:100%;height:100%;object-fit:cover"></div>').join('') + '</div>';
  }
  const newCard = document.createElement('div');
  newCard.className = 'circle-note-card';
  newCard.setAttribute('data-note-id', postId);
  newCard.innerHTML = '<div class="circle-note-header"><div class="circle-avatar">王</div><div class="circle-note-meta"><div class="circle-note-author">王大锤<span class="circle-note-company">华胜科技 · 销售部</span></div><div class="circle-note-time">📅 ' + timeStr + '</div></div></div><div class="circle-note-title">📝 我的动态</div><div class="circle-note-content">' + escapeHtml(content) + '</div>' + imagesHtml + '<div class="circle-note-actions"><span class="circle-note-action" onclick="toggleCircleLike(this)">❤️ <span class="like-count">0</span> 赞</span><span class="circle-note-action" onclick="commentCirclePost(this)">💬 <span class="comment-count">0</span> 评论</span><span class="circle-note-action" onclick="shareCirclePost(this)">🔗 转发</span></div>';
  feed.insertBefore(newCard, feed.firstChild);
  input.value = '';
  _circlePostImages = [];
  renderCirclePostPreview();
  // 真实数据：发布动态+5积分 +10经验
  REAL_DATA.user.points += 5;
  REAL_DATA.awardExperience(10);
  REAL_DATA.updateRadar();
  syncRealDataToUI();
  alert('🎉 动态发布成功！\\n+5 积分 · +10 经验');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}



// 点击设置图标 → 弹出系统设置面板

function openSettings() {

  const modal = document.getElementById('settingsModal');

  if (modal) modal.classList.add('show');

}



// 点击搜索框 → 简单占位（实际可接入搜索路由）

function openSearch() {

  alert('🔍 搜索功能\n\n可搜索范围：\n• 任务名称 / 描述\n• 学习笔记\n• 勋章名称\n• 同事姓名（企业端）\n\n（演示版：可后续接入智能搜索）');

}



// ============== V11 我的 数据驾驶舱 JS ==============



// 事件流数据源

const profileEvents = [
  // 🟢 真实数据事件（用户实际操作产生）
  { id: 'r0', date: '注册日', type: 'signin', icon: '🎉 注册', title: '账号创建完成 · 初始值分 100', desc: '欢迎加入我值一点 · 值分初始 100 分 · 积分 0 · 经验 0', fav: true, isReal: true }
];



let profileCurrentFilter = 'all';



// 事件类型 → dot class 映射

const dotClassMap = {

  signin: 'dot-signin', task: 'dot-task', ms: 'dot-ms',

  medal: 'dot-medal', pending: 'dot-pending'

};



// 渲染事件流

function renderProfileTimeline(filter) {

  const container = document.getElementById('profile-timeline');

  if (!container) return;

  let list = filter === 'all' ? [...profileEvents]

    : filter === 'fav' ? profileEvents.filter(e => e.fav)

    : profileEvents.filter(e => e.type === filter);

  // v7: 真实数据置顶
  list.sort((a, b) => (b.isReal ? 1 : 0) - (a.isReal ? 1 : 0));

  if (list.length === 0) {

    container.innerHTML = '<div style="text-align:center;padding:20px 0;color:#bbb;font-size:12px">暂无该类型事件</div>';

    return;

  }

  container.innerHTML = list.map(e => `

    <div class="profile-tl-item" data-id="${e.id}">

      <div class="profile-tl-dot ${dotClassMap[e.type] || 'dot-task'}"></div>

      <div class="profile-tl-head">

        <span class="profile-tl-text"><b>${e.icon}</b> · ${e.title}</span>

        <span style="display:flex;align-items:center;gap:6px">
          ${e.isReal ? '<span class="data-tag data-tag-real"><span class="data-tag-dot real"></span>真实</span>' : '<span class="data-tag data-tag-demo"><span class="data-tag-dot demo"></span>演示</span>'}
          <span class="profile-tl-star" onclick="toggleFav('${e.id}',event)" title="${e.fav ? '取消收藏' : '收藏'}">${e.fav ? '⭐' : '☆'}</span>
        </span>

      </div>

      <div class="profile-tl-meta">${e.desc} · ${e.date}</div>

    </div>

  `).join('');

}



// 切换收藏

function toggleFav(id, ev) {

  ev.stopPropagation();

  const e = profileEvents.find(x => x.id === id);

  if (!e) return;

  e.fav = !e.fav;

  renderProfileTimeline(profileCurrentFilter);

  showToast(e.fav ? '⭐ 已收藏' : '已取消收藏');

}



// pill 筛选

function bindProfileTabs() {

  const tabs = document.getElementById('profile-tt-tabs');

  if (!tabs) return;

  tabs.querySelectorAll('.profile-tt-pill').forEach(pill => {

    pill.addEventListener('click', function() {

      tabs.querySelectorAll('.profile-tt-pill').forEach(p => p.classList.remove('active'));

      this.classList.add('active');

      profileCurrentFilter = this.dataset.filter;

      renderProfileTimeline(profileCurrentFilter);

    });

  });

}



// 4 快捷入口跳转

function openProfileQuick(type) {

  const map = {

    task: { msg: '📋 我的任务\n\n• 已认领: 12 个\n• 已完成: 8 个\n• 进行中: 4 个\n\n（点击底部「任务」Tab 查看详情）' },

    team: { msg: '👥 我的团队\n\n• 部门: 产品创新部\n• 成员: 12 人\n• 我的排名: 第 3 名\n\n（企业端·排行榜可查看完整榜单）' },

    data: { msg: '📊 我的数据 (v10.0 内测初始)\n\n• 值分: 100 (萌芽 Lv.1)\n• 积分: 0\n• 经验: 0 (Lv.1 种子)\n• 成长值: 0\n• 连续签到: 0 天\n\n💡 签到/打卡/完成任务后数据将实时更新' },

    fav: { msg: '⭐ 我的收藏\n\n已为你筛选所有 ⭐ 收藏事件。\n当前共 ' + profileEvents.filter(e => e.fav).length + ' 条收藏\n\n（已自动切到上方「⭐收藏」筛选）' }

  };

  if (type === 'fav') {

    // 自动切到收藏筛选

    const favPill = document.querySelector('.profile-tt-pill[data-filter="fav"]');

    if (favPill) favPill.click();

    return;

  }

  alert(map[type] ? map[type].msg : '该入口暂未开放');

}

// v18: 我的团队状态卡片渲染
function renderProfileTeamStatus() {
  var cardBody = document.getElementById('profileTeamStatusBody');
  var action = document.getElementById('profileTeamStatusAction');
  if (!cardBody || !action) return;
  var u = REAL_DATA.user;
  var hasCompany = u.companyId && u.companyName;
  var hasTeam = u.departmentId && u.departmentName && u.teamAuditStatus === 'approved';
  if (hasTeam) {
    action.textContent = '切换团队';
    var jcText = u.joinCompanyDate ? '入司 ' + u.joinCompanyDate : '';
    var jtText = u.joinTeamDate ? '入团 ' + u.joinTeamDate : '';
    var dateLines = [];
    if (jcText) dateLines.push(jcText);
    if (jtText) dateLines.push(jtText);
    cardBody.innerHTML = '' +
      '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">' +
        '<div style="width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#a78bfa,#7c3aed);display:flex;align-items:center;justify-content:center;font-size:20px;">🏢</div>' +
        '<div style="flex:1;">' +
          '<div style="font-size:15px;font-weight:700;color:#1f2937;">' + u.companyName + '</div>' +
          '<div style="font-size:13px;color:#6b7280;">' + u.departmentName + '</div>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        dateLines.map(function(t) { return '<span style="font-size:11px;color:#7c3aed;background:rgba(124,58,237,0.08);padding:4px 8px;border-radius:8px;">' + t + '</span>'; }).join('') +
      '</div>';
  } else if (u.teamAuditStatus === 'pending') {
    action.textContent = '查看进度';
    cardBody.innerHTML = '<div style="font-size:13px;color:#b45309;line-height:1.6;">⏱ 团队加入申请审核中，请耐心等待。</div>';
  } else {
    action.textContent = hasCompany ? '加入团队' : '先选公司';
    cardBody.innerHTML = '<div style="font-size:13px;color:#6b7280;line-height:1.6;">' + (hasCompany ? '你已加入“' + u.companyName + '”，请选择团队/部门。' : '请先完成公司加入，再选择团队。') + '</div>';
  }
}

// v18: 打开团队加入/切换弹窗
var TEAM_SWITCH_STATE = {
  step: 1,
  department: null,
  joinCompanyDate: '',
  joinTeamDate: ''
};

function openTeamSwitchModal() {
  var modal = document.getElementById('teamSwitchModal');
  if (!modal) return;
  var u = REAL_DATA.user;
  TEAM_SWITCH_STATE.step = 1;
  TEAM_SWITCH_STATE.department = u.departmentId ? getDepartmentById(u.departmentId) : null;
  var today = new Date().toISOString().split('T')[0];
  TEAM_SWITCH_STATE.joinCompanyDate = u.joinCompanyDate || today;
  TEAM_SWITCH_STATE.joinTeamDate = u.joinTeamDate || today;
  renderTeamSwitchStep1();
  modal.classList.add('active');
}

function renderTeamSwitchStep1() {
  var body = document.getElementById('teamSwitchBody');
  var title = document.getElementById('teamSwitchTitle');
  if (!body) return;
  if (title) title.textContent = '选择团队';
  var u = REAL_DATA.user;
  var hasCompany = !!(u.companyId && u.companyName);
  body.innerHTML = '' +
    '<div class="team-switch-card">' +
      '<div class="team-switch-card-title">当前公司</div>' +
      '<div style="font-size:15px;font-weight:700;color:#1f2937;">' + (u.companyName || '未选择公司') + '</div>' +
    '</div>' +
    '<div class="team-switch-card">' +
      '<div class="team-switch-card-title">选择团队/部门 <span style="color:#7c3aed;font-size:12px;font-weight:500;">*</span></div>' +
      '<div class="team-switch-dept-grid">' +
        DEPARTMENT_LIST.map(function(d) {
          var selected = TEAM_SWITCH_STATE.department && TEAM_SWITCH_STATE.department.id === d.id ? 'selected' : '';
          return '<div class="team-switch-dept-card ' + selected + '" data-id="' + d.id + '" onclick="selectTeamSwitchDept(\'' + d.id + '\', this)">' +
            '<div class="team-switch-dept-emoji">' + d.emoji + '</div>' +
            '<div class="team-switch-dept-name">' + d.name + '</div>' +
            '<div class="team-switch-dept-desc">' + d.desc + '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>' +
    '<div class="team-switch-btn-row">' +
      '<button class="team-switch-btn secondary" onclick="closeModal(\'teamSwitchModal\')">取消</button>' +
      '<button class="team-switch-btn primary" id="teamSwitchStep1Next" onclick="renderTeamSwitchStep2()" disabled>下一步</button>' +
    '</div>';
}

function selectTeamSwitchDept(id, el) {
  var d = getDepartmentById(id);
  if (!d) return;
  TEAM_SWITCH_STATE.department = d;
  document.querySelectorAll('.team-switch-dept-card').forEach(function(c) { c.classList.remove('selected'); });
  if (el) el.classList.add('selected');
  var btn = document.getElementById('teamSwitchStep1Next');
  if (btn) btn.disabled = false;
}

function renderTeamSwitchStep2() {
  var body = document.getElementById('teamSwitchBody');
  var title = document.getElementById('teamSwitchTitle');
  if (!body) return;
  if (title) title.textContent = '入司/入团时间';
  body.innerHTML = '' +
    '<div class="team-switch-card">' +
      '<div class="team-switch-card-title">你选择的团队</div>' +
      '<div style="display:flex;align-items:center;gap:10px;">' +
        '<div style="font-size:24px;">' + (TEAM_SWITCH_STATE.department ? TEAM_SWITCH_STATE.department.emoji : '') + '</div>' +
        '<div style="font-size:15px;font-weight:700;color:#1f2937;">' + (TEAM_SWITCH_STATE.department ? TEAM_SWITCH_STATE.department.name : '--') + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="team-switch-card">' +
      '<div class="team-switch-card-title">加入公司时间 <span style="color:#dc3850;">*</span></div>' +
      '<input type="date" class="team-switch-input" id="tsJoinCompanyDate" value="' + TEAM_SWITCH_STATE.joinCompanyDate + '" onchange="updateTeamSwitchDates()"/>' +
    '</div>' +
    '<div class="team-switch-card">' +
      '<div class="team-switch-card-title">加入团队时间 <span style="color:#dc3850;">*</span></div>' +
      '<input type="date" class="team-switch-input" id="tsJoinTeamDate" value="' + TEAM_SWITCH_STATE.joinTeamDate + '" onchange="updateTeamSwitchDates()"/>' +
    '</div>' +
    '<div class="team-switch-card" style="background:#f0fdf4;">' +
      '<div style="font-size:12px;color:#15803d;line-height:1.5;">🌳 这些时间将长期保存，用于计算司龄、团龄，成就树会据此成长。</div>' +
    '</div>' +
    '<div class="team-switch-btn-row">' +
      '<button class="team-switch-btn secondary" onclick="renderTeamSwitchStep1()">上一步</button>' +
      '<button class="team-switch-btn primary" id="teamSwitchSubmitBtn" onclick="submitTeamSwitch()" disabled>提交审核</button>' +
    '</div>';
  updateTeamSwitchDates();
}

function updateTeamSwitchDates() {
  var cInput = document.getElementById('tsJoinCompanyDate');
  var tInput = document.getElementById('tsJoinTeamDate');
  TEAM_SWITCH_STATE.joinCompanyDate = cInput ? cInput.value : '';
  TEAM_SWITCH_STATE.joinTeamDate = tInput ? tInput.value : '';
  var btn = document.getElementById('teamSwitchSubmitBtn');
  if (btn) btn.disabled = !TEAM_SWITCH_STATE.joinCompanyDate || !TEAM_SWITCH_STATE.joinTeamDate;
}

function submitTeamSwitch() {
  var body = document.getElementById('teamSwitchBody');
  var title = document.getElementById('teamSwitchTitle');
  if (!body) return;
  if (title) title.textContent = '提交成功';
  var d = TEAM_SWITCH_STATE.department;
  // 更新用户数据
  if (d) {
    REAL_DATA.user.departmentId = d.id;
    REAL_DATA.user.departmentName = d.name;
    REAL_DATA.user.joinCompanyDate = TEAM_SWITCH_STATE.joinCompanyDate;
    REAL_DATA.user.joinTeamDate = TEAM_SWITCH_STATE.joinTeamDate;
    REAL_DATA.user.teamAuditStatus = 'approved';
    saveUserTeamToStorage({
      departmentId: d.id,
      departmentName: d.name,
      joinCompanyDate: TEAM_SWITCH_STATE.joinCompanyDate,
      joinTeamDate: TEAM_SWITCH_STATE.joinTeamDate,
      teamAuditStatus: 'approved'
    });
    // 加入足迹事件
    addProfileTeamEvent(d.name, TEAM_SWITCH_STATE.joinTeamDate);
  }
  body.innerHTML = '' +
    '<div class="team-switch-success">' +
      '<div class="team-switch-success-icon">✓</div>' +
      '<h3>申请已提交</h3>' +
      '<p>团队：' + (d ? d.name : '--') + '<br/>入团时间：' + TEAM_SWITCH_STATE.joinTeamDate + '<br/>审核通过后将同步更新团队信息。</p>' +
      '<div class="team-switch-btn-row" style="margin-top:24px;">' +
        '<button class="team-switch-btn primary" onclick="closeModal(\'teamSwitchModal\');syncRealDataToUI();">知道了</button>' +
      '</div>' +
    '</div>';
  // 模拟自动通过
  setTimeout(function() {
    renderProfileTeamStatus();
    syncRealDataToUI();
  }, 300);
}

function addProfileTeamEvent(deptName, joinDate) {
  try {
    var evt = {
      id: 'evt_team_' + Date.now(),
      type: 'ms',
      title: '加入团队 · ' + deptName,
      date: new Date(joinDate).toISOString().split('T')[0] || new Date().toISOString().split('T')[0],
      desc: '加入“' + REAL_DATA.user.companyName + '”的“' + deptName + '”，团队贡献开始累计。',
      fav: false,
      real: true
    };
    profileEvents.unshift(evt);
  } catch (e) {}
}



// 简易 toast

function showToast(text) {

  const t = document.createElement('div');

  t.textContent = text;

  t.style.cssText = 'position:fixed;top:120px;left:50%;transform:translateX(-50%);background:rgba(26,15,46,0.92);color:#fff;padding:8px 16px;border-radius:20px;font-size:13px;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,0.3);animation:toastIn 0.3s ease';

  document.body.appendChild(t);

  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 0.3s'; setTimeout(() => t.remove(), 300); }, 1500);

}



// v18: 更新任务页页头名字+团队显示
function renderTaskHeaderUser() {
  var el = document.getElementById('taskHeaderUserName');
  if (!el) return;
  var u = REAL_DATA.user;
  var name = u.name || '王大锤';
  if (u.departmentName && u.teamAuditStatus === 'approved') {
    el.textContent = name + ' · ' + u.departmentName;
  } else {
    el.textContent = name;
  }
}

// v18: 更新我的栏主名字+团队显示
function renderProfileMainName() {
  var el = document.getElementById('profileMainName');
  if (!el) return;
  var u = REAL_DATA.user;
  var name = u.name || '王大锤';
  var verified = '<span class="profile-verified">V</span>';
  if (u.departmentName && u.teamAuditStatus === 'approved') {
    el.innerHTML = name + ' · ' + u.departmentName + ' ' + verified;
  } else {
    el.innerHTML = name + ' ' + verified;
  }
}

function bindTrendSvg() {

  const svg = document.getElementById('profile-trend-svg');

  if (!svg) return;

  svg.style.cursor = 'pointer';

  svg.addEventListener('click', function(e) {

    showToast('📈 7/12 是 30 天成长峰值 +58');

  });

}



// 点击"我的"tab → 初始化数据驾驶舱

function openProfile() {

  renderProfileTimeline('all');

  bindProfileTabs();

  bindTrendSvg();

  renderProfileTeamCard();

  renderProfileTeamStatus();

}



// ===== v17: 根据所选公司动态渲染「团队贡献占比」=====

function renderProfileTeamCard() {

  const container = document.getElementById('profileTeamCard');

  const grid = document.getElementById('profileTeamGrid');

  const top3 = document.getElementById('profileTop3');

  const totalEl = document.getElementById('profileTeamTotal');

  if (!container || !grid || !top3 || !totalEl) return;

  const companyId = REAL_DATA.user.companyId;

  const companyName = REAL_DATA.user.companyName || '未选择企业';

  if (!companyId) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:20px;color:#9ca3af;font-size:13px">尚未加入企业<br/>完成身份认证后查看团队数据</div>';
    top3.innerHTML = '';
    totalEl.textContent = '未加入';
    return;
  }

  // 从 SHARED_DATA 获取当前公司员工（演示 + 真实）
  let users = (window.SHARED_DATA && SHARED_DATA.ALL_USERS ? SHARED_DATA.ALL_USERS : [])
    .filter(u => u.companyId === companyId)
    .map(u => {
      // 当前登录用户（王大锤）使用真实数据
      if (u.id === 'u_h001' && REAL_DATA.user) {
        return Object.assign({}, u, {
          totalGrowth: REAL_DATA.getGrowth ? REAL_DATA.getGrowth() : (REAL_DATA.user.growth || 0)
        });
      }
      return u;
    });

  if (!users.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:20px;color:#9ca3af;font-size:13px">暂无该企业成员数据</div>';
    top3.innerHTML = '';
    totalEl.textContent = '总 0 分';
    return;
  }

  // 按部门聚合贡献
  const deptColors = {
    '销售部': '#fb923c',
    '研发部': '#3b82f6',
    '产品部': '#7c3aed',
    '市场部': '#ec4899',
    '财务部': '#10b981'
  };

  const byDept = {};
  let total = 0;
  users.forEach(u => {
    const d = u.department || '其他';
    byDept[d] = (byDept[d] || 0) + (u.totalGrowth || 0);
    total += (u.totalGrowth || 0);
  });

  const deptItems = Object.entries(byDept)
    .map(([name, val]) => ({ name, val, pct: total ? val / total : 0, color: deptColors[name] || '#94a3b8' }))
    .sort((a, b) => b.val - a.val);

  // 生成饼图 SVG
  const svgSize = 100, cx = 50, cy = 50, r = 40, innerR = 18;
  let startAngle = -90;
  let paths = '', legendHtml = '';

  deptItems.forEach(item => {
    const angle = item.pct * 360;
    const endAngle = startAngle + angle;
    const largeArc = angle > 180 ? 1 : 0;
    const start = polarToCartesian(cx, cy, r, startAngle);
    const end = polarToCartesian(cx, cy, r, endAngle);
    const d = `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
    paths += `<path d="${d}" fill="${item.color}"/>`;
    startAngle = endAngle;
    legendHtml += `<div class="profile-pie-item"><span class="profile-pie-dot" style="background:${item.color}"></span>${item.name}<span class="profile-pie-pct">${Math.round(item.pct * 100)}%</span></div>`;
  });

  grid.innerHTML = `
    <svg class="profile-pie-svg" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="40" fill="#f5f5f7"/>
      ${paths}
      <circle cx="50" cy="50" r="18" fill="#fff"/>
      <text x="50" y="48" text-anchor="middle" font-size="9" fill="#666" font-weight="600">总分</text>
      <text x="50" y="60" text-anchor="middle" font-size="11" fill="#7c3aed" font-weight="700">${total.toLocaleString()}</text>
    </svg>
    <div class="profile-pie-legend">${legendHtml}</div>
  `;

  // TOP3 伙伴（按 totalGrowth 排序）
  const sorted = [...users].sort((a, b) => (b.totalGrowth || 0) - (a.totalGrowth || 0)).slice(0, 3);
  const rankColors = [
    'background:linear-gradient(135deg,#fb923c,#f97316)',
    'background:linear-gradient(135deg,#a855f7,#7c3aed)',
    'background:linear-gradient(135deg,#ec4899,#db2777)'
  ];
  const top3Html = sorted.map((u, i) => `
    <div class="profile-top3-row">
      <span class="profile-top3-rank r${i+1}">${i+1}</span>
      <div class="profile-top3-avatar" style="${rankColors[i] || 'background:#94a3b8'}">${u.avatar || '员'}</div>
      <span class="profile-top3-name">${u.name}${u.id === 'u_h001' ? ' <span style="color:#7c3aed;font-size:10px">(我)</span>' : ''}</span>
      <span class="profile-top3-val">+${u.totalGrowth || 0}</span>
    </div>
  `).join('');

  top3.innerHTML = `<div class="profile-top3-title">🏆 TOP3 伙伴 · ${companyName}</div>${top3Html}`;
  totalEl.textContent = `总 ${total.toLocaleString()} 分`;
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg - 90) * Math.PI / 180.0;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}



// 切换身份（V11）

function switchIdentity(type) {

  if (type === 'enterprise') {

    if (!confirm('切换至「管理者身份」将进入企业端后台。\n是否继续？')) return;

    closeModal('settingsModal');

    // 模拟点击顶部 nav-tab 的 “企业端”

    const entTab = document.querySelector('.nav-tab[data-view="enterprise"]');

    if (entTab) entTab.click();

    else alert('请手动点击顶部「企业端」Tab');

  } else if (type === 'employee') {

    alert('您当前已为个人身份。');

  }

}



// ===== v13: 任务栏 filter pills 横向滑动增强（拖拽/边缘滚动/touch） =====
function initTaskFilterScroll() {
  if (window.__taskFilterScrollInit) return;
  const wrap = document.querySelector('.tab-filter');
  if (!wrap) return;
  window.__taskFilterScrollInit = true;

  const hint = document.getElementById('taskFilterHint');
  const maskLeft = document.getElementById('taskFilterMaskLeft');
  const maskRight = document.getElementById('taskFilterMaskRight');
  function updateScrollIndicators() {
    const maxScroll = wrap.scrollWidth - wrap.clientWidth;
    if (!maxScroll || maxScroll <= 0) {
      if (hint) hint.classList.add('hidden');
      if (maskLeft) maskLeft.classList.remove('show');
      if (maskRight) maskRight.classList.remove('show');
      return;
    }
    if (hint) {
      if (wrap.scrollLeft >= maxScroll - 2) hint.classList.add('hidden');
      else hint.classList.remove('hidden');
    }
    if (maskLeft) {
      if (wrap.scrollLeft > 4) maskLeft.classList.add('show');
      else maskLeft.classList.remove('show');
    }
    if (maskRight) {
      if (wrap.scrollLeft < maxScroll - 4) maskRight.classList.add('show');
      else maskRight.classList.remove('show');
    }
  }
  updateScrollIndicators();
  wrap.addEventListener('scroll', updateScrollIndicators, { passive: true });
  // 默认回到最左侧，避免初始化时露出前面被截断的 pill
  wrap.scrollLeft = 0;

  // PC 端边缘自动滚动
  let scrollRAF = null;
  let scrollDir = 0;
  function tick() {
    if (scrollDir !== 0) {
      wrap.scrollLeft += scrollDir * 5;
      const maxScroll = wrap.scrollWidth - wrap.clientWidth;
      if (wrap.scrollLeft <= 0) wrap.scrollLeft = 0;
      if (wrap.scrollLeft >= maxScroll) wrap.scrollLeft = maxScroll;
      updateScrollIndicators();
    }
    if (scrollDir !== 0) scrollRAF = requestAnimationFrame(tick);
    else scrollRAF = null;
  }
  wrap.addEventListener('mousemove', function(e) {
    const rect = wrap.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const edgeSize = 50;
    if (x < edgeSize) {
      scrollDir = -1;
      if (!scrollRAF) scrollRAF = requestAnimationFrame(tick);
    } else if (x > rect.width - edgeSize) {
      scrollDir = 1;
      if (!scrollRAF) scrollRAF = requestAnimationFrame(tick);
    } else {
      scrollDir = 0;
    }
  });
  wrap.addEventListener('mouseleave', function() {
    scrollDir = 0;
  });

  // 鼠标拖拽滚动
  let isDragging = false;
  let dragStartX = 0;
  let dragStartScroll = 0;
  let dragMoved = false;
  wrap.addEventListener('mousedown', function(e) {
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartScroll = wrap.scrollLeft;
    wrap.classList.add('dragging');
  });
  document.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    const dx = dragStartX - e.clientX;
    if (Math.abs(dx) > 3) dragMoved = true;
    wrap.scrollLeft = dragStartScroll + dx;
  });
  document.addEventListener('mouseup', function() {
    if (isDragging) {
      isDragging = false;
      wrap.classList.remove('dragging');
      setTimeout(function() { dragMoved = false; }, 50);
    }
  });

  // 移动端 touch 横向滑动
  let touchStartX = 0;
  let touchStartScroll = 0;
  let isTouching = false;
  wrap.addEventListener('touchstart', function(e) {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartScroll = wrap.scrollLeft;
    isTouching = true;
  }, { passive: true });
  wrap.addEventListener('touchmove', function(e) {
    if (!isTouching || e.touches.length !== 1) return;
    const dx = touchStartX - e.touches[0].clientX;
    wrap.scrollLeft = touchStartScroll + dx;
  }, { passive: true });
  wrap.addEventListener('touchend', function() {
    isTouching = false;
  }, { passive: true });

  // 供 click 判断是否在拖拽
  window.__taskFilterDragMoved = function() { return dragMoved; };
}

function bindFilterPillEvents() {
  document.querySelectorAll('.tab-filter .filter-pill').forEach(pill => {
    // 避免重复绑定
    if (pill.__filterClickBound) return;
    pill.__filterClickBound = true;
    pill.addEventListener('click', function(e) {
      if (window.__filterSortMode) return;
      if (window.__taskFilterDragMoved && window.__taskFilterDragMoved()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const filter = this.getAttribute('data-filter');
      if (filter === 'all') {
        document.getElementById('roleSection').style.display = 'none';
        document.querySelectorAll('.task-section').forEach(s => { if (s.id !== 'roleSection') s.style.display = ''; });
        document.querySelectorAll('.tab-filter .filter-pill').forEach(p => p.classList.remove('active'));
        this.classList.add('active');
        this.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        return;
      }
      openCategoryPage(filter);
    });
  });
}

// 初始绑定会在 renderFilterPills 中执行

let __filterLongPressTimer = null;
let __filterCurrentKey = null;
let __filterLongPressStartPos = null;

function bindFilterLongPress() {
  document.querySelectorAll('.tab-filter .filter-pill').forEach(pill => {
    if (pill.__filterLongPressBound) return;
    pill.__filterLongPressBound = true;

    function start(e) {
      if (window.__filterSortMode) return;
      const touch = e.touches ? e.touches[0] : e;
      __filterLongPressStartPos = { x: touch.clientX, y: touch.clientY };
      __filterCurrentKey = pill.getAttribute('data-filter');
      __filterLongPressTimer = setTimeout(function() {
        __filterLongPressTimer = null;
        __filterLongPressStartPos = null;
        openFilterManageModal(__filterCurrentKey);
        if (navigator.vibrate) navigator.vibrate(40);
      }, 500);
    }

    function cancel(e) {
      if (!__filterLongPressTimer) return;
      if (__filterLongPressStartPos && e.touches && e.touches.length) {
        const touch = e.touches[0];
        const dx = touch.clientX - __filterLongPressStartPos.x;
        const dy = touch.clientY - __filterLongPressStartPos.y;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          clearTimeout(__filterLongPressTimer);
          __filterLongPressTimer = null;
        }
      }
    }

    function end() {
      if (__filterLongPressTimer) {
        clearTimeout(__filterLongPressTimer);
        __filterLongPressTimer = null;
      }
    }

    pill.addEventListener('mousedown', start);
    pill.addEventListener('touchstart', start, { passive: true });
    pill.addEventListener('mousemove', cancel);
    pill.addEventListener('touchmove', cancel, { passive: true });
    pill.addEventListener('mouseup', end);
    pill.addEventListener('mouseleave', end);
    pill.addEventListener('touchend', end);
  });
}

function openFilterManageModal(key) {
  __filterCurrentKey = key;
  const item = FILTER_CONFIG.find(function(x) { return x.key === key; });
  const title = document.getElementById('filterManageTitle');
  if (title && item) title.textContent = '管理「' + item.label + '」';
  const deleteOpt = document.getElementById('filterDeleteOption');
  if (deleteOpt) {
    if (!item || item.fixed || item.key === 'all') {
      deleteOpt.style.display = 'none';
    } else {
      deleteOpt.style.display = '';
    }
  }
  const sortOpt = document.getElementById('filterSortOption');
  if (sortOpt) sortOpt.textContent = window.__filterSortMode ? '✅ 完成排序' : '↔️ 拖拽排序';
  document.getElementById('filterManageModal').classList.add('show');
}

function closeFilterManageModal() {
  document.getElementById('filterManageModal').classList.remove('show');
}

function openFilterEditModal() {
  closeFilterManageModal();
  const item = FILTER_CONFIG.find(function(x) { return x.key === __filterCurrentKey; });
  if (!item) return;
  document.getElementById('filterEditTitle').textContent = '编辑分类';
  document.getElementById('filterEditEmoji').value = item.emoji || '';
  document.getElementById('filterEditName').value = item.label || '';
  document.getElementById('filterEditModal').setAttribute('data-mode', 'edit');
  document.getElementById('filterEditModal').classList.add('show');
}

function openFilterAddModal() {
  closeFilterManageModal();
  document.getElementById('filterEditTitle').textContent = '新增分类';
  document.getElementById('filterEditEmoji').value = '🏷️';
  document.getElementById('filterEditName').value = '';
  document.getElementById('filterEditModal').setAttribute('data-mode', 'add');
  document.getElementById('filterEditModal').classList.add('show');
}

function closeFilterEditModal() {
  document.getElementById('filterEditModal').classList.remove('show');
}

function saveFilterEdit() {
  const mode = document.getElementById('filterEditModal').getAttribute('data-mode');
  const emoji = document.getElementById('filterEditEmoji').value.trim();
  const name = document.getElementById('filterEditName').value.trim();
  if (!name) {
    showToast('请输入分类名称');
    return;
  }
  if (mode === 'edit') {
    const item = FILTER_CONFIG.find(function(x) { return x.key === __filterCurrentKey; });
    if (item) {
      item.emoji = emoji;
      item.label = name;
    }
  } else {
    // 新增：生成唯一 key
    let base = 'custom_' + Date.now();
    let key = base;
    let idx = 1;
    while (FILTER_CONFIG.some(function(x) { return x.key === key; })) {
      key = base + '_' + idx;
      idx++;
    }
    FILTER_CONFIG.push({ key: key, emoji: emoji || '🏷️', label: name });
  }
  FILTER_MAP = buildFilterMap();
  saveFilterConfig();
  renderFilterPills('all');
  closeFilterEditModal();
  showToast('已保存');
}

function deleteCurrentFilter() {
  closeFilterManageModal();
  const item = FILTER_CONFIG.find(function(x) { return x.key === __filterCurrentKey; });
  if (!item || item.fixed) return;
  if (!confirm('确定删除「' + item.label + '」分类吗？该分类下的任务将不再单独显示。')) return;
  FILTER_CONFIG = FILTER_CONFIG.filter(function(x) { return x.key !== __filterCurrentKey; });
  FILTER_MAP = buildFilterMap();
  saveFilterConfig();
  renderFilterPills('all');
  showToast('已删除');
}

// ===== v13: filter pills 拖拽排序 =====
function startFilterSort() {
  closeFilterManageModal();
  const wrap = document.querySelector('.tab-filter');
  if (!wrap) return;
  if (window.__filterSortMode) {
    // 完成排序
    window.__filterSortMode = false;
    wrap.classList.remove('sort-mode');
    saveFilterConfig();
    showToast('排序已保存');
    return;
  }
  window.__filterSortMode = true;
  wrap.classList.add('sort-mode');
  showToast('拖动分类调整顺序');
  bindFilterSortDrag();
}

function bindFilterSortDrag() {
  const wrap = document.querySelector('.tab-filter');
  if (!wrap || wrap.__sortDragBound) return;
  wrap.__sortDragBound = true;

  let dragEl = null;
  let dragKey = null;
  let startX = 0;
  let startLeft = 0;
  let placeholder = null;

  function onDown(e) {
    if (!window.__filterSortMode) return;
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    if (pill.getAttribute('data-filter') === 'all') return; // 全部固定首位
    e.preventDefault();
    dragEl = pill;
    dragKey = pill.getAttribute('data-filter');
    const rect = pill.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    startX = (e.touches ? e.touches[0] : e).clientX;
    startLeft = rect.left - wrapRect.left + wrap.scrollLeft;
    placeholder = document.createElement('div');
    placeholder.style.width = rect.width + 'px';
    placeholder.style.height = rect.height + 'px';
    placeholder.style.flexShrink = '0';
    placeholder.style.borderRadius = '18px';
    placeholder.style.background = 'rgba(0,0,0,0.04)';
    pill.parentNode.insertBefore(placeholder, pill.nextSibling);
    pill.classList.add('sort-dragging');
    pill.style.position = 'absolute';
    pill.style.left = startLeft + 'px';
    pill.style.top = (rect.top - wrapRect.top) + 'px';
    pill.style.width = rect.width + 'px';
    pill.style.pointerEvents = 'none';
  }

  function onMove(e) {
    if (!dragEl) return;
    const cx = (e.touches ? e.touches[0] : e).clientX;
    const wrapRect = wrap.getBoundingClientRect();
    let newLeft = startLeft + (cx - startX);
    const minLeft = 0;
    const maxLeft = wrap.scrollWidth - dragEl.offsetWidth;
    if (newLeft < minLeft) newLeft = minLeft;
    if (newLeft > maxLeft) newLeft = maxLeft;
    dragEl.style.left = newLeft + 'px';

    // 根据中心点计算应插入的位置
    const centerX = newLeft + dragEl.offsetWidth / 2;
    const pills = Array.from(wrap.querySelectorAll('.filter-pill:not(.sort-dragging)'));
    let inserted = false;
    for (let i = 0; i < pills.length; i++) {
      const p = pills[i];
      const left = p.offsetLeft;
      const right = left + p.offsetWidth;
      if (centerX > left && centerX < right) {
        if (p.getAttribute('data-filter') === 'all') continue;
        if (centerX < (left + right) / 2) {
          if (placeholder.nextSibling !== p) wrap.insertBefore(placeholder, p);
        } else {
          if (placeholder.previousSibling !== p) wrap.insertBefore(placeholder, p.nextSibling);
        }
        inserted = true;
        break;
      }
    }
  }

  function onUp() {
    if (!dragEl) return;
    // 交换配置顺序
    const pills = Array.from(wrap.querySelectorAll('.filter-pill'));
    const newOrder = pills.map(function(p) { return p.getAttribute('data-filter'); }).filter(Boolean);
    const allItem = FILTER_CONFIG.find(function(x) { return x.key === 'all'; });
    const others = newOrder.filter(function(k) { return k !== 'all'; }).map(function(k) {
      return FILTER_CONFIG.find(function(x) { return x.key === k; });
    }).filter(Boolean);
    FILTER_CONFIG = [allItem].concat(others);
    FILTER_MAP = buildFilterMap();

    dragEl.classList.remove('sort-dragging');
    dragEl.style.position = '';
    dragEl.style.left = '';
    dragEl.style.top = '';
    dragEl.style.width = '';
    dragEl.style.pointerEvents = '';
    if (placeholder && placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
    dragEl = null;
    placeholder = null;
    renderFilterPills('all');
  }

  wrap.addEventListener('mousedown', onDown);
  wrap.addEventListener('touchstart', onDown, { passive: false });
  document.addEventListener('mousemove', onMove);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('mouseup', onUp);
  document.addEventListener('touchend', onUp);
}

// FAB click (V11: 值圈入口)
const fabTrigger = document.getElementById('fab');
if (fabTrigger) fabTrigger.addEventListener('click', openCircleTab);



// Close modal

function closeModal(id) {

  document.getElementById(id).classList.remove('show');

}



// ===== Publish Modal v9 交互逻辑 =====

let publishState = {

  stars: 2,           // 选中星级 1-5
  redeemed: 0,        // 已兑换比例 0/5/10
  currentPoints: 0,         // 真实积分，从0开始
  difficulty: 2,      // 难度 1/2/3
  milestones: 3,      // 里程碑数
  // === v4.0 新增字段 ===
  taskType: 'basic',  // 任务类型: daily/basic/flash/sale/project/learn/role
  rating: 4.0,        // 评分 1.0-5.0
  typeCoef: 1.0,      // 类型系数
  diffMod: 1.0,       // 难度修正
  userGZ: 0,          // 用户成长值（真实，从0开始）
  userPT: 0,          // 用户积分（真实，从0开始）
  dailyGZ: 0,         // 今日已获GZ
  dailyPT: 0,         // 今日已获积分
  streak: 0,          // 连续天数（真实，从0开始）
  season: '2026-Q3',  // 当前赛季
  seasonPT: 0,        // 赛季积分（真实，从0开始）
};



// 初始化

document.addEventListener('DOMContentLoaded', () => {

  // v7: 同步真实数据到UI
  syncRealDataToUI();

  // v13: 任务栏 filter pills 横向滑动增强
  initTaskFilterScroll();

  // v13: 根据持久化配置渲染 filter pills
  renderFilterPills('all');

  // 初始同步任务栏悬浮发布按钮显隐
  const taskPubFab = document.getElementById('taskPublishFab');
  const activeTab = document.querySelector('.tab-item.active');
  if (taskPubFab) {
    if (activeTab && activeTab.dataset.tab === 'task') taskPubFab.classList.remove('hidden');
    else taskPubFab.classList.add('hidden');
  }

  // 点击星级

  document.querySelectorAll('.bounty-star').forEach(el => {

    el.addEventListener('click', () => {

      const stars = parseInt(el.dataset.stars);

      selectStar(stars);

    });

  });

  // 初始化奖励显示

  updateReward();

  refreshRedeemButtons();

  // 值圈评论输入框回车发送
  const commentInput = document.getElementById('circleCommentInput');
  if (commentInput) {
    commentInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') submitCircleComment();
    });
  }

});



// 选中星级

function selectStar(stars) {
  publishState.stars = stars;
  document.querySelectorAll('.bounty-star').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.stars) === stars);
  });
  updateSelectedLabel();
  updateReward();
}

// v4.0: 任务类型选择 → 更新类型系数
function selectTaskType(type) {
  publishState.taskType = type;
  var typeMap = {
    'daily': { coef: 0.8, label: '日常任务' },
    'basic': { coef: 1.0, label: '常规任务' },
    'work':  { coef: 1.0, label: '工作任务' },
    'flash': { coef: 1.1, label: '限时任务' },
    'sale':  { coef: 1.3, label: '销售任务' },
    'project': { coef: 1.2, label: '项目任务' },
    'learn': { coef: 1.0, label: '学习任务' },
    'biz':   { coef: 1.2, label: '商业任务' },
    'role':  { coef: 1.5, label: '岗位任务' }
  };
  var info = typeMap[type] || typeMap['basic'];
  publishState.typeCoef = info.coef;
  var typeLabelEl = document.getElementById('selectedTypeLabel');
  if (typeLabelEl) typeLabelEl.textContent = info.label + ' (×' + info.coef + ')';
  updateReward();
}

// v4.0: 评分滑块
function updateRating(val) {
  publishState.rating = parseFloat(val);
  var ratingEl = document.getElementById('ratingDisplay');
  if (ratingEl) ratingEl.textContent = parseFloat(val).toFixed(1) + '分';
  updateReward();
}



// 积分兑换提升悬赏金

function redeemBonus(percent, cost) {
  if (publishState.redeemed >= percent) {
    alert('已兑换同级或更高级别，不可重复兑换');
    return;
  }
  if (publishState.currentPoints < cost) {
    alert('积分不足！当前 ' + publishState.currentPoints + ' 积分，需要 ' + cost + ' 积分');
    return;
  }
  publishState.currentPoints -= cost;
  publishState.redeemed = percent;
  document.getElementById('currentPoints').textContent = publishState.currentPoints.toLocaleString();

  document.getElementById('redeemPercent').textContent = '+' + percent + '%';

  // 进度条: 0% 0, +5% 50%, +10% 100%

  document.getElementById('redeemBarFill').style.width = (percent * 5) + '%';

  // 禁用同级别及以下按钮

  document.querySelectorAll('.redeem-btn').forEach((btn, idx) => {

    if ((idx === 0 && percent >= 5) || (idx === 1 && percent >= 10)) {

      btn.disabled = true;

    }

  });

  updateSelectedLabel();

  updateReward();

  // 短暂反馈

  const pp = document.getElementById('redeemPercent');

  pp.style.transform = 'scale(1.15)';

  setTimeout(() => pp.style.transform = 'scale(1)', 200);

  refreshRedeemButtons();

}



// 检查并设置兑换按钮状态（积分不足时禁用）

function refreshRedeemButtons() {
  const btns = document.querySelectorAll('.redeem-btn');
  // v4.0: 兑换成本调整为 3000 / 6000 积分
  const costs = [3000, 6000];
  btns.forEach((btn, idx) => {
    if (btn.disabled) return;
    if (publishState.currentPoints < costs[idx]) {
      btn.disabled = true;
      btn.textContent = '积分不足';
    } else {
      btn.textContent = (idx === 0 ? '+5% 兑换(3000积分)' : '+10% 兑换(6000积分)');
    }
  });
}



// 更新“已选 2星·最高 +25%”标签

function updateSelectedLabel() {

  const starEl = document.querySelector('.bounty-star.active');

  if (!starEl) return;

  const max = starEl.dataset.max;

  let starText = '';

  if (publishState.stars === 1) starText = '⭐ 1星';

  else if (publishState.stars === 2) starText = '⭐⭐ 2星';

  else starText = '⭐⭐⭐ 3星';

  document.getElementById('selectedStarLabel').textContent = starText;

  document.getElementById('selectedMaxLabel').textContent = '+' + max + '%';

}



// v4.0 奖励计算引擎
// 积分 = 星级 × 评分 × 10 × 类型系数 × 难度修正
// 成长值 = 星级 × 2（固定，不受评分影响）

function updateReward() {
  // 成长值 = 星级 × 2
  let g = publishState.stars * 2;
  // 积分 = 星级 × 评分 × 10 × 类型系数 × 难度修正
  let p = publishState.stars * publishState.rating * 10 * publishState.typeCoef * publishState.diffMod;
  p = Math.round(p);
  // 兑换提升
  if (publishState.redeemed > 0) {
    g = Math.round(g * (1 + publishState.redeemed / 100));
    p = Math.round(p * (1 + publishState.redeemed / 100));
  }
  document.getElementById('rewardGrowthValue').textContent = '+' + g;
  document.getElementById('rewardPoints').textContent = '+' + p;
  // 更新公式展示
  var formulaEl = document.getElementById('rewardFormula');
  if (formulaEl) {
    formulaEl.textContent = '积分 = ' + publishState.stars + ' × ' + publishState.rating.toFixed(1) + ' × 10 × ' + publishState.typeCoef.toFixed(1) + ' × ' + publishState.diffMod.toFixed(1) + ' = ' + p;
  }
  var gzFormulaEl = document.getElementById('gzFormula');
  if (gzFormulaEl) {
    gzFormulaEl.textContent = '成长值 = ' + publishState.stars + ' × 2 = ' + g;
  }
}



// 添加里程碑节点

var milestoneEditMode = false;

function toggleMilestoneEdit() {

  var list = document.getElementById('milestoneList');

  var btn = document.getElementById('editMilestoneBtn');

  if (!list || !btn) return;

  milestoneEditMode = !milestoneEditMode;

  var items = list.querySelectorAll('.milestone-item');

  if (milestoneEditMode) {

    items.forEach(function(it) {

      var txt = it.querySelector('.milestone-text');

      var curText = txt ? txt.textContent.trim() : '';

      if (txt) {

        var inp = document.createElement('input');

        inp.type = 'text';

        inp.className = 'milestone-edit-input';

        inp.value = curText;

        txt.parentNode.replaceChild(inp, txt);

      }

      if (!it.querySelector('.milestone-remove')) {

        var rm = document.createElement('span');

        rm.className = 'milestone-remove';

        rm.textContent = '×';

        rm.onclick = function() { removeMilestoneItem(it); };

        it.appendChild(rm);

      }

    });

    btn.textContent = '✓ 完成编辑';

    btn.classList.add('saving');

    if (!document.getElementById('addMilestoneMoreBtn')) {

      var more = document.createElement('button');

      more.id = 'addMilestoneMoreBtn';

      more.className = 'milestone-add-more';

      more.textContent = '+ 新增里程碑节点';

      more.onclick = addMilestoneItem;

      list.parentNode.insertBefore(more, list.nextSibling);

    }

  } else {

    items.forEach(function(it) {

      var inp = it.querySelector('.milestone-edit-input');

      if (inp) {

        var val = inp.value.trim();

        if (!val) val = '未命名节点';

        var txt = document.createElement('span');

        txt.className = 'milestone-text';

        txt.textContent = val;

        inp.parentNode.replaceChild(txt, inp);

      }

      var rm = it.querySelector('.milestone-remove');

      if (rm) rm.remove();

    });

    btn.textContent = '± 编辑里程碑节点';

    btn.classList.remove('saving');

    var more = document.getElementById('addMilestoneMoreBtn');

    if (more) more.remove();

  }

}

function removeMilestoneItem(item) {

  var list = document.getElementById('milestoneList');

  if (!list) return;

  if (list.children.length <= 1) { alert('至少保留 1 个里程碑节点'); return; }

  item.remove();

  var items = list.querySelectorAll('.milestone-item');

  items.forEach(function(it, idx) {

    var num = it.querySelector('.milestone-num');

    if (num) num.textContent = '节点 ' + (idx + 1) + '：';

  });

}

function addMilestoneItem() {

  var list = document.getElementById('milestoneList');

  if (!list) return;

  if (list.children.length >= 5) { alert('最多 5 个里程碑节点'); return; }

  var n = list.children.length + 1;

  var item = document.createElement('div');

  item.className = 'milestone-item';

  item.innerHTML = '<span class="milestone-pin">📍</span><span class="milestone-num">节点 ' + n + '：</span><input class="milestone-edit-input" type="text" value="" placeholder="输入新里程碑节点描述"><span class="milestone-remove" onclick="removeMilestoneItem(this.parentNode)">×</span>';

  list.appendChild(item);

}



// 选中挑战难度

function selectDifficulty(level) {
  publishState.difficulty = level;
  // v4.0: 难度修正系数 简单×0.9 中等×1.0 困难×1.1
  var diffMods = { 1: 0.9, 2: 1.0, 3: 1.1 };
  publishState.diffMod = diffMods[level] || 1.0;
  document.querySelectorAll('.difficulty-option').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.level) === level);
  });
  updateReward();
}



// V16: 岗位/角色 (Step 1 占位 - 详情/认领弹窗在 Step 2 实现)

function openRoleDetail(roleId) {

  alert('岗位详情\n\nID: ' + roleId + '\n\n（Step 2 将实现完整 Modal）');

}



function openRoleClaim(roleId) {

  alert('认领申请已提交！\n\n岗位 ID: ' + roleId + '\n\n（Step 2 将实现 localStorage 持久化 + 模拟审批流）');

}



// V15: Publish Modal 2-Tab 切换

function switchPublishTab(type) {

  // 切换 Tab 高亮

  document.querySelectorAll('.publish-tab-item').forEach(t => t.classList.remove('active'));

  document.querySelector('.publish-tab-item[data-publish-tab="' + type + '"]').classList.add('active');

  // 切换内容

  document.querySelectorAll('.publish-tab-content').forEach(c => c.classList.remove('active'));

  document.querySelector('.publish-tab-content[data-publish-tab-content="' + type + '"]').classList.add('active');

}



// V15: 发布岗位 - 难度选择

function selectRoleDifficulty(level) {

  document.querySelectorAll('#roleDifficultyGroup .difficulty-option').forEach(o => o.classList.remove('active'));

  document.querySelector('#roleDifficultyGroup .difficulty-option[data-level="' + level + '"]').classList.add('active');

}



// V15: 发布岗位 - 添加指标

let roleMetricCount = 3;

function addRoleMetric() {

  roleMetricCount++;

  const list = document.getElementById('roleMetricsList');

  const item = document.createElement('div');

  item.className = 'milestone-item';

  item.innerHTML = '<span class="milestone-pin">🎯</span><span class="milestone-num">指标 ' + roleMetricCount + '：</span><span class="milestone-text">新指标（请编辑）</span>';

  list.appendChild(item);

}



// V15: 发布岗位 - 提交

function submitRole() {

  const name = document.getElementById('roleName');

  if (!name || !name.value.trim()) {

    alert('请填写岗位名称');

    name && name.focus();

    return;

  }

  const headcount = document.getElementById('roleHeadcount').value;

  const cycle = document.getElementById('roleCycle').value;

  const bonus = document.getElementById('roleBonus').value;

  const cert = document.getElementById('roleCert').value;

  const reward = document.getElementById('roleReward').value;

  const org = document.getElementById('roleOrg');

  const orgText = org.options[org.selectedIndex].text;

  alert('✅ 岗位已发布！\n\n岗位：' + name.value + '\n组织：' + orgText + '\n编制：' + headcount + ' 人\n周期：' + cycle + '\n奖金：¥' + bonus + '\n认证：' + cert + '\n奖励：' + reward + '\n\n已自动加入「岗位认领」池，员工可立即认领。');

  closeModal('taskModal');

}



// 提交公司审批

function submitForReview() {
  // 检查发布配额
  if (REAL_DATA.user.taskCreated >= REAL_DATA.user.taskQuota) {
    alert('本月可创建任务配额已用完（' + REAL_DATA.user.taskQuota + '/' + REAL_DATA.user.taskQuota + '）\n请联系管理员提升配额或下月再试。');
    return;
  }

  const name = document.querySelector('#taskModal .form-input[placeholder*="签下"]');

  if (!name || !name.value.trim()) {

    alert('请填写任务名称');

    name && name.focus();

    return;

  }

  const startDate = document.querySelectorAll('#taskModal input[type=date]')[0];

  const endDate = document.querySelectorAll('#taskModal input[type=date]')[1];

  if (!startDate.value || !endDate.value) {

    alert('请填写开始时间和截止时间');

    return;

  }

  if (new Date(endDate.value) <= new Date(startDate.value)) {

    alert('截止时间必须晚于开始时间');

    return;

  }

  if (publishState.milestones < 3) {

    if (!confirm('里程碑节点仅 ' + publishState.milestones + ' 个，建议 3-5 个。是否继续提交？')) return;

  }

  var diffNames = ['简单(×0.9)', '中等(×1.0)', '困难(×1.1)'];
  var typeNames = { 'daily':'日常(×0.8)', 'basic':'常规(×1.0)', 'flash':'限时(×1.1)', 'sale':'销售(×1.3)', 'project':'项目(×1.2)', 'learn':'学习(×1.0)', 'biz':'商业(×1.2)', 'role':'岗位(×1.5)' };
  alert('✅ 任务已提交公司审批！\n\n' +
    '任务名称: ' + name.value + '\n' +
    '━━━━ v4.0 计分明细 ━━━━\n' +
    '星级: ' + publishState.stars + ' 星\n' +
    '评分: ' + publishState.rating.toFixed(1) + ' 分\n' +
    '类型: ' + (typeNames[publishState.taskType] || '常规(×1.0)') + '\n' +
    '难度: ' + (diffNames[publishState.difficulty - 1] || '中等(×1.0)') + '\n' +
    '积分加成: +' + publishState.redeemed + '%\n' +
    '━━━━━━━━━━━━━━━━━━━━━\n' +
    '积分: ' + document.getElementById('rewardPoints').textContent + '\n' +
    '成长值: ' + document.getElementById('rewardGrowthValue').textContent + '\n' +
    '每日上限: 500 积分\n\n' +
    '提交后预计 1-2 个工作日审批完成。\n' +
    '任务完成后成长值永久保留，积分可在兑换商店使用。');

  // 消耗一个创建配额并持久化
  REAL_DATA.user.taskCreated += 1;
  saveSigninToStorage({
    lastSigninDate: REAL_DATA.user.lastSigninDate,
    signinDates: REAL_DATA.user.signinDates,
    signinCount: REAL_DATA.user.signinCount,
    streak: REAL_DATA.user.streak,
    points: REAL_DATA.user.points,
    exp: REAL_DATA.user.exp,
    level: REAL_DATA.user.level,
    growth: REAL_DATA.user.growth,
    taskCreated: REAL_DATA.user.taskCreated,
    taskQuota: REAL_DATA.user.taskQuota,
    radar: REAL_DATA.user.radar
  });
  syncRealDataToUI();

  closeModal('taskModal');

}



// V23: 分享我的成长报告 Modal 交互

function openShareReportModal() {

  const m = document.getElementById('shareReportModal');

  if (m) m.classList.add('show');

}

function shareToCircle() {

  showShareToast('已分享到我的值圈');

  setTimeout(closeShareReportModal, 1200);

}

function closeShareReportModal() {

  const m = document.getElementById('shareReportModal');

  if (m) m.classList.remove('show');

}

function shareToWechat() {

  showShareToast('请在微信中打开后分享');

  setTimeout(closeShareReportModal, 1200);

}

function shareToMoments() {

  showShareToast('请保存图片后分享到朋友圈');

  setTimeout(closeShareReportModal, 1200);

}

function copyShareLink() {

  const link = 'https://wzyidian.com/share/王大锤/2026-07-20';

  if (navigator.clipboard && navigator.clipboard.writeText) {

    navigator.clipboard.writeText(link).then(

      () => showShareToast('链接已复制'),

      () => fallbackCopy(link)

    );

  } else {

    fallbackCopy(link);

  }

}

function fallbackCopy(text) {

  const ta = document.createElement('textarea');

  ta.value = text;

  ta.style.position = 'fixed';

  ta.style.left = '-9999px';

  document.body.appendChild(ta);

  ta.select();

  try { document.execCommand('copy'); showShareToast('链接已复制'); }

  catch(e) { showShareToast('复制失败，请手动复制'); }

  document.body.removeChild(ta);

}

function saveShareImage() {

  showShareToast('图片已保存到相册');

  setTimeout(closeShareReportModal, 1200);

}

function showShareToast(text) {

  let t = document.getElementById('shareToast');

  if (!t) {

    t = document.createElement('div');

    t.id = 'shareToast';

    t.className = 'share-toast';

    document.body.appendChild(t);

  }

  t.textContent = text;

  t.classList.add('show');

  clearTimeout(t._timer);

  t._timer = setTimeout(() => t.classList.remove('show'), 1500);

}







// V18: Task claim + category page + checkin/verify submission flow
const TASKS_DB = [
  {"id":"t-flash-1","title":"完成本季度销售目标","reward":"¥5,000","deadline":"7/15","gz":6,"pt":150,"icon":"🎯","section":"限时任务","submitType":"verify","nodes":["完成销售额 70%","提交季度销售报表","直属主管确认"]},
  {"id":"t-flash-2","title":"签下 3 个新客户","reward":"¥3,000","deadline":"7/30","gz":6,"pt":120,"icon":"🤝","section":"限时任务","submitType":"verify","nodes":["提交新客户清单","上传合同/订单截图","销售总监审批"]},
  {"id":"t-life-1","title":"每周跑步 3 次，每次 ≥30 分钟","reward":"¥200 + 健康勋章","deadline":"7/31","gz":4,"pt":80,"icon":"🏃","section":"生活任务","submitType":"checkin","nodes":[]},
  {"id":"t-life-2","title":"每周陪伴家人 ≥10 小时","reward":"¥150 + 家庭勋章","deadline":"7/31","gz":4,"pt":70,"icon":"🏠","section":"生活任务","submitType":"checkin","nodes":[]},
  {"id":"t-work-1","title":"完成周报并提交直属主管","reward":"¥100","deadline":"每周五","gz":3,"pt":60,"icon":"📝","section":"工作任务","submitType":"verify","nodes":["完成周报填写","提交主管审批","确认归档"]},
  {"id":"t-work-2","title":"参与跨部门协作会议并输出纪要","reward":"¥150","deadline":"8/10","gz":4,"pt":80,"icon":"🤝","section":"工作任务","submitType":"verify","nodes":["参加会议","输出会议纪要","相关方确认"]},
  {"id":"t-learn-1","title":"读完《非暴力沟通》并写 300 字笔记","reward":"¥100 + 学习勋章","deadline":"8/10","gz":4,"pt":90,"icon":"📚","section":"学习任务","submitType":"verify","nodes":["完成阅读","上传 300 字笔记","学习委员审核"]},
  {"id":"t-biz-1","title":"完成月度复盘PPT并内部分享","reward":"¥800","deadline":"8/05","gz":6,"pt":130,"icon":"💼","section":"商业任务","submitType":"verify","nodes":["完成复盘PPT","内部分享现场签到","HRBP 确认"]}
];
let myTasks = [];

function getTaskData(card) {
  let nodes = [];
  try {
    const raw = card.dataset.taskNodes || '[]';
    nodes = JSON.parse(raw.replace(/'/g, '"'));
  } catch (e) { nodes = []; }
  return {
    id: card.dataset.taskId || ('t-' + Math.random().toString(36).slice(2, 8)),
    title: card.dataset.taskTitle || (card.querySelector('.task-title') ? card.querySelector('.task-title').textContent : '任务'),
    reward: card.dataset.taskReward || (card.querySelector('.task-desc') ? card.querySelector('.task-desc').textContent : ''),
    deadline: card.dataset.taskDeadline || '',
    gz: parseInt(card.dataset.taskGz || '0', 10),
    pt: parseInt(card.dataset.taskPt || '0', 10),
    icon: card.dataset.taskIcon || '📋',
    section: card.dataset.taskSection || '任务',
    submitType: card.dataset.taskSubmitType || 'checkin',
    nodes: Array.isArray(nodes) ? nodes : [],
    currentNode: 0,
    nodeStatus: '',
    claimedAt: new Date().toLocaleString('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}),
    status: 'ongoing',
    progress: 0
  };
}

function claimTask(btn, e) {
  e.stopPropagation();
  if (!btn || btn.classList.contains('completed') || btn.classList.contains('share') || btn.textContent.trim() !== '领任务') return;
  const card = btn.closest('.task-card');
  if (!card || card.classList.contains('claimed')) return;
  const task = getTaskData(card);
  if (myTasks.find(t => t.id === task.id)) return;

  const startRect = card.getBoundingClientRect();
  const target = document.getElementById('myTaskEntry');
  const targetRect = target ? target.getBoundingClientRect() : {left:startRect.left, top:startRect.top-100, width:48, height:48};

  const clone = document.createElement('div');
  clone.className = 'claim-fly-elem';
  clone.style.left = startRect.left + 'px';
  clone.style.top = startRect.top + 'px';
  clone.style.width = startRect.width + 'px';
  clone.style.height = startRect.height + 'px';
  clone.innerHTML = '<div class="fly-icon">' + task.icon + '</div><div style="overflow:hidden"><div class="fly-title">' + task.title + '</div><div class="fly-meta">领取中…</div></div>';
  document.body.appendChild(clone);

  const tx = targetRect.left + targetRect.width/2 - (startRect.left + startRect.width/2);
  const ty = targetRect.top + targetRect.height/2 - (startRect.top + startRect.height/2);

  requestAnimationFrame(function() {
    clone.style.transition = 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.5s ease-out';
    clone.style.transform = 'translate(' + tx + 'px, ' + ty + 'px) scale(0.18) rotate(-8deg)';
    clone.style.opacity = '0.25';
  });

  setTimeout(function() {
    clone.remove();
    if (target) target.classList.add('mailbox-target');
    setTimeout(function() { if (target) target.classList.remove('mailbox-target'); }, 600);
  }, 650);

  myTasks.push(task);
  card.classList.add('claimed');
  document.querySelectorAll('.task-card[data-task-id="' + task.id + '"]').forEach(function(c) { c.classList.add('claimed'); });
  updateMyTaskCount();
  showToast('📥 已领取：' + task.title);
}

function updateMyTaskCount() {
  const el = document.getElementById('myTaskCount');
  const sub = document.getElementById('myTasksSub');
  if (el) el.textContent = myTasks.length;
  if (sub) sub.textContent = myTasks.length + ' 个进行中';
}

function openMyTasks() {
  renderMyTasks();
  const modal = document.getElementById('myTasksModal');
  if (modal) modal.classList.add('show');
}

function renderMyTasks() {
  const body = document.getElementById('myTasksBody');
  if (!body) return;
  if (!myTasks.length) {
    body.innerHTML = '<div class="my-tasks-empty"><div class="empty-icon">📭</div><div class="empty-title">还没有领取任务</div><div>点击任务卡片上的“领任务”，任务会像信封一样飞进这里</div></div>';
    return;
  }
  body.innerHTML = myTasks.map(function(t) {
    let sub = t.reward + ' · 截止 ' + t.deadline + ' · 领取于 ' + t.claimedAt;
    if (t.submitType === 'verify' && t.status !== 'done') {
      sub += ' · 节点 ' + t.currentNode + '/' + t.nodes.length;
    }
    return '<div class="my-task-item" onclick="openTaskDetail(\'' + t.id + '\')">' +
      '<div class="task-reward-box"><div class="reward-num"><span class="plus">+</span>' + t.gz + '</div><div class="reward-label">成长值</div></div>' +
      '<div class="task-info" style="padding-right:52px">' +
        '<div class="task-title">' + t.icon + ' ' + t.title + '</div>' +
        '<div class="task-desc">' + sub + '</div>' +
        '<div class="my-task-progress-bar"><div class="my-task-progress-fill" style="width:' + t.progress + '%"></div></div>' +
      '</div>' +
      '<span class="my-task-status ' + (t.status === 'done' ? 'done' : '') + '">' + (t.status === 'done' ? '已完成' : '进行中') + '</span>' +
    '</div>';
  }).join('');
}

function openTaskDetail(taskId) {
  let record = myTasks.find(function(t) { return t.id === taskId; });
  let task = record;
  let fromCard = false;
  if (!task) {
    const card = document.querySelector('.task-card[data-task-id="' + taskId + '"]');
    if (card) { task = getTaskData(card); fromCard = true; }
  }
  if (!task) return;

  const titleEl = document.getElementById('taskDetailTitle');
  const bodyEl = document.getElementById('taskDetailBody');
  if (titleEl) titleEl.textContent = task.title;
  if (!bodyEl) return;

  const claimed = !!record;
  const progress = record ? record.progress : 0;
  let statusText = '未领取';
  if (record) {
    if (record.status === 'done') statusText = '已完成';
    else if (record.submitType === 'verify') statusText = '进行中 · 节点待审';
    else statusText = '进行中 · 待打卡';
  }

  let stepsHtml = '';
  if (task.submitType === 'verify') {
    stepsHtml = '<div class="task-step done"><div class="task-step-num">1</div><div class="task-step-text">领取任务</div></div>' +
      '<div class="task-step ' + (claimed ? 'done' : '') + '"><div class="task-step-num">2</div><div class="task-step-text">按任务要求执行并收集证明</div></div>' +
      '<div class="task-step ' + (claimed && progress > 0 ? 'done' : '') + '"><div class="task-step-num">3</div><div class="task-step-text">提交任务，等待审核评分</div></div>' +
      '<div class="task-step ' + (record && record.status === 'done' ? 'done' : '') + '"><div class="task-step-num">4</div><div class="task-step-text">审核通过后发放积分和成长值</div></div>';
  } else {
    stepsHtml = '<div class="task-step done"><div class="task-step-num">1</div><div class="task-step-text">领取任务</div></div>' +
      '<div class="task-step ' + (claimed ? 'done' : '') + '"><div class="task-step-num">2</div><div class="task-step-text">按时间要求打卡</div></div>' +
      '<div class="task-step ' + (progress >= 50 ? 'done' : '') + '"><div class="task-step-num">3</div><div class="task-step-text">累计达到任务要求</div></div>' +
      '<div class="task-step ' + (record && record.status === 'done' ? 'done' : '') + '"><div class="task-step-num">4</div><div class="task-step-text">自动发放积分和成长值</div></div>';
  }

  let actionHtml = '';
  if (!claimed) {
    actionHtml = '<button class="btn-primary" onclick="claimFromDetail(\'' + task.id + '\')">领取任务</button><button class="btn-secondary" onclick="closeModal(\'taskDetailModal\')">返回</button>';
  } else if (record.status === 'done') {
    actionHtml = '<button class="btn-primary" disabled style="opacity:.6;background:#10b981">已完成</button><button class="btn-secondary" onclick="closeModal(\'taskDetailModal\')">关闭</button>';
  } else if (record.submitType === 'checkin') {
    actionHtml = '<button class="btn-primary" onclick="submitTaskProgress(\'' + task.id + '\')">打卡 +10%</button><button class="btn-secondary" onclick="closeModal(\'taskDetailModal\')">稍后再说</button>';
  } else {
    actionHtml = renderNodeSection(record);
  }

  bodyEl.innerHTML = '<div class="task-detail-section">' +
    '<div class="task-detail-section-title">📝 任务信息</div>' +
    '<div class="task-detail-row"><span class="label">来源</span><span class="value">' + task.section + '</span></div>' +
    '<div class="task-detail-row"><span class="label">截止</span><span class="value">' + task.deadline + '</span></div>' +
    '<div class="task-detail-row"><span class="label">状态</span><span class="value" style="color:' + (claimed ? '#f97316' : '#9ca3af') + '">' + statusText + '</span></div>' +
    '<div class="task-detail-row"><span class="label">进度</span><span class="value">' + progress + '%</span></div>' +
    '<div class="task-detail-row"><span class="label">提交方式</span><span class="value">' + (task.submitType === 'checkin' ? '时间打卡' : '结果认证') + '</span></div>' +
    '</div>' +
    '<div class="task-detail-section">' +
    '<div class="task-detail-section-title">🏆 任务奖励</div>' +
    '<div class="task-detail-rewards">' +
      '<div class="task-detail-reward"><div class="num">+' + task.gz + '</div><div class="lab">成长值（永久）</div></div>' +
      '<div class="task-detail-reward"><div class="num" style="color:#7c3aed">+' + task.pt + '</div><div class="lab">积分（赛季）</div></div>' +
    '</div>' +
    '<div style="margin-top:10px;font-size:12px;color:var(--text-light)">现金奖励：' + task.reward + '</div>' +
    '</div>' +
    (task.submitType === 'verify' && claimed && record.status !== 'done' ? '<div class="task-detail-section"><div class="task-detail-section-title">🎯 关键节点</div><div class="task-nodes">' + renderNodeSection(record) + '</div></div>' : '') +
    '<div class="task-detail-section"><div class="task-detail-section-title">📝 完成步骤</div><div class="task-detail-steps">' + stepsHtml + '</div></div>' +
    '<div class="task-detail-actions">' + (task.submitType === 'verify' && claimed && record.status !== 'done' ? '' : actionHtml) + '</div>';

  // For verify tasks, actionHtml is already inside node section; avoid duplicate action buttons
  if (task.submitType === 'verify' && claimed && record.status !== 'done') {
    // actions already embedded in nodes
  }

  const modal = document.getElementById('taskDetailModal');
  if (modal) modal.classList.add('show');
}

function renderNodeSection(task) {
  return task.nodes.map(function(node, idx) {
    let state = 'locked';
    if (idx < task.currentNode) state = 'done';
    else if (idx === task.currentNode && task.nodeStatus === 'pending') state = 'pending';
    else if (idx === task.currentNode) state = 'active';
    let icon = state === 'done' ? '✅' : state === 'pending' ? '⏳' : state === 'active' ? '🔓' : '🔒';
    let statusLabel = state === 'done' ? '已通过' : state === 'pending' ? '审核中 · 等待管理者审批' : state === 'active' ? '待提交' : '未解锁';
    let actionBtn = '';
    if (state === 'active') {
      actionBtn = '<button class="btn-node-submit" onclick="submitNodeProof(\'' + task.id + '\')">提交证明并审核</button>';
    }
    return '<div class="task-node ' + state + '"><div class="node-icon">' + icon + '</div><div class="node-body"><div class="node-name">节点 ' + (idx + 1) + '：' + node + '</div><div class="node-status">' + statusLabel + '</div>' + actionBtn + '</div></div>';
  }).join('');
}

function claimFromDetail(taskId) {
  const card = document.querySelector('.task-card[data-task-id="' + taskId + '"]');
  if (card) {
    const btn = card.querySelector('.btn-action');
    if (btn) claimTask(btn, {stopPropagation: function() {}});
  }
  closeModal('taskDetailModal');
}

// ===== 任务图文提交（学习笔记 / 节点证明）=====
var currentProofTaskId = null;
var currentProofBtn = null;

function openTaskProofEditor(taskId, title, btnEl) {
  currentProofTaskId = taskId;
  currentProofBtn = btnEl || null;
  const titleEl = document.getElementById('proofModalTitle');
  const textEl = document.getElementById('proofText');
  const preview = document.getElementById('proofPhotoArea');
  if (titleEl) titleEl.textContent = title || '提交任务证明';
  if (textEl) textEl.value = '';
  if (preview) {
    // 保留添加按钮，清空缩略图
    const addBtn = preview.querySelector('.proof-photo-add');
    preview.innerHTML = '';
    if (addBtn) preview.appendChild(addBtn);
  }
  const modal = document.getElementById('taskProofModal');
  if (modal) modal.classList.add('show');
}

function closeTaskProofModal() {
  const modal = document.getElementById('taskProofModal');
  if (modal) modal.classList.remove('show');
}

function selectProofPhoto() {
  const input = document.getElementById('proofPhotoInput');
  if (input) input.click();
}

function handleProofPhotoUpload(input) {
  const files = input.files;
  const preview = document.getElementById('proofPhotoArea');
  if (!files || !files.length || !preview) return;
  const addBtn = preview.querySelector('.proof-photo-add');
  for (var i = 0; i < files.length; i++) {
    var url = URL.createObjectURL(files[i]);
    var thumb = document.createElement('div');
    thumb.className = 'proof-photo-thumb';
    thumb.style.backgroundImage = 'url(' + url + ')';
    thumb.innerHTML = '<span class="thumb-del" onclick="this.parentElement.remove()">×</span>';
    if (addBtn) preview.insertBefore(thumb, addBtn);
    else preview.appendChild(thumb);
  }
  input.value = '';
}

function submitTaskProof() {
  const textEl = document.getElementById('proofText');
  const text = textEl ? textEl.value.trim() : '';
  const preview = document.getElementById('proofPhotoArea');
  const photoCount = preview ? preview.querySelectorAll('.proof-photo-thumb').length : 0;
  if (!text && !photoCount) {
    alert('请填写文字说明或上传至少一张照片');
    return;
  }
  // 真实数据奖励：+8 成长值 / +5 经验 / +5 积分
  REAL_DATA.user.growth += 8;
  REAL_DATA.awardExperience(5);
  REAL_DATA.user.points += 5;
  REAL_DATA.user.shareCount = (REAL_DATA.user.shareCount || 0) + 1;
  REAL_DATA.updateRadar();
  syncRealDataToUI();
  showToast('✅ 笔记提交成功！+8 成长值 · +5 经验 · +5 积分');
  closeTaskProofModal();
  if (currentProofBtn) {
    currentProofBtn.textContent = '已完成';
    currentProofBtn.classList.add('completed');
    currentProofBtn.disabled = true;
    currentProofBtn.onclick = null;
  }
  profileEvents.unshift({
    id: 'r' + Date.now(),
    date: new Date().toLocaleString('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}),
    type: 'note',
    icon: '📝 笔记',
    title: '提交学习笔记 +8 成长值 · +5 经验 · +5 积分',
    desc: (document.getElementById('proofModalTitle') || {}).textContent || '学习笔记',
    fav: false,
    isReal: true
  });
  renderProfileTimeline(profileCurrentFilter);
}

function submitTaskProgress(taskId) {
  const task = myTasks.find(function(t) { return t.id === taskId; });
  if (!task || task.submitType !== 'checkin') return;
  task.progress = Math.min(100, task.progress + 10);
  if (task.progress >= 100) task.status = 'done';
  renderMyTasks();
  openTaskDetail(taskId);
  if (task.status === 'done') {
    // v9: 真实数据 - 打卡任务完成，使用v2.0积分公式
    const stars = task.stars || 1;
    const reward = REAL_DATA.completeTask(stars, 4.0, 0.8, 0.9);
    const zfLevel = REAL_DATA.getZhiFenLevel();
    showToast('🎉 打卡任务完成！+' + reward.points + ' 积分 · +' + reward.exp + ' 经验 · ' + zfLevel.icon + zfLevel.name);
    syncRealDataToUI();
    profileEvents.unshift({
      id: 'r' + Date.now(),
      date: new Date().toLocaleString('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}),
      type: 'task', icon: '✅ 完成',
      title: '完成打卡任务 +' + reward.points + ' 积分 · +' + reward.exp + ' 经验',
      desc: task.title + ' · 积分 ' + REAL_DATA.user.points + ' · 经验 ' + REAL_DATA.user.exp + ' · Lv.' + REAL_DATA.user.level,
      fav: false, isReal: true
    });
    renderProfileTimeline(profileCurrentFilter);
  } else {
    // v9: 每次打卡也获得少量积分和经验
    REAL_DATA.user.points += 2;
    REAL_DATA.user.signinCount += 1;
    REAL_DATA.awardExperience(2);
    REAL_DATA.updateRadar();
    syncRealDataToUI();
    showToast('📍 打卡成功，进度 ' + task.progress + '% · +2 积分 · +2 经验');
  }
}

function submitNodeProof(taskId) {
  const task = myTasks.find(function(t) { return t.id === taskId; });
  if (!task || task.submitType !== 'verify' || task.status === 'done') return;
  if (task.nodeStatus === 'pending') return;
  task.nodeStatus = 'pending';
  showToast('📤 证明已提交，等待管理者端审核');
  openTaskDetail(taskId);
}

function approveNode(taskId) {
  const task = myTasks.find(function(t) { return t.id === taskId; });
  if (!task) return;
  task.nodeStatus = '';
  task.currentNode += 1;
  task.progress = Math.round((task.currentNode / task.nodes.length) * 100);
  if (task.currentNode >= task.nodes.length) {
    task.status = 'done';
    task.progress = 100;
    // v7: 真实数据 - 任务完成获得积分和成长值
    const stars = task.stars || 2;
    const rating = task.rating || 4.0;
    const typeCoef = task.typeCoef || 1.0;
    const diffMod = task.diffMod || 1.0;
    const reward = REAL_DATA.completeTask(stars, rating, typeCoef, diffMod);
    const u = REAL_DATA.user;
    const zfLevel = REAL_DATA.getZhiFenLevel();
    showToast('🎉 任务完成！+' + reward.points + ' 积分 · +' + reward.exp + ' 经验 · ' + zfLevel.icon + zfLevel.name + ' · 值分 ' + u.zhiFen);
    syncRealDataToUI();
    // 添加真实事件到事件流
    profileEvents.unshift({
      id: 'r' + Date.now(),
      date: new Date().toLocaleString('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}),
      type: 'task',
      icon: '✅ 完成',
      title: '完成任务 +' + reward.points + ' 积分 · +' + reward.exp + ' 经验',
      desc: task.title + ' · 积分 ' + u.points + ' · 经验 ' + u.exp + ' · Lv.' + u.level + ' · 值分 ' + u.zhiFen,
      fav: false,
      isReal: true
    });
    renderProfileTimeline(profileCurrentFilter);
  } else {
    showToast('✅ 节点 ' + task.currentNode + ' 已通过，解锁下一步');
  }
  renderMyTasks();
  openTaskDetail(taskId);
}

// ===== v13: 任务分类管理（配置化 + 持久化） =====
const DEFAULT_FILTER_CONFIG = [
  { key: 'all', emoji: '📋', label: '全部', fixed: true },
  { key: 'flash', emoji: '⚡', label: '限时任务' },
  { key: 'life', emoji: '🏠', label: '生活任务' },
  { key: 'basic', emoji: '📌', label: '基础任务' },
  { key: 'work', emoji: '💻', label: '工作任务' },
  { key: 'biz', emoji: '🎯', label: '商业任务' },
  { key: 'sale', emoji: '💼', label: '销售任务' },
  { key: 'project', emoji: '📁', label: '项目任务' },
  { key: 'learn', emoji: '📚', label: '学习任务' },
  { key: 'role', emoji: '🏛️', label: '岗位/角色' }
];

function loadFilterConfig() {
  try {
    const raw = localStorage.getItem('wozhiyidian_filters_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length >= 2 && parsed[0].key === 'all') return parsed;
  } catch (e) {}
  return null;
}

function saveFilterConfig() {
  try {
    localStorage.setItem('wozhiyidian_filters_v1', JSON.stringify(FILTER_CONFIG));
  } catch (e) {}
}

let FILTER_CONFIG = loadFilterConfig() || JSON.parse(JSON.stringify(DEFAULT_FILTER_CONFIG));
let FILTER_MAP = buildFilterMap();

function buildFilterMap() {
  const map = {};
  FILTER_CONFIG.forEach(function(item) { map[item.key] = item.label; });
  return map;
}

function renderFilterPills(activeKey) {
  const wrap = document.querySelector('.tab-filter');
  if (!wrap) return;
  // 保留遮罩和提示层
  const masks = wrap.querySelectorAll('.tab-filter-mask, .tab-filter-hint');
  wrap.innerHTML = '';
  FILTER_CONFIG.forEach(function(item) {
    const pill = document.createElement('div');
    pill.className = 'filter-pill' + (item.key === activeKey ? ' active' : '');
    pill.setAttribute('data-filter', item.key);
    pill.innerHTML = '<span class="pill-emoji">' + (item.emoji || '') + '</span>' + escapeHtml(item.label);
    wrap.appendChild(pill);
  });
  masks.forEach(function(m) { wrap.appendChild(m); });
  bindFilterPillEvents();
  bindFilterLongPress();
  // 重新计算提示
  const evt = document.createEvent('HTMLEvents');
  evt.initEvent('scroll', true, false);
  wrap.dispatchEvent(evt);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

// Category page

function openCategoryPage(filter) {
  const page = document.getElementById('categoryPage');
  const body = document.getElementById('categoryBody');
  const title = document.getElementById('categoryTitle');
  const sectionName = FILTER_MAP[filter] || '分类任务';
  if (title) title.textContent = sectionName;
  if (!body || !page) return;

  let html = '';
  if (filter === 'role') {
    const roles = document.querySelectorAll('.role-card');
    if (roles.length) {
      html = '<div class="category-role-list">' + Array.prototype.slice.call(roles).map(function(r) { return r.outerHTML; }).join('') + '</div>';
    } else {
      html = '<div class="category-empty"><div class="empty-icon">🏛️</div><div class="empty-title">暂无岗位/角色</div><div>企业尚未发布可认领的岗位任务</div></div>';
    }
  } else {
    const cards = document.querySelectorAll('.task-card[data-task-section="' + sectionName + '"]');
    if (cards.length) {
      html = '<div class="category-task-list">' + Array.prototype.slice.call(cards).map(function(c) { return c.outerHTML; }).join('') + '</div>';
    } else {
      html = '<div class="category-empty"><div class="empty-icon">📭</div><div class="empty-title">暂无 ' + sectionName + '</div><div>该分类下暂时没有任务</div></div>';
    }
  }
  body.innerHTML = html;
  page.style.display = 'flex';
  requestAnimationFrame(function() { page.classList.add('show'); });

  document.querySelectorAll('.tab-filter .filter-pill').forEach(function(p) { p.classList.remove('active'); });
  const activePill = document.querySelector('.tab-filter .filter-pill[data-filter="' + filter + '"]');
  if (activePill) activePill.classList.add('active');
}

function closeCategoryPage() {
  const page = document.getElementById('categoryPage');
  if (!page) return;
  page.classList.remove('show');
  setTimeout(function() {
    page.style.display = 'none';
    document.querySelectorAll('.tab-filter .filter-pill').forEach(function(p) { p.classList.remove('active'); });
    const allPill = document.querySelector('.tab-filter .filter-pill[data-filter="all"]');
    if (allPill) allPill.classList.add('active');
  }, 250);
}

updateMyTaskCount();



// Note actions


document.querySelectorAll('.note-action').forEach(action => {

  action.addEventListener('click', function() {

    const type = this.dataset.action;

    if (type === 'like') {

      const num = parseInt(this.textContent.match(/\d+/)[0]);

      this.textContent = `❤️ ${num + 1} 赞`;

      this.style.color = '#ef4444';

    } else if (type === 'comment') {

      alert('💬 评论区\n（演示版：实际产品支持图文评论、@同事、表情回复）');

    } else if (type === 'share') {

      alert('🔗 分享到：\n• 微信好友\n• 朋友圈\n• 钉钉\n• 复制链接');

    } else if (type === 'share-report') {

      openShareReportModal();

    }

  });

});



// Growth header click - toggle radar visibility (collapsible)

function toggleGrowth() {

  const radar = document.getElementById('radarSection');

  const header = document.getElementById('growthHeader');

  if (radar) radar.classList.toggle('collapsed');

  header.classList.toggle('expanded');

}



// Sign-in button - toggle between signed/unsigned
let signedToday = false;

function doSignin() {

  if (signedToday) {

    alert('✅ 今日已签到\n明日再来领取奖励～');

    return;

  }

  // v7: 真实数据签到
  const signinResult = REAL_DATA.doSignin();
  if (signinResult.success) {
    signedToday = true;
    const u = REAL_DATA.user;
    const zfLevel = REAL_DATA.getZhiFenLevel();
    const treeSkin = REAL_DATA.getTreeSkin(u.level);
    let msg = '🎉 签到成功！\n\n🟢 真实数据已更新：\n';
    msg += '  +积分 ' + (signinResult.points + signinResult.bonus) + ' (基础 +' + signinResult.points + (signinResult.bonus > 0 ? ' · 连续奖励 +' + signinResult.bonus : '') + ')\n';
    msg += '  +经验 ' + signinResult.exp + '\n';
    msg += '  +经验 ' + signinResult.exp + ' (总计: ' + u.exp + ' · Lv.' + u.level + ' ' + treeSkin.icon + treeSkin.name + ')\n';
    msg += '  连续签到 ' + signinResult.streak + ' 天\n';
    msg += '  值分: ' + u.zhiFen + ' (' + zfLevel.icon + zfLevel.name + ' LDM=' + zfLevel.ldm + ')\n\n';
    msg += '五维雷达已更新：\n';
    msg += '  打卡量: ' + u.radar.checkin.grade + ' (' + u.radar.checkin.score + ')\n';
    msg += '  持续性: ' + u.radar.continuity.grade + ' (' + u.radar.continuity.score + ')\n';
    msg += '  完成任务: ' + u.radar.taskComplete.grade + ' (' + u.radar.taskComplete.score + ')\n';
    msg += '  分享积极性: ' + u.radar.share.grade + ' (' + u.radar.share.score + ')\n';
    msg += '  挑战创新: ' + u.radar.challenge.grade + ' (' + u.radar.challenge.score + ')';
    alert(msg);
    syncRealDataToUI();
    profileEvents.unshift({
      id: 'r' + Date.now(),
      date: new Date().toLocaleString('zh-CN', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}),
      type: 'signin', icon: '✓ 签到',
      title: '签到成功 +' + (signinResult.points + signinResult.bonus) + ' 积分 · +' + signinResult.exp + ' 经验',
      desc: '连续 ' + signinResult.streak + ' 天 · Lv.' + u.level + ' · 值分 ' + u.zhiFen,
      fav: false, isReal: true
    });
    renderProfileTimeline(profileCurrentFilter);
  }

}



// ===== v13: 签到历史日历 Modal =====
let _historyViewMonth = null; // { year, month }

function openSigninHistoryModal() {
  const m = document.getElementById('signinHistoryModal');
  if (!m) return;
  // 默认显示当前月份
  if (!_historyViewMonth) {
    const now = new Date();
    _historyViewMonth = { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  renderHistoryCalendar();
  m.classList.add('show');
}

function closeSigninHistoryModal() {
  const m = document.getElementById('signinHistoryModal');
  if (m) m.classList.remove('show');
}

function changeHistoryMonth(delta) {
  if (!_historyViewMonth) _historyViewMonth = { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
  _historyViewMonth.month += delta;
  if (_historyViewMonth.month > 12) { _historyViewMonth.month = 1; _historyViewMonth.year++; }
  if (_historyViewMonth.month < 1) { _historyViewMonth.month = 12; _historyViewMonth.year--; }
  renderHistoryCalendar();
}

function renderHistoryCalendar() {
  const { year, month } = _historyViewMonth;
  const monthLabel = document.getElementById('historyMonthLabel');
  if (monthLabel) monthLabel.textContent = year + ' 年 ' + month + ' 月';
  const cal = document.getElementById('historyCalendar');
  if (!cal) return;
  const dates = (REAL_DATA.user && REAL_DATA.user.signinDates) || [];
  // 1号是星期几 (0=日, 1=一...)
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const today = new Date();
  const todayStr = today.getFullYear() + '-' +
    String(today.getMonth()+1).padStart(2,'0') + '-' +
    String(today.getDate()).padStart(2,'0');
  const monthPrefix = year + '-' + String(month).padStart(2,'0');
  let html = '';
  // 表头：日 一 二 三 四 五 六
  const heads = ['日','一','二','三','四','五','六'];
  heads.forEach(h => {
    html += '<div style="text-align:center;font-size:11px;color:#9ca3af;font-weight:600;padding:4px 0">' + h + '</div>';
  });
  // 空白格
  for (let i = 0; i < firstDay; i++) {
    html += '<div></div>';
  }
  // 日期格
  let monthSignedCount = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = year + '-' + String(month).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const isSigned = dates.includes(dateStr);
    const isToday = (dateStr === todayStr);
    if (isSigned) monthSignedCount++;
    let bg, color, content;
    if (isToday) {
      bg = 'linear-gradient(135deg,#fb923c,#f97316)';
      color = '#fff';
      content = '今';
    } else if (isSigned) {
      bg = 'linear-gradient(135deg,#10b981,#059669)';
      color = '#fff';
      content = '✓';
    } else {
      bg = '#f5f5f7';
      color = '#9ca3af';
      content = d;
    }
    html += '<div style="aspect-ratio:1;background:' + bg + ';color:' + color + ';border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:' + (isToday || isSigned ? '14' : '12') + 'px;font-weight:' + (isToday || isSigned ? '700' : '500') + ';cursor:default" title="' + dateStr + (isSigned ? ' 已签到' : '') + '">' + content + '</div>';
  }
  cal.innerHTML = html;
  const stats = document.getElementById('historyMonthStats');
  if (stats) {
    const missed = Math.max(0, Math.min(daysInMonth, today.getMonth() + 1 === month && today.getFullYear() === year ? today.getDate() : daysInMonth) - monthSignedCount);
    stats.innerHTML = '已签 <strong style="color:#10b981">' + monthSignedCount + '</strong> 天 / 共 ' + daysInMonth + ' 天 · 漏签 <strong style="color:#ef4444">' + missed + '</strong> 天<br>累计签到 <strong style="color:#ff6b35">' + REAL_DATA.user.signinCount + '</strong> 天 · 连续 <strong style="color:#7c3aed">' + REAL_DATA.user.streak + '</strong> 天';
  }
}

// ===== v13: 值分构成 Modal =====
function openZhiFenIntroModal() {
  const m = document.getElementById('zhiFenIntroModal');
  if (m) m.classList.add('show');
}
function closeZhiFenIntroModal() {
  const m = document.getElementById('zhiFenIntroModal');
  if (m) m.classList.remove('show');
}

function openFaqModal() {
  alert('📋 常见问题\n\n该功能正在建设中，敬请期待～\n\n您可咨询：\n• 产品相关问题 → 联系产品经理\n• 计分规则 → 查看「值分构成」\n• 任务领取 → 联系您的任务发布者');
}


// Sign-in handled by doSignin() inline onclick



// Generate calendar

(function generateCalendar() {

  const cal = document.getElementById('calendar');

  if (!cal) { console.warn('calendar element not found, skip'); return; }

  const today = 22;

  for (let i = 1; i <= 31; i++) {

    const day = document.createElement('div');

    day.className = 'cal-day';

    if (i < today) day.classList.add('done');

    else if (i === today) day.classList.add('today');

    day.textContent = i;

    day.addEventListener('click', function() {

      if (!this.classList.contains('done') && !this.classList.contains('today')) {

        alert(`📅 ${i} 日\n漏签日，点击可补签（消耗 5 积分）`);

      }

    });

    cal.appendChild(day);

  }

})();



// Fruit click - open achievement detail modal

const achievementData = {

  champion: {

    icon: '🏆', title: '季度销售冠军', subtitle: 'Q3挑战业绩120万 · 2026-09-30 解锁',

    milestones: [

      { num: '1', title: '里程碑1：完成基础销售指标', verify: '✅ 业绩系统验证 · 2026-07-15' },

      { num: '2', title: '里程碑2：超额完成 110%', verify: '✅ 财务核对验证 · 2026-08-31' },

      { num: '3', title: '里程碑3：登顶部门销售榜', verify: '✅ 平台数据验证 · 2026-09-30' }

    ],

    verify: { icon: '🏛', name: '已获企业表彰', desc: 'CEO 特别奖 · 季度表彰大会颁发' },

    stats: [{ value: '120', unit: '万', label: '完成业绩' }, { value: '110', unit: '%', label: '超额完成' }, { value: 'No.1', unit: '', label: '部门排名' }]

  },

  signin: {

    icon: '📅', title: '100天签到', subtitle: '连续3个月不间断 · 2026-04-15 解锁',

    milestones: [

      { num: '1', title: '里程碑1：连续 30 天签到', verify: '✅ 系统自动验证 · 2026-01-15' },

      { num: '2', title: '里程碑2：连续 60 天签到', verify: '✅ 系统自动验证 · 2026-02-14' },

      { num: '3', title: '里程碑3：连续 100 天签到', verify: '✅ 系统自动验证 · 2026-04-15' }

    ],

    verify: { icon: '🔥', name: '已获系统认证', desc: '坚持勋章 · 平台官方颁发' },

    stats: [{ value: '100', unit: '天', label: '连续签到' }, { value: '0', unit: '天', label: '中断次数' }, { value: '2,000', unit: '点', label: '成就积分' }]

  },

  public: {

    icon: '💝', title: '公益大使', subtitle: '点亮山区孩子梦想 · 2026-08-10 解锁',

    milestones: [

      { num: '1', title: '里程碑1：公益捐赠 500 成长值', verify: '✅ 公益机构验证 · 2026-05-20' },

      { num: '2', title: '里程碑2：远程支教 10 小时', verify: '✅ 平台考勤验证 · 2026-06-15' },

      { num: '3', title: '里程碑3：发起公益活动', verify: '✅ 活动记录验证 · 2026-08-10' }

    ],

    verify: { icon: '🏛', name: '已获公益机构认证', desc: '中国青少年发展基金会 · 联合颁发' },

    stats: [{ value: '500', unit: '', label: '捐赠成长值' }, { value: '10', unit: 'h', label: '支教时长' }, { value: '3', unit: '次', label: '发起活动' }]

  },

  innovation: {

    icon: '💡', title: '产品创新奖', subtitle: '年度最佳提案 · 2026-12-20 解锁',

    milestones: [

      { num: '1', title: '里程碑1：提交创新提案', verify: '✅ 提案系统验证 · 2026-10-05' },

      { num: '2', title: '里程碑2：提案进入复审', verify: '✅ 评审委员会 · 2026-11-15' },

      { num: '3', title: '里程碑3：年度最佳提案', verify: '✅ 总裁办公会 · 2026-12-20' }

    ],

    verify: { icon: '🎖', name: '已获年度奖项', desc: '年度创新人物 · 集团表彰大会' },

    stats: [{ value: '12', unit: '份', label: '创新提案' }, { value: '5', unit: '万', label: '节省成本' }, { value: 'Top1', unit: '%', label: '提案采纳率' }]

  },

  bonus: {

    icon: '💎', title: '10万激励王', subtitle: '累计达成里程碑 · 2026-06-30 解锁',

    milestones: [

      { num: '1', title: '里程碑1：累计激励 ¥30,000', verify: '✅ 财务系统验证 · 2026-03-15' },

      { num: '2', title: '里程碑2：累计激励 ¥60,000', verify: '✅ 财务系统验证 · 2026-05-10' },

      { num: '3', title: '里程碑3：累计激励 ¥100,000', verify: '✅ 财务系统验证 · 2026-06-30' }

    ],

    verify: { icon: '💰', name: '已获百万里程碑', desc: '集团薪酬激励专项 · 财务部颁发' },

    stats: [{ value: '10', unit: '万', label: '累计激励' }, { value: '15', unit: '次', label: '获奖次数' }, { value: '100', unit: '%', label: '目标达成' }]

  },

  learn: {

    icon: '📚', title: '1000天学习', subtitle: '读书笔记100篇 · 2026-05-08 解锁',

    milestones: [

      { num: '1', title: '里程碑1：连续学习 30 天', verify: '✅ 系统自动验证 · 2025-08-08' },

      { num: '2', title: '里程碑2：累计笔记 50 篇', verify: '✅ 内容审核 · 2026-01-15' },

      { num: '3', title: '里程碑3：连续学习 1000 天', verify: '✅ 系统自动验证 · 2026-05-08' }

    ],

    verify: { icon: '🎓', name: '已获学习标兵', desc: '集团学习发展部 · 联合颁发' },

    stats: [{ value: '100', unit: '篇', label: '读书笔记' }, { value: '1,000', unit: '天', label: '连续学习' }, { value: '3.5', unit: 'h', label: '日均时长' }]

  },

  signin365: {

    icon: '🥈', title: '365天签到', subtitle: '坚持一整年不断签 · 2026-06-30 解锁',

    milestones: [

      { num: '1', title: '里程碑1：连续签到 200 天', verify: '✅ 系统自动验证 · 2025-12-31' },

      { num: '2', title: '里程碑2：连续签到 300 天', verify: '✅ 系统自动验证 · 2026-04-30' },

      { num: '3', title: '里程碑3：连续签到 365 天', verify: '✅ 系统自动验证 · 2026-06-30' }

    ],

    verify: { icon: '🏛', name: '已获年度坚持者', desc: '集团人力部 · 年度优秀员工' },

    stats: [{ value: '365', unit: '天', label: '连续签到' }, { value: '0', unit: '次', label: '中断' }, { value: '5,000', unit: '点', label: '成就积分' }]

  },

  signin1000: {

    icon: '🥇', title: '1000天签到', subtitle: '近3年坚持从不间断 · 2027-02-15 解锁',

    milestones: [

      { num: '1', title: '里程碑1：连续签到 500 天', verify: '✅ 系统自动验证 · 2026-09-15' },

      { num: '2', title: '里程碑2：连续签到 800 天', verify: '✅ 系统自动验证 · 2026-12-20' },

      { num: '3', title: '里程碑3：连续签到 1000 天', verify: '✅ 系统自动验证 · 2027-02-15' }

    ],

    verify: { icon: '👑', name: '已获里程碑冠军', desc: '集团 CEO 亲笔签名证书' },

    stats: [{ value: '1000', unit: '天', label: '连续签到' }, { value: '0', unit: '次', label: '中断' }, { value: '10,000', unit: '点', label: '成就积分' }]

  },

  target: {

    icon: '🏆', title: '100目标达成', subtitle: '累计完成100个任务目标 · 2026-08-20 解锁',

    milestones: [

      { num: '1', title: '里程碑1：累计完成 30 任务', verify: '✅ 任务系统验证 · 2025-11-15' },

      { num: '2', title: '里程碑2：累计完成 60 任务', verify: '✅ 任务系统验证 · 2026-04-20' },

      { num: '3', title: '里程碑3：累计完成 100 任务', verify: '✅ 任务系统验证 · 2026-08-20' }

    ],

    verify: { icon: '🎖', name: '已获百任务标兵', desc: '集团效能委员会 · 颁发' },

    stats: [{ value: '100', unit: '个', label: '完成任务' }, { value: '98', unit: '%', label: '一次通过率' }, { value: '36,559', unit: '点', label: '累计成长值' }]

  }

};



document.querySelectorAll('.fruit-group').forEach(fruit => {

  fruit.addEventListener('click', function() {

    openAchievement(this.dataset.id);

  });

});



// === V24 全局 data-action 事件委派（修复 .btn-share-pill 等非 .note-action 元素） ===

document.addEventListener('click', function(e) {

  const target = e.target.closest('[data-action]');

  if (!target) return;

  // 避免和已有的 .note-action 监听重复触发

  if (target.classList.contains('note-action')) return;

  const type = target.dataset.action;

  if (type === 'share-report') {

    openShareReportModal();

  }

});





function toggleAchievementTree() {

  const wrap = document.getElementById('achievementTreeWrap');

  const arrow = document.getElementById('achievementArrow');

  if (!wrap) return;

  wrap.classList.toggle('show');

  if (arrow) arrow.style.transform = wrap.classList.contains('show') ? 'rotate(180deg)' : 'rotate(0deg)';

}



function openAchievement(id) {

  const data = achievementData[id];

  if (!data) return;

    const html = `

      <div class="detail-icon-large">${data.icon}</div>

      <div class="detail-title">${data.title}</div>

      <div class="detail-subtitle">${data.subtitle}</div>

      <div class="detail-section">

        <div class="detail-section-title">📍 关键节点</div>

        ${data.milestones.map(m => `<div class="milestone-item"><div class="milestone-num">${m.num}</div><div class="milestone-content"><div class="milestone-title">${m.title}</div><div class="milestone-verify">${m.verify}</div></div></div>`).join('')}

      </div>

      <div class="detail-section">

        <div class="detail-section-title">🏛 企业审核认证</div>

        <div class="verify-box">

          <div class="verify-icon">${data.verify.icon}</div>

          <div class="verify-info"><h5>${data.verify.name}</h5><p>${data.verify.desc}</p></div>

        </div>

      </div>

      <div class="detail-section">

        <div class="detail-section-title">📊 成就数据</div>

        <div class="stats-row">

          ${data.stats.map(s => `<div class="stat-mini"><div class="stat-mini-value">${s.value}<span style="font-size:12px;font-weight:600">${s.unit}</span></div><div class="stat-mini-label">${s.label}</div></div>`).join('')}

        </div>

      </div>



      <!-- 成就激励卡：金币+积分 -->

      <div style="background:linear-gradient(135deg,rgba(251,191,36,0.15),rgba(245,158,11,0.08));border:1px solid rgba(251,191,36,0.3);border-radius:12px;padding:12px;margin-bottom:12px;display:flex;align-items:center;gap:10px">

        <div style="font-size:28px;flex-shrink:0">🪙</div>

        <div style="flex:1;min-width:0">

          <div style="font-size:12px;font-weight:700;color:#fbbf24">成就奖励已发放</div>

          <div style="font-size:10px;color:rgba(255,255,255,0.6);margin-top:2px">+${(data.stats && data.stats[2] && data.stats[2].value) || '0'} 成长值 · +${Math.floor(Math.random()*500+200)} 积分</div>

        </div>

        <div style="font-size:10px;padding:4px 8px;background:rgba(251,191,36,0.2);color:#fbbf24;border-radius:8px;font-weight:700">已入账</div>

      </div>



      <!-- 分享按钮 -->

      <button onclick="alert('分享给同事/朋友圈·生成海报')" style="width:100%;padding:12px;background:linear-gradient(135deg,#a78bfa,#7c3aed);border:none;color:#fff;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:8px">

        <span style="font-size:16px">🎉</span> 分享成就海报

      </button>

    `;

    document.getElementById('achievementContent').innerHTML = html;

    document.getElementById('achievementModal').classList.add('show');

}



function closeAchievement() {

  document.getElementById('achievementModal').classList.remove('show');

}



// Click outside modal to close

document.getElementById('achievementModal').addEventListener('click', function(e) {

  if (e.target === this) closeAchievement();

});



// AI arrow click

document.querySelector('.ai-arrow').addEventListener('click', () => {

  alert('🤖 AI 管家深度分析\n\n基于你过去 90 天的数据：\n• 优势：暂无数据，开始签到和完成任务吧\n• 待提升：五维雷达全面待提升\n• 建议：每天签到 + 每周领1个任务\n\n点击展开完整 AI 报告 →');

});



// Upload note button

document.querySelector('.upload-btn').addEventListener('click', () => {

  alert('📝 上传学习笔记\n\n请填写：\n• 笔记标题\n• 笔记内容（≥200 字）\n• 上传图片（≥1 张）\n• 选择关联任务\n• 标签分类');

});



// Top nav tabs - 切换三大视图

document.querySelectorAll('.nav-tab').forEach(tab => {

  tab.addEventListener('click', function() {

    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));

    this.classList.add('active');

    const view = this.getAttribute('data-view');

    const stage = document.querySelector('.stage');

    const dash = document.getElementById('enterprise-dashboard');

    if (view === 'enterprise') {

      if (stage) stage.style.display = 'none';

      if (dash) dash.style.display = 'block';

    } else {

      if (stage) stage.style.display = '';

      if (dash) dash.style.display = 'none';

    }

  });

});



// 企业端侧栏 + 顶部子 tab 切换

function switchDashTab(tab) {

  const scope = document.getElementById('enterprise-dashboard');

  if (!scope) return;

  scope.querySelectorAll('.dash-nav-item').forEach(n => n.classList.remove('active'));

  scope.querySelectorAll('[data-dash-sub]').forEach(b => b.classList.remove('active'));

  scope.querySelectorAll(`.dash-nav-item[data-dash-tab="${tab}"]`).forEach(n => n.classList.add('active'));

  scope.querySelectorAll(`.dash-tab[data-dash-sub="${tab}"]`).forEach(b => b.classList.add('active'));

  scope.querySelectorAll('.dash-panel').forEach(p => p.style.display = 'none');

  const panel = document.getElementById('dash-' + tab);

  if (panel) panel.style.display = 'block';

}

const ent_dash = document.getElementById('enterprise-dashboard');

if (ent_dash) {

  ent_dash.querySelectorAll('.dash-nav-item').forEach(item => {

    item.addEventListener('click', function() {

      switchDashTab(this.getAttribute('data-dash-tab'));

    });

  });

  ent_dash.querySelectorAll('.dash-tab').forEach(btn => {

    btn.addEventListener('click', function() {

      switchDashTab(this.getAttribute('data-dash-sub'));

    });

  });

}



// 审批操作

function approveTask(btn, action) {

  const item = btn.closest('.approval-item');

  const title = item.querySelector('.approval-title').textContent.trim();

  const msg = action === 'approve'

    ? '✅ 已通过审批\n\n' + title + '\n\n任务已进入「任务市场」，全员可认领。'

    : '❌ 已驳回申请\n\n' + title + '\n\n请补充说明驳回原因并通知发起人。';

  alert(msg);

  item.style.opacity = '0.4';

  item.style.pointerEvents = 'none';

  const badge = document.querySelector('.dash-nav-badge');

  if (badge) {

    const n = parseInt(badge.textContent) - 1;

    badge.textContent = n;

    if (n <= 0) badge.style.display = 'none';

  }

}



// AI 建议

function showAIAdvice() {

  alert('🤖 AI 智能分析\n\n' +

    '【本周洞察】\n' +

    '• 任务完成数 +23% ↑，主要来自销售部 Q3 冲刺\n' +

    '• 打卡伙伴 327/412，建议对未打卡用户发送提醒\n' +

    '• 奖金池 ¥580,000，预计本月发放率 65%\n\n' +

    '【AI 建议】\n' +

    '1. 为「客户拜访 30 家」增加 1 个里程碑节点\n' +

    '2. 对 3 天未打卡用户自动发送激励推送\n' +

    '3. 排行榜第 4-10 名设置追赶奖励机制');

}



/* =============== script block 1 =============== */




function openPublishFromDash(type) {

  // 先切回个人端视图（因为 modal 主要是个人端用的）

  const employeeTab = document.querySelector('.nav-tab[data-view="employee"]');

  if (employeeTab && !employeeTab.classList.contains('active')) {

    employeeTab.click();

  }

  setTimeout(() => {

    const fab = document.getElementById('fab');

    if (fab) fab.click();

    setTimeout(() => {

      const tabItem = document.querySelector('.publish-tab-item[data-publish-tab="' + type + '"]');

      if (tabItem) {

        tabItem.classList.remove('persona-tab-hidden');

        tabItem.click();

      }

    }, 200);

  }, 200);

  console.log('[V19] openPublishFromDash: ' + type);

}



function updatePublishTabsForRole() {

  const navView = document.querySelector('.nav-tab.active');

  const isEnterprise = navView && navView.getAttribute('data-view') === 'enterprise';

  document.querySelectorAll('.publish-tab-item').forEach(t => {

    if (t.getAttribute('data-publish-tab') === 'role') {

      if (isEnterprise) t.classList.remove('persona-tab-hidden');

      else t.classList.add('persona-tab-hidden');

    }

  });

  document.querySelectorAll('.dash-publish-btn').forEach(b => {

    if (isEnterprise) b.classList.remove('persona-tab-hidden');

    else b.classList.add('persona-tab-hidden');

  });

  console.log('[V19] 发布 Tab 状态: isEnterprise=' + isEnterprise);

}



document.addEventListener('DOMContentLoaded', () => {

  updatePublishTabsForRole();

  document.querySelectorAll('.nav-tab').forEach(nav => {

    nav.addEventListener('click', () => setTimeout(updatePublishTabsForRole, 100));

  });

  const fab = document.getElementById('fab');

  if (fab) fab.addEventListener('click', () => setTimeout(updatePublishTabsForRole, 50));

});



function selectTaskType(t) {

  document.querySelectorAll('.task-type-option').forEach(function(o) { o.classList.remove('active'); });

  var target = document.querySelector('.task-type-option[data-task-type="' + t + '"]');

  if (target) target.classList.add('active');

  var tp = document.getElementById('timeEditPanel');

  var gp = document.getElementById('goalEditPanel');

  var ms = document.getElementById('milestoneSection');

  if (t === 'time') {

    if (tp) tp.hidden = false;

    if (gp) gp.hidden = true;

    if (ms) ms.hidden = true;

  } else {

    if (tp) tp.hidden = true;

    if (gp) gp.hidden = false;

    if (ms) ms.hidden = false;

  }

}

function toggleUnlimitedDays() {

  var cb = document.getElementById('timeUnlimited');

  var inp = document.getElementById('timeDays');

  if (cb && inp) { inp.disabled = cb.checked; if (cb.checked) inp.value = ''; else if (!inp.value) inp.value = '7'; }

}

/* ===== 悬赏权模块交互 (Result Bounty Module) ===== */
function toggleBounty() {
  var cb = document.getElementById('bountyToggle');
  var sec = document.getElementById('bountySection');
  if (cb && sec) {
    sec.hidden = !cb.checked;
    if (!cb.checked) {
      // 取消勾选时重置状态
      var bonus = document.getElementById('bountyExchangeBonus');
      var bar = document.getElementById('bountyProgressBar');
      if (bonus) bonus.textContent = '+0%';
      if (bar) bar.style.width = '0%';
    }
  }
}

function selectBountyStar(level) {
  document.querySelectorAll('.bounty-star-card').forEach(function(c) {
    c.classList.toggle('active', parseInt(c.dataset.level) === level);
  });
  // v4.0: 5星体系，成长值=星级×2，积分基础值=星级×评分×10
  var stars = ['', '⭐', '⭐⭐', '⭐⭐⭐', '⭐⭐⭐⭐', '⭐⭐⭐⭐⭐'];
  var amounts = ['', '¥500', '¥2,000', '¥5,000', '¥15,000', '¥50,000'];
  var gzValues = ['', '+2 成长值', '+4 成长值', '+6 成长值', '+8 成长值', '+10 成长值'];
  var ptBase = ['', '10-50 积分', '20-100 积分', '30-150 积分', '40-200 积分', '50-250 积分'];
  alert('已选 ' + stars[level] + ' ' + level + '星\n' +
    '基础悬赏金：' + amounts[level] + '\n' +
    '成长值：' + gzValues[level] + '\n' +
    '积分范围：' + ptBase[level] + '\n' +
    '━━ v4.0 公式 ━━\n' +
    '成长值 = ' + level + ' × 2 = ' + (level * 2) + '\n' +
    '积分 = ' + level + ' × 评分 × 10 × 类型系数 × 难度修正');
}

function redeemBounty(times) {
  var bonus = document.getElementById('bountyExchangeBonus');
  var bar = document.getElementById('bountyProgressBar');
  // v4.0: 兑换成本调整为 3000/6000 积分
  var cost = times * 3000;
  var pct = times * 5;
  if (bonus) bonus.textContent = '+' + pct + '%';
  if (bar) bar.style.width = (pct * 5) + '%';
  alert('✅ 兑换成功！\n\n消耗积分：' + cost + '\n提升加成：+' + pct + '%\n\n注：积分可在兑换商店获取更多价值');
}


function toggleTimeImgUpload() {

  var cb = document.getElementById('timeNeedImg');

  var area = document.getElementById('timeImgUploadArea');

  if (cb && area) { area.hidden = !cb.checked; }

}

function addCheckNode() {

  var c = document.getElementById('checkNodes');

  if (!c) return;

  var n = c.children.length + 1;

  var row = document.createElement('div');

  row.className = 'node-row';

  row.innerHTML = '<span class="node-state state-pending" onclick="cycleNodeState(this)">○</span><input type="text" class="form-input" placeholder="节点 ' + n + ' 描述" value=""><span class="node-remove" onclick="removeCheckNode(this)">×</span>';

  c.appendChild(row);

}

function removeCheckNode(el) {

  if (!el) return;

  var row = el.closest('.node-row');

  var c = document.getElementById('checkNodes');

  if (c && c.children.length > 1 && row) row.remove();

}

function cycleNodeState(el) {

  if (!el) return;

  if (el.classList.contains('state-pending')) {

    el.classList.remove('state-pending'); el.classList.add('state-pass'); el.textContent = '✓';

  } else if (el.classList.contains('state-pass')) {

    el.classList.remove('state-pass'); el.classList.add('state-fail'); el.textContent = '✗';

  } else {

    el.classList.remove('state-fail'); el.classList.add('state-pending'); el.textContent = '○';

  }

}



/* =============== script block 2 =============== */


// ============== 共享数据层（与个人端王大锤打通） ==============


/* ============================================================
 * v10: 内测初始状态 — 值分100/积分0/经验0/等级1 — 签到/打卡/完成任务获得真实数据
 * 真实数据用 🟢 绿灯标记，演示数据用 🟡 黄灯标记
 * ============================================================ */

// ===== v9: 真实用户数据（三端共享）— v2.0 三体系 =====
// 值分：100起步，LDM前快后慢，5级（萌芽→扎根→茁壮→繁茂→参天）
// 积分：0起步，防通胀（8000上限/季度过期/企业锁定），节点即时发放
// 等级经验：0起步，50级，8阶段成就树皮肤，16项会员权益
// ===== v13: 签到数据 localStorage 持久化 =====
// 持久化键：仅保存签到相关的真实数据（避免污染其他演示数据）
const SIGNIN_STORAGE_KEY = 'wozhiyidian_signin_v1';
function loadSigninFromStorage() {
  try {
    const raw = localStorage.getItem(SIGNIN_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}
function saveSigninToStorage(data) {
  try {
    localStorage.setItem(SIGNIN_STORAGE_KEY, JSON.stringify(data));
  } catch (e) {}
}

// ===== v17: 用户所选公司持久化（前后端打通） =====
const USER_COMPANY_KEY = 'wozhiyidian_user_company_v1';
const USER_TEAM_KEY = 'wozhiyidian_user_team_v1';

function loadUserCompanyFromStorage() {
  try {
    const raw = localStorage.getItem(USER_COMPANY_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}
function saveUserCompanyToStorage(company) {
  try {
    if (!company || !company.id) return;
    localStorage.setItem(USER_COMPANY_KEY, JSON.stringify({
      companyId: company.id,
      companyName: company.name
    }));
  } catch (e) {}
}

// v18: 团队/部门信息持久化
function loadUserTeamFromStorage() {
  try {
    const raw = localStorage.getItem(USER_TEAM_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}
function saveUserTeamToStorage(team) {
  try {
    if (!team) return;
    localStorage.setItem(USER_TEAM_KEY, JSON.stringify(team));
  } catch (e) {}
}

// v18: 可选部门/团队定义
const DEPARTMENT_LIST = [
  { id: 'd_sales', name: '销售部', emoji: '📈', desc: '拓展客户、完成销售目标' },
  { id: 'd_product', name: '产品部', emoji: '📱', desc: '产品规划、需求分析与设计' },
  { id: 'd_dev', name: '研发部', emoji: '💻', desc: '技术研发、系统实现' },
  { id: 'd_market', name: '市场部', emoji: '📣', desc: '品牌推广、市场活动' },
  { id: 'd_finance', name: '财务部', emoji: '💰', desc: '财务管理、预算核算' },
  { id: 'd_hr', name: '人力资源部', emoji: '👥', desc: '人才招聘、组织发展' },
  { id: 'd_ops', name: '运营部', emoji: '⚙️', desc: '日常运营、流程优化' },
  { id: 'd_service', name: '客服部', emoji: '🎧', desc: '客户服务、问题解决' }
];

// v18: 部门/团队辅助函数
function getDepartmentById(id) {
  return DEPARTMENT_LIST.find(function(d) { return d.id === id; }) || null;
}
function getDepartmentName(id) {
  var d = getDepartmentById(id);
  return d ? d.name : '';
}

const REAL_DATA = {
  user: (function() {
    const baseUser = {
      id: 'u_h001',
      name: '王大锤',
      avatar: '🧑‍💼',
      department: '销售部',
      role: '高级产品经理',
      companyName: '华胜科技',
      companyId: 'c001',
      // v18: 团队/部门与入司/入团时间
      departmentId: 'd_sales',
      departmentName: '销售部',
      joinCompanyDate: '',
      joinTeamDate: '',
      teamAuditStatus: 'approved', // null/pending/approved/rejected
      // === 值分 ===
      zhiFen: 30,
      zhiFenInitial: 30,
      zhiFenHistory: [
        { week: '初始', change: 0, reason: '注册完成，初始值分 30 分（新种阶段·种子还在土里）', radar: null, total: 30 }
      ],
      consecutiveZeroWeeks: 0,
      // === 积分（内部货币）===
      points: 0,
      pointHistory: [],
      pointsCap: 8000,
      // === 等级经验 ===
      exp: 0,
      level: 1,
      // === 成长值（保留兼容旧UI）===
      growth: 0,
      // === 五维雷达 ===
      radar: {
        checkin: { grade: 'C', score: 40 },
        continuity: { grade: 'C', score: 35 },
        taskComplete: { grade: 'C', score: 30 },
        share: { grade: 'D', score: 20 },
        challenge: { grade: 'D', score: 15 }
      },
      // === 行为统计 ===
      streak: 0,
      lastSigninDate: null,
      tasksCompleted: 0,
      tasksOngoing: 0,
      taskCreated: 0,     // 已创建任务数（发布配额）
      taskQuota: 5,       // 可创建任务配额上限
      signinCount: 0,
      signinDates: [],
      shareCount: 0,
      challengeCount: 0,
      // === 成就 ===
      badges: [],
      certificates: []
    };
    // 合并 localStorage 中的真实签到数据
    const saved = loadSigninFromStorage();
    if (saved) {
      baseUser.lastSigninDate = saved.lastSigninDate || null;
      baseUser.signinDates = Array.isArray(saved.signinDates) ? saved.signinDates : [];
      baseUser.signinCount = typeof saved.signinCount === 'number' ? saved.signinCount : 0;
      baseUser.streak = typeof saved.streak === 'number' ? saved.streak : 0;
      baseUser.points = typeof saved.points === 'number' ? saved.points : 0;
      baseUser.exp = typeof saved.exp === 'number' ? saved.exp : 0;
      baseUser.level = typeof saved.level === 'number' ? saved.level : 1;
      baseUser.growth = typeof saved.growth === 'number' ? saved.growth : 0;
      baseUser.taskCreated = typeof saved.taskCreated === 'number' ? saved.taskCreated : 0;
      baseUser.taskQuota = typeof saved.taskQuota === 'number' ? saved.taskQuota : 5;
      baseUser.radar = saved.radar || baseUser.radar;
    }
    // v17: 恢复用户选择的公司
    const savedCompany = loadUserCompanyFromStorage();
    if (savedCompany && savedCompany.companyId) {
      baseUser.companyId = savedCompany.companyId;
      baseUser.companyName = savedCompany.companyName;
    }
    // v18: 恢复用户选择的团队/部门及入司/入团时间
    const savedTeam = loadUserTeamFromStorage();
    if (savedTeam) {
      if (savedTeam.departmentId) baseUser.departmentId = savedTeam.departmentId;
      if (savedTeam.departmentName) baseUser.departmentName = savedTeam.departmentName;
      if (savedTeam.joinCompanyDate !== undefined) baseUser.joinCompanyDate = savedTeam.joinCompanyDate;
      if (savedTeam.joinTeamDate !== undefined) baseUser.joinTeamDate = savedTeam.joinTeamDate;
      if (savedTeam.teamAuditStatus) baseUser.teamAuditStatus = savedTeam.teamAuditStatus;
    }
    return baseUser;
  })(),

  // ===== 值分等级体系（6级，前快后慢）=====
  // 设计区间：新种0-99 · 萌芽100-139 · 扎根140-199 · 茁壮200-299 · 繁茂300-449 · 参天450+
  zhiFenLevels: [
    { name: '新种', min: 30, max: 99, ldm: 0.70, color: '#78716c', icon: '🌰', next: 100 },
    { name: '萌芽', min: 100, max: 139, ldm: 0.85, color: '#a16207', icon: '🌱', next: 140 },
    { name: '扎根', min: 140, max: 199, ldm: 1.00, color: '#22c55e', icon: '🌿', next: 200 },
    { name: '茁壮', min: 200, max: 299, ldm: 1.15, color: '#15803d', icon: '🌳', next: 300 },
    { name: '繁茂', min: 300, max: 449, ldm: 1.30, color: '#7c3aed', icon: '🌸', next: 450 },
    { name: '参天', min: 450, max: 9999, ldm: 1.50, color: '#f59e0b', icon: '🌲', next: null }
  ],

  // 获取值分等级
  getZhiFenLevel: function() {
    const zf = this.user.zhiFen;
    for (let i = this.zhiFenLevels.length - 1; i >= 0; i--) {
      if (zf >= this.zhiFenLevels[i].min) return this.zhiFenLevels[i];
    }
    return this.zhiFenLevels[0];
  },

  // 获取值分等级加成（影响积分获取）
  getZhiFenBonus: function() {
    const lv = this.getZhiFenLevel();
    if (lv.ldm <= 0.70) return 0.9;   // 新种
    if (lv.ldm <= 0.85) return 1.0;   // 萌芽
    if (lv.ldm <= 1.00) return 1.0;   // 扎根
    if (lv.ldm <= 1.15) return 1.1;   // 茁壮
    if (lv.ldm <= 1.30) return 1.2;   // 繁茂
    return 1.3;                        // 参天
  },

  // ===== 值分计算（v2.0: LDM前快后慢）=====
  calcZhiFenChange: function() {
    const r = this.user.radar;
    const dims = [r.checkin, r.continuity, r.taskComplete, r.share, r.challenge];
    // 加权综合分
    const score = Math.round(
      r.checkin.score * 0.25 + r.continuity.score * 0.20 +
      r.taskComplete.score * 0.30 + r.share.score * 0.10 +
      r.challenge.score * 0.15
    );
    // 均衡度修正
    const minDim = Math.min(...dims.map(d => d.score));
    const allAbove60 = dims.every(d => d.score >= 60);
    let adjustedScore = score;
    if (minDim < score * 0.5) adjustedScore = Math.round(adjustedScore * 0.85);
    if (allAbove60) adjustedScore = Math.round(adjustedScore * 1.05);

    // LDM 等级难度系数
    const ldm = this.getZhiFenLevel().ldm;
    const T1 = Math.round(50 * ldm);  // +1 门槛
    const T2 = Math.round(80 * ldm);  // +2 门槛

    let change = 0;
    let reason = '';
    if (adjustedScore >= T2) {
      change = 2;
      reason = '五维优秀(综合' + adjustedScore + '≥' + T2 + ')，本周 +2 值分';
    } else if (adjustedScore >= T1) {
      change = 1;
      reason = '五维良好(综合' + adjustedScore + '≥' + T1 + ')，本周 +1 值分';
    } else {
      // 连续未加分保护（第3周降低门槛70%）
      if (this.user.consecutiveZeroWeeks >= 2 && adjustedScore >= T1 * 0.7) {
        change = 1;
        reason = '连续两周未加分，保底机制触发(综合' + adjustedScore + '≥' + Math.round(T1 * 0.7) + ')，本周 +1 值分';
      } else {
        change = 0;
        reason = '五维不足(综合' + adjustedScore + '<' + T1 + ')，本周不加分';
      }
    }
    return { change, reason, score: adjustedScore, ldm, T1, T2 };
  },

  // 更新五维雷达
  updateRadar: function() {
    const u = this.user;
    const grade = function(s) {
      return s >= 90 ? 'A+' : s >= 80 ? 'A' : s >= 70 ? 'B+' : s >= 60 ? 'B' : s >= 40 ? 'C' : 'D';
    };
    u.radar.checkin.score = Math.min(100, u.signinCount * 5);
    u.radar.checkin.grade = grade(u.radar.checkin.score);
    u.radar.continuity.score = Math.min(100, u.streak * 3);
    u.radar.continuity.grade = grade(u.radar.continuity.score);
    u.radar.taskComplete.score = Math.min(100, u.tasksCompleted * 15);
    u.radar.taskComplete.grade = grade(u.radar.taskComplete.score);
    u.radar.share.score = Math.min(100, u.shareCount * 20);
    u.radar.share.grade = grade(u.radar.share.score);
    u.radar.challenge.score = Math.min(100, u.challengeCount * 25);
    u.radar.challenge.grade = grade(u.radar.challenge.score);
  },

  // ===== 积分体系（v2.0: 防通胀内部货币）=====

  // 计算及时性系数
  calcTimelyMod: function(claimedAt) {
    if (!claimedAt) return 1.2;  // 默认7天内
    const hours = (Date.now() - claimedAt) / (3600 * 1000);
    if (hours <= 48) return 1.5;   // 48h内完成
    if (hours <= 168) return 1.2;  // 7天内
    return 1.0;                     // 超时
  },

  // 获取难度系数
  getDiffMod: function(diffMod) {
    const mods = { 0.8: 0.8, 0.9: 0.8, 1.0: 1.0, 1.1: 1.3, 1.3: 1.3, 1.6: 1.6 };
    return mods[diffMod] || diffMod || 1.0;
  },

  // 任务节点积分发放（主要获取方式）
  awardTaskNodePoints: function(stars, rating, typeCoef, diffMod, claimedAt) {
    const u = this.user;
    const timely = this.calcTimelyMod(claimedAt);
    const diff = this.getDiffMod(diffMod);
    const levelBonus = this.getZhiFenBonus();
    let points = Math.round(stars * 10 * diff * timely * levelBonus);

    // 余额上限检查
    const before = u.points;
    if (before >= u.pointsCap) {
      points = Math.round(points * 0.5);  // 超上限折半
    } else if (before + points > u.pointsCap) {
      points = u.pointsCap - before;  // 截断
    }
    u.points += points;

    // 记录获取时间（用于过期计算）
    u.pointHistory.push({
      amount: points,
      earnedAt: Date.now(),
      expiresAt: Date.now() + 180 * 24 * 3600 * 1000
    });

    return { points, timely, levelBonus, totalPoints: u.points };
  },

  // 签到：+8积分 +5经验，streak+1
  doSignin: function() {
    const u = this.user;
    const now = new Date();
    const today = now.toDateString();
    if (u.lastSigninDate === today) return { success: false, msg: '今天已签到过了' };
    u.lastSigninDate = today;
    u.streak += 1;
    u.signinCount += 1;
    // 记录签到日期（YYYY-MM-DD）
    const dateStr = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0');
    if (!u.signinDates.includes(dateStr)) u.signinDates.push(dateStr);
    // 积分
    let bonus = 0;
    if (u.streak % 100 === 0) bonus = 50;
    else if (u.streak % 30 === 0) bonus = 20;
    else if (u.streak % 14 === 0) bonus = 10;
    else if (u.streak % 7 === 0) bonus = 5;
    u.points += 8 + bonus;
    // 经验
    let expGain = 5;
    if (u.streak % 30 === 0) expGain += 200;
    else if (u.streak % 7 === 0) expGain += 50;
    this.awardExperience(expGain);
    this.updateRadar();
    // v13: 持久化到 localStorage
    saveSigninToStorage({
      lastSigninDate: u.lastSigninDate,
      signinDates: u.signinDates,
      signinCount: u.signinCount,
      streak: u.streak,
      points: u.points,
      exp: u.exp,
      level: u.level,
      growth: u.growth,
      taskCreated: u.taskCreated,
      taskQuota: u.taskQuota,
      radar: u.radar
    });
    return { success: true, points: 8, bonus: bonus, exp: expGain, streak: u.streak };
  },

  // 完成任务（兼容旧接口，内部调用 awardTaskNodePoints）
  completeTask: function(stars, rating, typeCoef, diffMod) {
    const u = this.user;
    const result = this.awardTaskNodePoints(stars, rating, typeCoef, diffMod, null);
    // 成长值
    const gz = stars * 2;
    u.growth += gz;
    u.tasksCompleted += 1;
    // 经验：星级×20 + 全完成奖励星级×30
    const expGain = stars * 20 + stars * 30;
    this.awardExperience(expGain);
    // 挑战统计
    if (stars >= 3) u.challengeCount += 1;
    this.updateRadar();
    return { points: result.points, growth: gz, exp: expGain, totalPoints: u.points, totalGrowth: u.growth };
  },

  // 分享行为
  doShare: function() {
    this.user.shareCount += 1;
    this.user.points += 10;
    this.awardExperience(10);
    this.updateRadar();
    return { points: 10, exp: 10, totalPoints: this.user.points };
  },

  // ===== 等级经验体系 =====
  // 等级公式：threshold(n) = 25 * n * (n+1)
  calcLevel: function(exp) {
    const n = Math.floor((-1 + Math.sqrt(1 + 4 * exp / 25)) / 2);
    return Math.max(1, n);
  },

  // 获取等级阈值
  getLevelThreshold: function(level) {
    return 25 * level * (level + 1);
  },

  // 获取成就树皮肤
  getTreeSkin: function(level) {
    if (level < 5)  return { name: '种子', icon: '🌰', color: '#a16207' };
    if (level < 10) return { name: '幼苗', icon: '🌱', color: '#22c55e' };
    if (level < 15) return { name: '小树', icon: '🌿', color: '#15803d' };
    if (level < 20) return { name: '青树', icon: '🌳', color: '#3b82f6' };
    if (level < 30) return { name: '繁花', icon: '🌸', color: '#ec4899' };
    if (level < 40) return { name: '金叶', icon: '🍂', color: '#f59e0b' };
    if (level < 50) return { name: '星辉', icon: '✨', color: '#7c3aed' };
    return { name: '万象', icon: '🌌', color: '#f0abfc' };
  },

  // 获取会员权益列表
  getUnlockedPerks: function(level) {
    const perks = [];
    if (level >= 3)  perks.push({ lv: 3,  name: '铜色头像框', type: '功能' });
    if (level >= 5)  perks.push({ lv: 5,  name: '优先任务推荐', type: '功能' });
    if (level >= 8)  perks.push({ lv: 8,  name: '专属每日奖励任务', type: '功能' });
    if (level >= 10) perks.push({ lv: 10, name: '银色头像框+称号自定义', type: '荣誉' });
    if (level >= 12) perks.push({ lv: 12, name: '任务重做券 2张/月', type: '功能' });
    if (level >= 15) perks.push({ lv: 15, name: '成就树展示页开放', type: '功能' });
    if (level >= 20) perks.push({ lv: 20, name: '金色头像框+主题切换', type: '荣誉' });
    if (level >= 25) perks.push({ lv: 25, name: '积分预借额度200', type: '功能' });
    if (level >= 30) perks.push({ lv: 30, name: '导师资格+审核权', type: '荣誉' });
    if (level >= 40) perks.push({ lv: 40, name: '铂金头像框+年度积分×1.2', type: '荣誉' });
    if (level >= 50) perks.push({ lv: 50, name: '传说头像框+年度积分×1.5', type: '荣誉' });
    return perks;
  },

  // 发放经验并检查升级
  awardExperience: function(amount) {
    const u = this.user;
    const oldLevel = u.level;
    u.exp += amount;
    const newLevel = this.calcLevel(u.exp);
    if (newLevel > oldLevel) {
      u.level = newLevel;
      const oldSkin = this.getTreeSkin(oldLevel);
      const newSkin = this.getTreeSkin(newLevel);
      if (oldSkin.name !== newSkin.name) {
        showToast('🌳 成就树进化！' + oldSkin.icon + oldSkin.name + ' → ' + newSkin.icon + newSkin.name);
      }
      showToast('⬆️ 等级提升！Lv.' + oldLevel + ' → Lv.' + newLevel);
    }
  },

  // 获取展示值
  getZhiFen: function() { return this.user.zhiFen; },
  getPoints: function() { return this.user.points; },
  getGrowth: function() { return this.user.growth; },
  getExp: function() { return this.user.exp; },
  getLevel: function() { return this.user.level; },

  // 模拟每周值分更新
  weeklyUpdate: function() {
    const result = this.calcZhiFenChange();
    this.user.zhiFen += result.change;
    this.user.consecutiveZeroWeeks = (result.change === 0) ? this.user.consecutiveZeroWeeks + 1 : 0;
    this.user.zhiFenHistory.push({
      week: '第' + (this.user.zhiFenHistory.length) + '周',
      change: result.change,
      reason: result.reason,
      radar: JSON.parse(JSON.stringify(this.user.radar)),
      total: this.user.zhiFen,
      ldm: result.ldm
    });
    return result;
  }
};

// ===== 数据标签渲染工具 =====
function realTag() {
  return '<span class="data-tag data-tag-real"><span class="data-tag-dot real"></span>真实数据</span>';
}
function demoTag() {
  return '<span class="data-tag data-tag-demo"><span class="data-tag-dot demo"></span>演示数据</span>';
}
function realBanner(text) {
  return '<div class="real-section-banner">🟢 ' + text + '</div>';
}
function demoBanner(text) {
  return '<div class="demo-section-banner">🟡 ' + (text || '以下为演示数据，仅供展示参考') + '</div>';
}

// ===== 同步真实数据到个人端UI（v9: 含等级/经验/值分等级）=====
function syncRealDataToUI() {
  const u = REAL_DATA.user;
  const zfLevel = REAL_DATA.getZhiFenLevel();
  const treeSkin = REAL_DATA.getTreeSkin(u.level);
  // 值分（含等级名）
  const zfEl = document.querySelector('.growth-score-pill');
  if (zfEl) {
    zfEl.innerHTML = u.zhiFen + ' 值分 <span style="opacity:0.7;font-size:10px">' + zfLevel.icon + zfLevel.name + '</span> <span class="growth-toggle-icon">▼</span>';
  }
  // 积分显示
  document.querySelectorAll('[data-real-points]').forEach(el => {
    el.textContent = u.points.toLocaleString();
  });
  // 成长值显示
  document.querySelectorAll('[data-real-growth]').forEach(el => {
    el.textContent = u.growth.toLocaleString();
  });
  // 个人端页头值分
  document.querySelectorAll('[data-real-zhifen]').forEach(el => {
    el.textContent = u.zhiFen;
  });
  // 任务页：可创建任务配额 X/5
  const quotaEl = document.getElementById('taskQuotaDisplay');
  if (quotaEl) {
    quotaEl.textContent = u.taskCreated + '/' + u.taskQuota;
  }
  // 任务页：任务完成率（基于已领取任务）
  const progressEl = document.getElementById('taskProgressDisplay');
  if (progressEl) {
    const totalTasks = myTasks.length;
    const completedTasks = myTasks.filter(function(t) { return t.status === 'done'; }).length;
    const rate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    progressEl.textContent = rate + '%';
  }
  // 等级/经验显示
  document.querySelectorAll('[data-real-level]').forEach(el => {
    el.textContent = 'Lv.' + u.level;
  });
  document.querySelectorAll('[data-real-exp]').forEach(el => {
    el.textContent = u.exp.toLocaleString();
  });
  // 成就树皮肤
  document.querySelectorAll('[data-real-skin]').forEach(el => {
    el.textContent = treeSkin.icon + ' ' + treeSkin.name;
  });
  // 我的页：经验条与四列统计
  const profileExpFill = document.getElementById('profileExpFill');
  const profileLevelEl = document.getElementById('profileLevel');
  const profileExpEl = document.getElementById('profileExp');
  const profileNextLevelEl = document.getElementById('profileNextLevel');
  const profileRemainExpEl = document.getElementById('profileRemainExp');
  const profileZhiFenEl = document.getElementById('profileZhiFen');
  const profilePointsEl = document.getElementById('profilePoints');
  const profileBadgesEl = document.getElementById('profileBadges');
  const profileCertsEl = document.getElementById('profileCerts');
  if (profileLevelEl) profileLevelEl.textContent = u.level;
  if (profileExpEl) profileExpEl.textContent = u.exp.toLocaleString();
  if (profileZhiFenEl) profileZhiFenEl.textContent = u.zhiFen;
  if (profilePointsEl) profilePointsEl.textContent = u.points.toLocaleString();
  if (profileBadgesEl) profileBadgesEl.textContent = u.badges.length;
  if (profileCertsEl) profileCertsEl.textContent = u.certificates.length;
  if (profileNextLevelEl) profileNextLevelEl.textContent = u.level + 1;
  if (profileRemainExpEl) {
    const nextTh = REAL_DATA.getLevelThreshold(u.level + 1);
    profileRemainExpEl.textContent = Math.max(0, nextTh - u.exp).toLocaleString();
  }
  if (profileExpFill) {
    const curTh = REAL_DATA.getLevelThreshold(u.level);
    const nextTh = REAL_DATA.getLevelThreshold(u.level + 1);
    const pct = u.exp >= nextTh ? 100 : Math.round(((u.exp - curTh) / (nextTh - curTh)) * 100);
    profileExpFill.style.width = Math.max(0, pct) + '%';
  }

  // 值分阶段badge（两行：值分等级名 + 距下一级值分）
  const stageNameEl = document.getElementById('zhiFenStageName');
  if (stageNameEl) {
    stageNameEl.textContent = zfLevel.icon + ' ' + zfLevel.name;
  }
  const stageRemainLine = document.getElementById('stageRemainLine');
  if (stageRemainLine) {
    if (zfLevel.next) {
      const remain = Math.max(0, zfLevel.next - u.zhiFen);
      stageRemainLine.innerHTML = '距' + REAL_DATA.zhiFenLevels.find(function(l){ return l.min === zfLevel.next; }).name + '还需 <span id="stageRemainValue">' + remain + '</span> 值分';
    } else {
      stageRemainLine.innerHTML = '已达到最高等级 <span id="stageRemainValue">参天</span>';
    }
  }

  // 值分轨迹：当前分数 + 落点 + 节点解锁 + 已完成高亮线
  const zfLineScoreEl = document.getElementById('zhiFenLineScore');
  const zfLineDot = document.getElementById('zhiFenLineDot');
  const zfDoneLine = document.getElementById('zfTrackDoneLine');
  if (zfLineScoreEl) zfLineScoreEl.textContent = u.zhiFen;

  const axisMin = 30, axisMax = 450;
  const trackStart = 30, trackEnd = 480, trackLen = trackEnd - trackStart;
  const clamped = Math.max(axisMin, Math.min(axisMax, u.zhiFen));
  const pct = (clamped - axisMin) / (axisMax - axisMin);
  const cx = Math.round(trackStart + pct * trackLen);

  if (zfLineDot) zfLineDot.setAttribute('cx', cx);

  // 已完成高亮线：覆盖到当前已解锁的最新节点
  let doneCx = trackStart;
  document.querySelectorAll('.zf-node').forEach(function(node) {
    const min = parseInt(node.getAttribute('data-zf-min'), 10);
    const nodeCx = parseInt(node.getAttribute('data-zf-cx'), 10);
    if (u.zhiFen >= min && nodeCx > doneCx) doneCx = nodeCx;
  });
  if (zfDoneLine) zfDoneLine.setAttribute('d', 'M ' + trackStart + ' 140 L ' + doneCx + ' 140');

  document.querySelectorAll('.zf-node').forEach(function(node) {
    const min = parseInt(node.getAttribute('data-zf-min'), 10);
    if (u.zhiFen >= min) {
      node.classList.add('done');
      node.classList.remove('pending');
    } else {
      node.classList.add('pending');
      node.classList.remove('done');
    }
  });

  // 自动滚动：让当前值分落点位于容器可视区域中央
  const trackWrap = document.getElementById('zhiFenTrackWrap');
  if (trackWrap && u.zhiFen >= 100) {
    // SVG 在容器中以 510px 渲染，cx 是 SVG 内的坐标
    // 容器可视宽度 < 510，需要 scrollLeft 让 cx 对应的屏幕位置居中
    const containerW = trackWrap.clientWidth;
    const svgW = 510;
    // 当前落点在 SVG 中的 x 坐标，按 SVG 渲染比例映射到容器滚动位置
    const scale = Math.min(1, containerW / svgW);  // SVG 被压缩时的比例
    // 容器内的实际渲染：SVG 宽度 = svgW * scale = containerW（如果 scale=1, svgW=720, containerW=720）
    // 落点在容器中的 x 位置 = scale * cx
    // 要让 cx 处居中，scrollLeft = scale * cx - containerW/2
    const dotXInContainer = scale * cx;
    let target = dotXInContainer - containerW / 2;
    const maxScroll = trackWrap.scrollWidth - containerW;
    if (target < 0) target = 0;
    if (target > maxScroll) target = maxScroll;
    trackWrap.scrollTo({ left: target, behavior: 'smooth' });
  } else if (trackWrap) {
    trackWrap.scrollTo({ left: 0, behavior: 'smooth' });
  }

  // 雷达图下方阶段描述
  const radarStageEl = document.getElementById('radarZhiFenStage');
  const radarStreakEl = document.getElementById('radarStreakDays');
  if (radarStageEl) radarStageEl.textContent = zfLevel.name + '阶段';
  if (radarStreakEl) radarStreakEl.textContent = u.streak;

  // 同步签到页面
  syncSigninPage();

  // 首次调用时初始化 PC 端边缘滚动
  initZhiFenTrackEdgeScroll();

  // v18: 同步任务页页头名字+团队
  renderTaskHeaderUser();
  renderProfileMainName();

  // v17: 同步我的栏团队贡献占比（根据所选公司）
  renderProfileTeamCard();

  // v18: 同步我的团队状态卡片
  renderProfileTeamStatus();

  // v17: 同步企业端入口按钮文字
  var _jumpBtn = document.querySelector('.profile-to-admin');
  if (_jumpBtn && REAL_DATA.user && REAL_DATA.user.companyName) {
    _jumpBtn.innerHTML = '<span>🏢 进入' + REAL_DATA.user.companyName + '·企业端管理面板</span><span>→</span>';
  }
}

// ===== 值分轨迹：PC 端鼠标移到最右/最左节点自动向对应方向滚动 =====
function initZhiFenTrackEdgeScroll() {
  if (window.__zfTrackScrollInit) return;
  const wrap = document.getElementById('zhiFenTrackWrap');
  if (!wrap) return;
  window.__zfTrackScrollInit = true;
  let scrollRAF = null;
  let scrollDir = 0;  // -1 左, 0 停止, 1 右

  function tick() {
    if (scrollDir !== 0) {
      wrap.scrollLeft += scrollDir * 6;
      const maxScroll = wrap.scrollWidth - wrap.clientWidth;
      if (wrap.scrollLeft <= 0) wrap.scrollLeft = 0;
      if (wrap.scrollLeft >= maxScroll) wrap.scrollLeft = maxScroll;
    }
    if (scrollDir !== 0) {
      scrollRAF = requestAnimationFrame(tick);
    } else {
      scrollRAF = null;
    }
  }

  wrap.addEventListener('mousemove', function(e) {
    const rect = wrap.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const edgeSize = 60;
    if (x < edgeSize) {
      scrollDir = -1;
      if (!scrollRAF) scrollRAF = requestAnimationFrame(tick);
    } else if (x > rect.width - edgeSize) {
      scrollDir = 1;
      if (!scrollRAF) scrollRAF = requestAnimationFrame(tick);
    } else {
      scrollDir = 0;
    }
  });

  wrap.addEventListener('mouseleave', function() {
    scrollDir = 0;
  });

  // 移动端：touch 事件支持原生横向滑动（浏览器默认行为）
  // 但要阻止垂直滚动误触：用 touchstart 记录初始 x，按水平位移量滚动
  let touchStartX = 0, touchStartScroll = 0, isTouching = false;
  wrap.addEventListener('touchstart', function(e) {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartScroll = wrap.scrollLeft;
    isTouching = true;
  }, { passive: true });

  wrap.addEventListener('touchmove', function(e) {
    if (!isTouching || e.touches.length !== 1) return;
    const dx = touchStartX - e.touches[0].clientX;
    wrap.scrollLeft = touchStartScroll + dx;
  }, { passive: true });

  wrap.addEventListener('touchend', function() {
    isTouching = false;
  }, { passive: true });

  // 鼠标拖拽滚动（PC 端另一种交互）
  let isDragging = false, dragStartX = 0, dragStartScroll = 0;
  wrap.addEventListener('mousedown', function(e) {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartScroll = wrap.scrollLeft;
    wrap.style.cursor = 'grabbing';
  });
  document.addEventListener('mousemove', function(e) {
    if (!isDragging) return;
    const dx = dragStartX - e.clientX;
    wrap.scrollLeft = dragStartScroll + dx;
  });
  document.addEventListener('mouseup', function() {
    if (isDragging) {
      isDragging = false;
      wrap.style.cursor = 'grab';
    }
  });
}

// ===== 签到页面：每日格言、本周签到、月统计、历史记录 =====

// 每日格言库（366天，按天索引轮换）
const DAILY_MOTTOS = [
  { text: '日拱一卒，功不唐捐。', author: '曾国藩' },
  { text: '不积跬步，无以至千里。', author: '荀子' },
  { text: '锲而不舍，金石可镂。', author: '荀子' },
  { text: '千里之行，始于足下。', author: '老子' },
  { text: '业精于勤，荒于嬉。', author: '韩愈' },
  { text: '路漫漫其修远兮，吾将上下而求索。', author: '屈原' },
  { text: '天行健，君子以自强不息。', author: '《周易》' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', author: '《警世贤文》' },
  { text: '合抱之木，生于毫末；九层之台，起于累土。', author: '老子' },
  { text: '骐骥一跃，不能十步；驽马十驾，功在不舍。', author: '荀子' },
  { text: '天下难事，必作于易；天下大事，必作于细。', author: '老子' },
  { text: '流水不腐，户枢不蠹。', author: '《吕氏春秋》' },
  { text: '一寸光阴一寸金，寸金难买寸光阴。', author: '王贞白' },
  { text: '少壮不努力，老大徒伤悲。', author: '《长歌行》' },
  { text: '黑发不知勤学早，白首方悔读书迟。', author: '颜真卿' },
  { text: '纸上得来终觉浅，绝知此事要躬行。', author: '陆游' },
  { text: '读万卷书，行万里路。', author: '刘彝' },
  { text: '三更灯火五更鸡，正是男儿读书时。', author: '颜真卿' },
  { text: '盛年不重来，一日难再晨。', author: '陶渊明' },
  { text: '莫等闲，白了少年头，空悲切。', author: '岳飞' }
];

function getDailyMotto() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now - start;
  const dayOfYear = Math.floor(diff / (1000 * 60 * 60 * 24));
  return DAILY_MOTTOS[dayOfYear % DAILY_MOTTOS.length];
}

// 同步签到页面所有元素
function syncSigninPage() {
  const u = REAL_DATA.user;
  const now = new Date();
  const today = now.toDateString();

  // 1. 签到天数显示
  const countEl = document.getElementById('signinCountDisplay');
  if (countEl) countEl.textContent = u.signinCount;

  // 2. 今日格言
  const motto = getDailyMotto();
  const mottoEl = document.getElementById('mottoText');
  const authorEl = document.getElementById('mottoAuthor');
  if (mottoEl) mottoEl.textContent = '"' + motto.text + '"';
  if (authorEl) authorEl.textContent = '—— ' + motto.author;

  // 3. 签到按钮状态
  const btn = document.getElementById('signinBtn');
  const mainText = document.getElementById('signinMainText');
  const subText = document.getElementById('signinSubText');
  const isSignedToday = (u.lastSigninDate === today);
  if (btn) {
    if (isSignedToday) {
      btn.classList.add('signed');
      if (mainText) mainText.textContent = '已签到';
      if (subText) subText.textContent = '明日再来';
    } else {
      btn.classList.remove('signed');
      if (mainText) mainText.textContent = '签到';
      if (subText) subText.textContent = '点击签到';
    }
  }
  // 同步全局 signedToday 变量
  if (typeof signedToday !== 'undefined') signedToday = isSignedToday;

  // 3.5 顶部栏签到信息
  var topbarEl = document.getElementById('topbarSigninInfo');
  if (topbarEl) {
    topbarEl.textContent = 'Lv.' + u.level + ' · 累计签到 ' + u.signinCount + ' 天';
  }

  // 4. 本周签到高亮
  updateWeekGrid(u.signinDates);

  // 5. 连续签到奖励卡片解锁状态
  updateRewardCards(u.streak);

  // 6. 本月签到统计
  updateMonthlyStats(u.signinDates);

  // 7. 签到历史记录
  updateSigninHistory(u.signinDates);
}

// 更新本周签到网格
function updateWeekGrid(signinDates) {
  const now = new Date();
  const todayDow = now.getDay(); // 0=日, 1=一, ..., 6=六
  // 本周的日期范围（周一为起点）
  const weekStart = new Date(now);
  const diff = (todayDow === 0) ? -6 : (1 - todayDow);
  weekStart.setDate(now.getDate() + diff);

  for (let i = 0; i < 7; i++) {
    const dayEl = document.getElementById('week-day-' + i);
    if (!dayEl) continue;
    // 计算这一天对应的日期
    const checkDate = new Date(weekStart);
    checkDate.setDate(weekStart.getDate() + i);
    const dateStr = checkDate.getFullYear() + '-' +
      String(checkDate.getMonth()+1).padStart(2,'0') + '-' +
      String(checkDate.getDate()).padStart(2,'0');
    // 是否今天
    const isToday = (i === todayDow);
    // 是否已签到
    const isSigned = signinDates.includes(dateStr);

    dayEl.classList.toggle('today', isToday);
    dayEl.classList.toggle('signed', isSigned);

    // 在格子里显示勾或日期
    const dayLabels = ['日','一','二','三','四','五','六'];
    if (isSigned) {
      dayEl.innerHTML = '✓';
      dayEl.title = '周' + dayLabels[i] + ' 已签到';
    } else {
      dayEl.innerHTML = dayLabels[i];
      dayEl.title = '周' + dayLabels[i];
    }
  }
}

// 更新奖励卡片解锁状态
function updateRewardCards(streak) {
  const card7 = document.getElementById('reward-card-7');
  const card30 = document.getElementById('reward-card-30');
  const card100 = document.getElementById('reward-card-100');
  if (card7) card7.classList.toggle('unlocked', streak >= 7);
  if (card30) card30.classList.toggle('unlocked', streak >= 30);
  if (card100) card100.classList.toggle('unlocked', streak >= 100);
}

// 更新本月签到统计
function updateMonthlyStats(signinDates) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayDate = now.getDate();

  // 统计本月签到天数
  const monthPrefix = year + '-' + String(month + 1).padStart(2, '0');
  const monthSigned = signinDates.filter(function(d) { return d.startsWith(monthPrefix); }).length;
  const missed = Math.max(0, todayDate - monthSigned); // 漏签天数（从1号到今天，减去已签到天数）

  // 预计获得成长值（每次签到+5经验≈5成长值，加上连续奖励）
  var expectedGrowth = monthSigned * 5;
  if (monthSigned >= 7) expectedGrowth += 5;
  if (monthSigned >= 14) expectedGrowth += 10;
  if (monthSigned >= 30) expectedGrowth += 20;

  var statsEl = document.getElementById('monthlySigninStats');
  if (statsEl) {
    if (monthSigned === 0) {
      statsEl.innerHTML = '本月已签 0/' + todayDate + ' 天 · 漏签 0 天<br>预计获得 <strong style="color:#ff6b35">0 成长值</strong> · 团队排名第 <strong style="color:#7c3aed">—</strong>';
    } else {
      statsEl.innerHTML = '本月已签 ' + monthSigned + '/' + todayDate + ' 天 · 漏签 ' + missed + ' 天<br>预计获得 <strong style="color:#ff6b35">' + expectedGrowth + ' 成长值</strong> · 团队排名第 <strong style="color:#7c3aed">—</strong>';
    }
  }
}

// 更新签到历史记录
function updateSigninHistory(signinDates) {
  var listEl = document.getElementById('signinHistoryList');
  if (!listEl) return;
  if (!signinDates || signinDates.length === 0) {
    listEl.innerHTML = '<span style="color:var(--text-light);opacity:0.6">暂无签到记录，点击上方按钮开始签到～</span>';
    return;
  }
  // 最近10条，倒序
  var recent = signinDates.slice(-10).reverse();
  var html = '';
  for (var i = 0; i < recent.length; i++) {
    var d = recent[i];
    // 解析日期
    var parts = d.split('-');
    var dateObj = new Date(parseInt(parts[0]), parseInt(parts[1])-1, parseInt(parts[2]));
    var weekDay = ['日','一','二','三','四','五','六'][dateObj.getDay()];
    var isLatest = (i === 0);
    html += '<div style="display:flex;align-items:center;gap:6px;padding:3px 0;' + (isLatest ? '' : 'opacity:0.7') + '">'
      + '<span style="color:#10b981">✓</span>'
      + '<span>' + d + ' 周' + weekDay + '</span>'
      + (isLatest ? '<span style="color:#10b981;font-size:10px">最新</span>' : '')
      + '</div>';
  }
  listEl.innerHTML = html;
}

window.SHARED_DATA = (function(){

  // 华胜科技：王大锤所在公司（含个人端打通）

  const HUASHENG = {

    id: 'c001', name: '华胜科技', isReal: true, tier: '重点', industry: '互联网', industryEmoji: '💻',

    employees: 6, activeEmp: 5, dormantEmp: 1, churnedEmp: 0,

    health: 82, activeRate: 83, monthlyGrowth: 186, daysToRenew: 45,

    manager: '刘总监', lastContact: '昨天', risks: []

  };



  // 11 家其他企业（让开发者端总数据 = 12 家）

  const OTHERS = [

    { id:'c002', name:'鼎峰制造', tier:'核心', industry:'制造业', industryEmoji:'🏭', employees:8, activeEmp:7, dormantEmp:1, churnedEmp:0, health:91, activeRate:88, monthlyGrowth:312, daysToRenew:18, manager:'王经理', lastContact:'3天前', risks:['续约预警'] },

    { id:'c003', name:'蓝海贸易', tier:'核心', industry:'商贸', industryEmoji:'🌊', employees:6, activeEmp:6, dormantEmp:0, churnedEmp:0, health:88, activeRate:100, monthlyGrowth:268, daysToRenew:62, manager:'陈总', lastContact:'今天', risks:[] },

    { id:'c004', name:'启明教育', tier:'核心', industry:'教育', industryEmoji:'📚', employees:5, activeEmp:5, dormantEmp:0, churnedEmp:0, health:95, activeRate:100, monthlyGrowth:425, daysToRenew:120, manager:'李校长', lastContact:'昨天', risks:[] },

    { id:'c005', name:'青云科技', tier:'重点', industry:'互联网', industryEmoji:'☁️', employees:4, activeEmp:3, dormantEmp:1, churnedEmp:0, health:75, activeRate:75, monthlyGrowth:142, daysToRenew:22, manager:'张CTO', lastContact:'5天前', risks:['续约紧急'] },

    { id:'c006', name:'丰源农业', tier:'重点', industry:'农业', industryEmoji:'🌾', employees:3, activeEmp:2, dormantEmp:1, churnedEmp:0, health:68, activeRate:67, monthlyGrowth:85, daysToRenew:30, manager:'赵场长', lastContact:'1周前', risks:['续约预警','活跃率低'] },

    { id:'c007', name:'佳美物流', tier:'重点', industry:'物流', industryEmoji:'🚚', employees:4, activeEmp:4, dormantEmp:0, churnedEmp:0, health:79, activeRate:100, monthlyGrowth:198, daysToRenew:75, manager:'孙经理', lastContact:'今天', risks:[] },

    { id:'c008', name:'瑞丰银行', tier:'普通', industry:'金融', industryEmoji:'🏦', employees:3, activeEmp:2, dormantEmp:1, churnedEmp:0, health:62, activeRate:67, monthlyGrowth:68, daysToRenew:12, manager:'周行长', lastContact:'2周前', risks:['续约紧急'] },

    { id:'c009', name:'华联零售', tier:'普通', industry:'零售', industryEmoji:'🏪', employees:2, activeEmp:2, dormantEmp:0, churnedEmp:0, health:71, activeRate:100, monthlyGrowth:95, daysToRenew:50, manager:'吴店长', lastContact:'3天前', risks:[] },

    { id:'c010', name:'和煦传媒', tier:'普通', industry:'传媒', industryEmoji:'🎬', employees:3, activeEmp:2, dormantEmp:1, churnedEmp:0, health:58, activeRate:67, monthlyGrowth:42, daysToRenew:8, manager:'徐总监', lastContact:'10天前', risks:['续约紧急','活跃率低'] },

    { id:'c011', name:'探路者户外', tier:'试用', industry:'户外', industryEmoji:'🏔️', employees:2, activeEmp:1, dormantEmp:1, churnedEmp:0, health:48, activeRate:50, monthlyGrowth:18, daysToRenew:5, manager:'黄总', lastContact:'2周前', risks:['试用到期','活跃率低'] },

    { id:'c012', name:'北辰医疗', tier:'试用', industry:'医疗', industryEmoji:'⚕️', employees:2, activeEmp:1, dormantEmp:1, churnedEmp:0, health:52, activeRate:50, monthlyGrowth:25, daysToRenew:7, manager:'林主任', lastContact:'1周前', risks:['试用到期'] }

  ];



  const COMPANIES = [HUASHENG, ...OTHERS];



  // 华胜科技员工（含王大锤 - 个人端打通）

  const HUA_SHENG_USERS = [

    { id:'u_h001', name:'王大锤', isReal:true, department:'销售部', role:'高级产品经理', avatar:'🧑‍💼', totalGrowth:3150, activeState:'active', lastActiveDate:'今天', level:'Ap', companyId:'c001', companyName:'华胜科技' },

    { id:'u_h002', name:'李雪', department:'产品部', role:'产品经理', avatar:'👩', totalGrowth:2480, activeState:'active', lastActiveDate:'今天', level:'A', companyId:'c001', companyName:'华胜科技' },

    { id:'u_h003', name:'张工程师', department:'研发部', role:'前端工程师', avatar:'🧑‍💻', totalGrowth:1820, activeState:'active', lastActiveDate:'3天前', level:'B', companyId:'c001', companyName:'华胜科技' },

    { id:'u_h004', name:'赵晨', department:'市场部', role:'市场专员', avatar:'👨', totalGrowth:1250, activeState:'active', lastActiveDate:'昨天', level:'B', companyId:'c001', companyName:'华胜科技' },

    { id:'u_h005', name:'刘芳', department:'财务部', role:'会计', avatar:'👩', totalGrowth:920, activeState:'active', lastActiveDate:'5天前', level:'B', companyId:'c001', companyName:'华胜科技' },

    { id:'u_h006', name:'陈晓', department:'销售部', role:'销售助理', avatar:'👨', totalGrowth:380, activeState:'dormant', lastActiveDate:'40天前', level:'C', companyId:'c001', companyName:'华胜科技' }

  ];



  // 其他企业员工（简化模拟）

  const ALL_OTHER_USERS = [];

  COMPANIES.slice(1).forEach(c => {

    for (let i = 1; i <= c.employees; i++) {

      ALL_OTHER_USERS.push({

        id: c.id + '_u' + i,

        name: c.name + '员工' + i,

        department: i % 3 === 0 ? '研发部' : i % 3 === 1 ? '销售部' : '市场部',

        role: '员工',

        avatar: i % 2 === 0 ? '👨' : '👩',

        totalGrowth: 500 + i * 80,

        activeState: i > c.activeEmp ? 'dormant' : 'active',

        lastActiveDate: i > c.activeEmp ? (30 + i * 5) + '天前' : '今天',

        level: i % 5 === 0 ? 'A' : 'B',

        companyId: c.id,

        companyName: c.name

      });

    }

  });



  const ALL_USERS = [...HUA_SHENG_USERS, ...ALL_OTHER_USERS];



  return { COMPANIES, ALL_USERS, HUASHENG, HUA_SHENG_USERS };

})();



// ============== 端切换逻辑 ==============

window.currentView = 'employee';



window.switchView = function(view) {

  currentView = view;

  // 更新 nav-tab active

  document.querySelectorAll('.nav-tab').forEach(t => {

    t.classList.toggle('active', t.dataset.view === view);

  });

  // 切换视图

  document.querySelectorAll('.view-container').forEach(v => {

    v.classList.toggle('active', v.id === 'view-' + view);

  });

  // 切换时滚动到顶部

  window.scrollTo(0, 0);

  // 渲染对应端的数据

  if (view === 'enterprise') renderEnterprise();

  if (view === 'developer') renderDeveloper();

};



// 给 nav-tab 绑定 click

document.addEventListener('DOMContentLoaded', function() {

  document.querySelectorAll('.nav-tab').forEach(t => {

    t.addEventListener('click', function() {

      switchView(this.dataset.view);

    });

  });

});



// ============== 企业端渲染 ==============

// v17: 根据用户所选公司动态获取企业数据
function getCurrentCompany() {
  var cid = (window.REAL_DATA && REAL_DATA.user && REAL_DATA.user.companyId) ? REAL_DATA.user.companyId : 'c001';
  var found = SHARED_DATA.COMPANIES.find(function(c) { return c.id === cid; });
  return found || SHARED_DATA.HUASHENG;
}
function getCurrentCompanyUsers() {
  var cid = (window.REAL_DATA && REAL_DATA.user && REAL_DATA.user.companyId) ? REAL_DATA.user.companyId : 'c001';
  return SHARED_DATA.ALL_USERS.filter(function(u) { return u.companyId === cid; });
}

function renderEnterprise() {

  const c = getCurrentCompany();

  // 头部

  if(document.getElementById('entHeader')) if(document.getElementById('entHeader')) document.getElementById('entHeader').innerHTML = `

    <div class="eh-left">

      <div class="enterprise-logo">${c.industryEmoji}</div>

      <div>

        <h2 class="enterprise-title">${c.name}</h2>

        <p class="enterprise-sub">${c.industry} · ${c.tier}客户 · 负责人 ${c.manager}</p>

      </div>

    </div>

    <div class="enterprise-stats">

      <div class="enterprise-stat-item"><div class="enterprise-stat-label">健康分</div><div class="enterprise-stat-value">${c.health}</div></div>

      <div class="enterprise-stat-item"><div class="enterprise-stat-label">活跃率</div><div class="enterprise-stat-value">${c.activeRate}%</div></div>

      <div class="enterprise-stat-item"><div class="enterprise-stat-label">月成长</div><div class="enterprise-stat-value">+${c.monthlyGrowth}</div></div>

    </div>

  `;

  // KPI

  if(document.getElementById('entKpi')) if(document.getElementById('entKpi')) document.getElementById('entKpi').innerHTML = `

    <div class="kpi-mini"><div class="kpi-mini-label">👥 总员工</div><div class="kpi-mini-value">${c.employees}</div><div class="kpi-mini-trend">活跃 ${c.activeEmp}</div></div>

    <div class="kpi-mini k-green"><div class="kpi-mini-label">💚 健康分</div><div class="kpi-mini-value">${c.health}<span style="font-size:14px;color:#9ca3af">/100</span></div><div class="kpi-mini-trend">↑ 3 本月</div></div>

    <div class="kpi-mini k-blue"><div class="kpi-mini-label">📋 本月任务</div><div class="kpi-mini-value">28</div><div class="kpi-mini-trend">完成 22</div></div>

    <div class="kpi-mini k-orange"><div class="kpi-mini-label">⚠️ 待跟进</div><div class="kpi-mini-value">${c.dormantEmp}</div><div class="kpi-mini-trend warn">需关注</div></div>

  `;

  switchEntTab('employees');

}



function switchEntTab(tab) {

  document.querySelectorAll('.ent-tab').forEach(t => t.classList.toggle('active', t.dataset.enttab === tab));

  document.querySelectorAll('.ent-tab-content').forEach(c => c.classList.remove('active'));

  const _et = document.getElementById('enttab-' + tab); if (_et) _et.classList.add('active');

  if (tab === 'employees') renderEntEmployees();

  if (tab === 'departments') renderEntDepartments();

  if (tab === 'risks') renderEntRisks();

  if (tab === 'growth') renderEntGrowth();

}



function renderEntEmployees() {

  const users = [...getCurrentCompanyUsers()];

  const _cmp = getCurrentCompany();
  // v7: 真实数据（王大锤）置顶
  users.sort((a, b) => (b.id === 'u_h001' ? 1 : 0) - (a.id === 'u_h001' ? 1 : 0));

  if(document.getElementById('enttab-employees')) document.getElementById('enttab-employees').innerHTML = `

    <div class="real-section-banner">🟢 真实数据：王大锤为当前登录员工，其值分/积分/成长值/任务进度在三端实时同步</div><div class="demo-section-banner">🟡 以下其他员工为演示数据</div>

    <div class="ent-card">

      <h3>👥 ${_cmp.name}·员工列表 (${users.length})</h3>

      <table class="ent-table">

        <thead><tr><th>员工</th><th>部门·岗位</th><th>等级</th><th>值分</th><th>积分</th><th>经验</th><th>成长值</th><th>状态</th><th>最后活跃</th><th>操作</th></tr></thead>

        <tbody>${users.map(u => {

          const stColor = u.activeState === 'active' ? 'low' : 'mid';

          const stText = u.activeState === 'active' ? '活跃' : '休眠';

          const isMe = u.id === 'u_h001';

          const isReal = u.id === 'u_h001';
          return `<tr class="${isReal ? 'real-pinned' : ''}">

            <td><span class="ent-user-avatar">${u.avatar}</span><strong>${u.name}${isMe ? ' <span style="color:#7c3aed;font-size:11px">(我)</span>' : ''}</strong> ${isReal ? '<span class="data-tag data-tag-real"><span class="data-tag-dot real"></span>真实</span>' : '<span class="data-tag data-tag-demo"><span class="data-tag-dot demo"></span>演示</span>'}</td>

            <td>${u.department} · ${u.role}</td>

            <td><span class="level-badge lv-${u.level}">${u.level}</span></td>

            <td><strong style="color:#15803d">${u.id === 'u_h001' ? REAL_DATA.getZhiFen() : '-'}</strong></td>

            <td><strong style="color:#d97706">${u.id === 'u_h001' ? REAL_DATA.getPoints() : u.totalGrowth}</strong></td>
            <td><strong style="color:#7c3aed">${u.id === 'u_h001' ? REAL_DATA.getExp() : '-'}</strong></td>

            <td><strong style="color:#7c3aed">+${u.id === 'u_h001' ? REAL_DATA.getGrowth() : u.totalGrowth}</strong></td>

            <td><span class="risk-tag ${stColor}">● ${stText}</span></td>

            <td>${u.lastActiveDate}</td>

            <td><button class="btn-mini primary" onclick="alert('查看 ${u.name} 详情')">详情</button></td>

          </tr>`;

        }).join('')}</tbody>

      </table>

    </div>

  `;

}



function renderEntDepartments() {

  const users = getCurrentCompanyUsers();

  const byDept = {};

  users.forEach(u => {

    if (!byDept[u.department]) byDept[u.department] = [];

    byDept[u.department].push(u);

  });

  if(document.getElementById('enttab-departments')) document.getElementById('enttab-departments').innerHTML = `

    <div class="data-link-banner">🔗 数据互通：按部门聚合员工成长数据。</div>

    <div class="ent-grid-2">

      ${Object.entries(byDept).map(([dept, list]) => `

        <div class="ent-card">

          <h3>🏢 ${dept} (${list.length}人)</h3>

          ${list.map(u => `

            <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px dashed #f3f4f6">

              <span style="font-size:24px">${u.avatar}</span>

              <div style="flex:1">

                <div style="font-weight:600;font-size:13px">${u.name}</div>

                <div style="font-size:11px;color:#6b7280">${u.role}</div>

              </div>

              <div style="text-align:right">

                <div style="font-weight:700;color:#7c3aed">+${u.totalGrowth}</div>

                <div style="font-size:10px;color:#9ca3af">本月成长</div>

              </div>

            </div>

          `).join('')}

        </div>

      `).join('')}

    </div>

  `;

}



function renderEntRisks() {

  const users = getCurrentCompanyUsers().filter(u => u.activeState !== 'active');

  if(document.getElementById('enttab-risks')) document.getElementById('enttab-risks').innerHTML = users.length === 0 ? `

    <div class="ent-card"><h3>✅ 当前无风险员工</h3><p style="color:#6b7280;font-size:13px">所有员工活跃状态良好。</p></div>

  ` : `

    <div class="data-link-banner">⚠️ 数据互通：风险员工列表来源于个人端活跃度上报。</div>

    ${users.map(u => `

      <div class="dev-followup-card" style="border-left:4px solid #ef4444">

        <div style="font-size:30px">${u.avatar}</div>

        <div class="info">

          <div class="name">${u.name} <span style="color:#6b7280;font-weight:normal;font-size:12px">· ${u.department}</span></div>

          <div class="meta">最后活跃：${u.lastActiveDate} · 等级 ${u.level} · 成长值 ${u.totalGrowth}</div>

        </div>

        <div class="actions">

          <button class="btn-mini primary" onclick="alert('立即跟进 ${u.name}')">📞 跟进</button>

        </div>

      </div>

    `).join('')}

  `;

}



function renderEntGrowth() {

  // 模拟 30 天成长曲线

  const days = Array.from({length: 30}, (_, i) => 100 + Math.round(Math.sin(i / 4) * 30 + i * 1.5));

  const max = Math.max.apply(null, days);

  const min = Math.min.apply(null, days);

  const range = Math.max(1, max - min);

  const w = 800, h = 200, pad = 20;

  const pts = days.map((v, i) => {

    const x = pad + (w - 2 * pad) * i / (days.length - 1);

    const y = h - pad - (h - 2 * pad) * (v - min) / range;

    return [x, y];

  });

  const pathD = 'M ' + pts.map(p => p.join(',')).join(' L ');

  const fillD = pathD + ` L ${pts[pts.length-1][0]},${h-pad} L ${pts[0][0]},${h-pad} Z`;

  const svg = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto">

    <defs><linearGradient id="entGrowthGrad" x1="0" x2="0" y1="0" y2="1">

      <stop offset="0" stop-color="#a855f7" stop-opacity="0.4"/>

      <stop offset="1" stop-color="#a855f7" stop-opacity="0"/>

    </linearGradient></defs>

    <path d="${fillD}" fill="url(#entGrowthGrad)"/>

    <path d="${pathD}" fill="none" stroke="#7c3aed" stroke-width="2"/>

    ${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2" fill="#7c3aed"/>`).join('')}

  </svg>`;

  if(document.getElementById('enttab-growth')) document.getElementById('enttab-growth').innerHTML = `

    <div class="data-link-banner">🔗 数据互通：成长曲线聚合自员工个人端每日上报。</div>

    <div class="ent-card">

      <h3>📈 ${getCurrentCompany().name}·30天公司总成长曲线</h3>

      ${svg}

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:18px">

        <div style="text-align:center"><div style="font-size:11px;color:#6b7280">总成长</div><div style="font-size:22px;font-weight:700;color:#7c3aed">+${days.reduce((a,b)=>a+b,0)}</div></div>

        <div style="text-align:center"><div style="font-size:11px;color:#6b7280">日均</div><div style="font-size:22px;font-weight:700">+${Math.round(days.reduce((a,b)=>a+b,0)/30)}</div></div>

        <div style="text-align:center"><div style="font-size:11px;color:#6b7280">最高</div><div style="font-size:22px;font-weight:700;color:#10b981">+${max}</div></div>

        <div style="text-align:center"><div style="font-size:11px;color:#6b7280">最低</div><div style="font-size:22px;font-weight:700;color:#9ca3af">+${min}</div></div>

      </div>

    </div>

  `;

}



// ============== 开发者端渲染 ==============

function renderDeveloper() {

  switchDevTab('companies');

}



function switchDevTab(tab) {

  document.querySelectorAll('.dev-tab').forEach(t => t.classList.toggle('active', t.dataset.devtab === tab));

  document.querySelectorAll('.dev-tab-content').forEach(c => c.classList.remove('active'));

  document.getElementById('devtab-' + tab).classList.add('active');

  if (tab === 'companies') renderDevCompanies();

  if (tab === 'followup') renderDevFollowup();

  if (tab === 'analytics') renderDevAnalytics();

}



function renderDevCompanies() {

  const COMPANIES = [...SHARED_DATA.COMPANIES];
  // v7: 真实数据（华胜科技）置顶
  COMPANIES.sort((a, b) => (b.id === 'c001' ? 1 : 0) - (a.id === 'c001' ? 1 : 0));

  document.getElementById('devtab-companies').innerHTML = `

    <div class="real-section-banner">🟢 真实数据：华胜科技为当前服务客户，数据三端同步</div><div class="demo-section-banner">🟡 以下其他企业为演示数据</div>

    <div class="dev-company-grid">

      ${COMPANIES.map(c => `

        <div class="dev-company-card tier-${c.tier} ${c.id === 'c001' ? 'is-mine real-pinned' : ''}" onclick="${c.id === 'c001' ? "switchView('enterprise')" : "alert('查看 ' + decodeURIComponent('${encodeURIComponent(c.name)}') + ' 详情')"}">

          <div class="dev-company-head">

            <div class="dev-company-logo">${c.industryEmoji}</div>

            <div style="flex:1">

              <div class="dev-company-name">${c.name}${c.id === 'c001' ? ' <span class="data-tag data-tag-real" style="font-size:9px"><span class="data-tag-dot real"></span>真实数据</span>' : ' <span class="data-tag data-tag-demo" style="font-size:9px"><span class="data-tag-dot demo"></span>演示</span>'}</div>

              <div class="dev-company-meta">${c.industry} · ${c.employees}人</div>

            </div>

            <span class="tier-badge tier-${c.tier}">${c.tier}</span>

          </div>

          <div class="dev-company-stats">

            <div><div class="dev-company-stat-value">${c.health}</div><div class="dev-company-stat-label">健康分</div></div>

            <div><div class="dev-company-stat-value ${c.activeRate < 60 ? 'red' : 'green'}">${c.activeRate}%</div><div class="dev-company-stat-label">活跃率</div></div>

            <div><div class="dev-company-stat-value">+${c.monthlyGrowth}</div><div class="dev-company-stat-label">月成长</div></div>

          </div>

          <div class="dev-company-footer">

            <span class="renew ${c.daysToRenew <= 15 ? 'danger' : c.daysToRenew <= 30 ? 'warn' : ''}">📅 ${c.daysToRenew <= 0 ? '已过期' : c.daysToRenew + '天后续约'}</span>

            <span>👤 ${c.manager}</span>

          </div>

        </div>

      `).join('')}

    </div>

  `;

}



function renderDevFollowup() {

  // 跨企业跟进（取自休眠员工）

  const risks = SHARED_DATA.ALL_USERS.filter(u => u.activeState === 'dormant').slice(0, 15);

  document.getElementById('devtab-followup').innerHTML = `

    <div class="data-link-banner">🔗 数据互通：待跟进员工来源于各企业活跃度上报，含华胜科技·陈晓。</div>

    <div class="ent-card">

      <h3>📞 待跟进员工（按休眠时长排序） · ${risks.length} 人</h3>

      ${risks.map(u => `

        <div class="dev-followup-card">

          <div style="font-size:30px">${u.avatar}</div>

          <div class="info">

            <div class="name">${u.name} <span class="level-badge lv-${u.level}">${u.level}</span> <span style="color:#6b7280;font-weight:normal;font-size:12px">· ${u.companyName}</span></div>

            <div class="meta">${u.department} · 休眠 · 最后活跃：${u.lastActiveDate}</div>

          </div>

          <div class="actions">

            <button class="btn-mini primary" onclick="alert('电话联系 ${u.name}')">📞</button>

            <button class="btn-mini" onclick="alert('微信联系 ${u.name}')">💬</button>

          </div>

        </div>

      `).join('')}

    </div>

  `;

}



function renderDevAnalytics() {

  const data = [

    { name:'📋 任务市场', value:320 },

    { name:'📊 成长中心', value:178 },

    { name:'✅ 签到', value:142 },

    { name:'🏆 成就', value:71 },

    { name:'👤 我的', value:95 },

    { name:'📤 发布任务', value:28 },

    { name:'🔗 分享', value:18 }

  ];

  const max = Math.max.apply(null, data.map(d => d.value));

  document.getElementById('devtab-analytics').innerHTML = `

    <div class="data-link-banner">🔗 数据互通：板块访问数据聚合自 12 家企业共 44 名员工个人端。</div>

    <div class="ent-card">

      <h3>📊 7 大板块日均访问量（最近 7 天）</h3>

      <div class="mini-bar-chart">

        ${data.map(d => `

          <div class="mini-bar-item">

            <div class="mini-bar" style="height:${d.value/max*160}px">

              <div class="mini-bar-val">${d.value}</div>

            </div>

            <div class="mini-bar-lbl">${d.name}</div>

          </div>

        `).join('')}

      </div>

    </div>

    <div class="ent-grid-2">

      <div class="ent-card">

        <h3>🔻 新用户留存漏斗</h3>

        ${[

          { l:'打开 App', w:100, n:'50人' },

          { l:'浏览首页', w:92, n:'46人' },

          { l:'进入任务', w:76, n:'38人' },

          { l:'查看详情', w:56, n:'28人' },

          { l:'认领任务', w:36, n:'18人' },

          { l:'7日回访', w:18, n:'9人' }

        ].map(f => `

          <div style="display:flex;align-items:center;gap:10px;padding:5px 0">

            <div style="width:80px;font-size:12px">${f.l}</div>

            <div style="flex:1;height:24px;background:linear-gradient(90deg,#a855f7,#c084fc);border-radius:4px;width:${f.w}%;min-width:50px;display:flex;align-items:center;padding:0 8px;color:white;font-size:11px;font-weight:600">${f.w}%</div>

            <div style="font-size:12px;color:#6b7280">${f.n}</div>

          </div>

        `).join('')}

      </div>

      <div class="ent-card">

        <h3>📊 12 家企业行业分布</h3>

        ${[

          { l:'互联网', v:3, c:'#7c3aed' },

          { l:'制造业', v:2, c:'#3b82f6' },

          { l:'商贸', v:1, c:'#10b981' },

          { l:'教育', v:1, c:'#f59e0b' },

          { l:'金融', v:1, c:'#ef4444' },

          { l:'医疗', v:1, c:'#06b6d4' },

          { l:'其他', v:3, c:'#6b7280' }

        ].map(it => `

          <div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px dashed #f3f4f6">

            <div style="width:14px;height:14px;border-radius:3px;background:${it.c}"></div>

            <div style="flex:1;font-size:13px">${it.l}</div>

            <div style="font-weight:700;color:#1f2937">${it.v} 家</div>

          </div>

        `).join('')}

      </div>

    </div>

  `;

}



// ============== 个人端 → 企业端跳转按钮（注入到 profile 区） ==============

function injectProfileJumpBtn() {

  // 等 DOM 就绪后注入

  setTimeout(function() {

    const profile = document.getElementById('tab-profile');

    if (!profile) return;

    // 找到最后一个有内容的子节点，把跳转按钮追加到末尾

    const btn = document.createElement('div');

    btn.className = 'profile-to-admin';

    var _cmpName = (window.REAL_DATA && REAL_DATA.user && REAL_DATA.user.companyName) ? REAL_DATA.user.companyName : '企业';

    btn.innerHTML = '<span>🏢 进入' + _cmpName + '·企业端管理面板</span><span>→</span>';

    btn.onclick = function() { switchView('enterprise'); };

    // 找到 profile-quick-grid 后插入（在它后面）

    const quickGrid = profile.querySelector('.profile-quick-grid');

    if (quickGrid && quickGrid.parentNode) {

      quickGrid.parentNode.insertBefore(btn, quickGrid.nextSibling);

    } else {

      profile.appendChild(btn);

    }

  }, 100);

}



// 页面加载后挂载跳转按钮

if (document.readyState === 'loading') {

  document.addEventListener('DOMContentLoaded', injectProfileJumpBtn);

} else {

  injectProfileJumpBtn();

}



console.log('[V29] 三端融合 JS 已加载');





/* ============================================================
 * v4.0 计分体系引擎 — 核心模块
 * 积分 = 星级 × 评分 × 10 × 类型系数 × 难度修正
 * 成长值 = 星级 × 2（固定）
 * 10阶100级成长体系 · 赛季制 · 8道防通胀闸门
 * ============================================================ */

// v4.0 配置表
var SCORING_V4 = {
  // 类型系数
  typeCoefficients: {
    'daily': 0.8,   'basic': 1.0,  'flash': 1.1,  'sale': 1.3,
    'project': 1.2, 'learn': 1.0,  'biz': 1.2,    'role': 1.5
  },
  // 难度修正
  difficultyModifiers: { 1: 0.9, 2: 1.0, 3: 1.1 },
  // 每日上限
  dailyCapGZ: 30, dailyCapPT: 500,
  // 每周上限
  weeklyCapGZ: 150, weeklyCapPT: 2500,
  // 每月上限
  monthlyCapGZ: 500, monthlyCapPT: 8000,
  // 徽章双产出 (成长值, 积分)
  badgeValues: {
    bronze:   { gz: 3,  pt: 10  },
    silver:   { gz: 8,  pt: 30  },
    gold:     { gz: 15, pt: 80  },
    platinum: { gz: 30, pt: 150 },
    diamond:  { gz: 60, pt: 300 }
  },
  // 证书成长值产出
  certificateValues: {
    participate: 5,  pass: 10, certified: 25, excellent: 60, legendary: 150
  },
  // 连续激励
  streakBonuses: { 7: 5, 14: 10, 30: 20, 100: 50 },
  // 10阶成长体系
  levels: [
    { tier: 1,  name: '萌芽',  range: 'Lv.1-10',   minGZ: 0,     color: '#a16207' },
    { tier: 2,  name: '新绿',  range: 'Lv.11-20',  minGZ: 100,   color: '#22c55e' },
    { tier: 3,  name: '成长',  range: 'Lv.21-30',  minGZ: 300,   color: '#15803d' },
    { tier: 4,  name: '繁茂',  range: 'Lv.31-40',  minGZ: 600,   color: '#3b82f6' },
    { tier: 5,  name: '绽放',  range: 'Lv.41-50',  minGZ: 1000,  color: '#1d4ed8' },
    { tier: 6,  name: '辉煌',  range: 'Lv.51-60',  minGZ: 1800,  color: '#f59e0b' },
    { tier: 7,  name: '璀璨',  range: 'Lv.61-70',  minGZ: 3000,  color: '#f97316' },
    { tier: 8,  name: '卓越',  range: 'Lv.71-80',  minGZ: 5000,  color: '#7c3aed' },
    { tier: 9,  name: '传奇',  range: 'Lv.81-90',  minGZ: 8000,  color: '#6d28d9' },
    { tier: 10, name: '不朽',  range: 'Lv.91-100', minGZ: 12000, color: '#f0abfc' }
  ],
  // 赛季配置
  season: {
    current: '2026-Q3', duration: 90, convertRate: 0.10,
    startDate: '2026-07-01', endDate: '2026-09-30'
  }
};

// v4.0: 根据成长值获取等级信息
function getLevelInfo(gz) {
  var level = SCORING_V4.levels[0];
  var levelNum = 1;
  for (var i = 0; i < SCORING_V4.levels.length; i++) {
    if (gz >= SCORING_V4.levels[i].minGZ) {
      level = SCORING_V4.levels[i];
      levelNum = i + 1;
    }
  }
  // 计算具体等级 (每阶10级)
  var nextTier = SCORING_V4.levels[levelNum] || SCORING_V4.levels[9];
  var tierProgress = (gz - level.minGZ) / (nextTier.minGZ - level.minGZ);
  var exactLevel = Math.min(100, level.tier * 10 - 10 + Math.floor(tierProgress * 10) + 1);
  var nextGZ = nextTier.minGZ;
  var remainGZ = Math.max(0, nextGZ - gz);
  return {
    tier: level.tier, name: level.name, color: level.color,
    level: exactLevel, nextGZ: nextGZ, remainGZ: remainGZ,
    range: level.range, progress: Math.min(1, tierProgress)
  };
}

// v4.0: 计算任务积分
function calcTaskPT(stars, rating, typeCoef, diffMod) {
  return Math.round(stars * rating * 10 * typeCoef * diffMod);
}

// v4.0: 计算任务成长值
function calcTaskGZ(stars) {
  return stars * 2;
}

// v4.0: 检查每日上限
function checkDailyCap(currentGZ, currentPT, addGZ, addPT) {
  var gzOK = (currentGZ + addGZ) <= SCORING_V4.dailyCapGZ;
  var ptOK = (currentPT + addPT) <= SCORING_V4.dailyCapPT;
  return {
    canAddGZ: gzOK, canAddPT: ptOK,
    maxGZ: SCORING_V4.dailyCapGZ - currentGZ,
    maxPT: SCORING_V4.dailyCapPT - currentPT
  };
}

// v4.0: 获取连续激励
function getStreakBonus(streakDays) {
  var bonus = 0;
  var milestones = [100, 30, 14, 7];
  var values = [50, 20, 10, 5];
  for (var i = 0; i < milestones.length; i++) {
    if (streakDays >= milestones[i] && streakDays % milestones[i] === 0) {
      bonus = values[i];
      break;
    }
  }
  return bonus;
}

// v4.0: 赛季结算
function seasonSettle(remainingPT) {
  var convertedGZ = Math.round(remainingPT * SCORING_V4.season.convertRate);
  return {
    remainingPT: remainingPT,
    convertedGZ: convertedGZ,
    clearedPT: remainingPT - convertedGZ,
    newSeason: '2026-Q4'
  };
}

// v9: 打开积分兑换商店（含防通胀信息）
function openPTStore() {
  const u = REAL_DATA.user;
  const zfLevel = REAL_DATA.getZhiFenLevel();
  alert(
    '🏪 积分兑换商店 (v2.0)\n\n' +
    '🟢 真实数据\n' +
    '积分余额: ' + u.points.toLocaleString() + ' / ' + u.pointsCap.toLocaleString() + '\n' +
    '企业: ' + u.companyName + ' (企业锁定)\n' +
    '值分等级: ' + zfLevel.icon + zfLevel.name + ' (积分×' + REAL_DATA.getZhiFenBonus() + ')\n\n' +
    '━━ 商品品类 ━━\n\n' +
    '🎁 虚拟商品 (50-500 积分)\n' +
    '  · 头像框、称号卡、徽章背景\n' +
    '  · 动态特效、主页皮肤\n\n' +
    '☕ 实物商品 (500-3000 积分)\n' +
    '  · 品牌周边(杯子/T恤/笔记本)\n' +
    '  · 数码配件、图书券\n\n' +
    '⚡ 特权商品 (2000-8000 积分)\n' +
    '  · 导师1对1咨询(30min)\n' +
    '  · 高级课程免费券\n' +
    '  · 行业大会门票\n\n' +
    '❤️ 公益商品 (50-1000 积分)\n' +
    '  · 乡村教育捐赠(100PT=10元)\n' +
    '  · 环保植树(200PT=1棵)\n' +
    '  · 流浪动物救助(50PT)\n\n' +
    '\n💡 防通胀机制：\n' +
    '  · 余额上限 ' + u.pointsCap + '，超限新积分折半\n' +
    '  · 180天未使用积分季度过期30%\n' +
    '  · 积分企业锁定，不可跨企业使用\n' +
    '  · 同类商品30天限兑1次'
  );
}

// v9: 显示三体系详情
function showLevelDetail() {
  const u = REAL_DATA.user;
  const zfLevel = REAL_DATA.getZhiFenLevel();
  const treeSkin = REAL_DATA.getTreeSkin(u.level);
  const perks = REAL_DATA.getUnlockedPerks(u.level);
  const nextExp = REAL_DATA.getLevelThreshold(u.level + 1);
  const remainExp = Math.max(0, nextExp - u.exp);

  var msg = '📊 三体系详情 (v2.0)\n\n';
  msg += '━━ 🌳 等级经验 ━━\n';
  msg += '等级: Lv.' + u.level + ' ' + treeSkin.icon + treeSkin.name + '\n';
  msg += '经验: ' + u.exp.toLocaleString() + ' / ' + nextExp.toLocaleString() + '\n';
  msg += '距Lv.' + (u.level + 1) + ': 还需 ' + remainExp.toLocaleString() + ' 经验\n';
  msg += '成就树皮肤: ' + treeSkin.icon + ' ' + treeSkin.name + '\n\n';

  msg += '━━ 🎯 值分 ━━\n';
  msg += '值分: ' + u.zhiFen + ' (' + zfLevel.icon + zfLevel.name + ')\n';
  msg += 'LDM难度系数: ' + zfLevel.ldm + '\n';
  msg += '+1门槛: 综合≥' + Math.round(50 * zfLevel.ldm) + '\n';
  msg += '+2门槛: 综合≥' + Math.round(80 * zfLevel.ldm) + '\n';
  msg += '五维: 打卡' + u.radar.checkin.grade + ' 持续' + u.radar.continuity.grade + ' 任务' + u.radar.taskComplete.grade + ' 分享' + u.radar.share.grade + ' 挑战' + u.radar.challenge.grade + '\n\n';

  msg += '━━ 💰 积分 ━━\n';
  msg += '余额: ' + u.points.toLocaleString() + ' / ' + u.pointsCap.toLocaleString() + '\n';
  msg += '防通胀: 180天未用季度过期30%\n';
  msg += '企业: ' + u.companyName + ' (企业锁定)\n\n';

  msg += '━━ 🏆 已解锁权益 ━━\n';
  if (perks.length === 0) {
    msg += '(暂无，Lv.3解锁首个权益)\n';
  } else {
    perks.forEach(function(p) {
      msg += 'Lv.' + p.lv + ' ' + p.name + ' [' + p.type + ']\n';
    });
  }

  msg += '\n━━ 成就树皮肤阶段 ━━\n';
  msg += 'Lv.1-4 种子 → Lv.5-9 幼苗 → Lv.10-14 小树\n';
  msg += 'Lv.15-19 青树 → Lv.20-29 繁花 → Lv.30-39 金叶\n';
  msg += 'Lv.40-49 星辉 → Lv.50+ 万象\n\n';
  msg += '连续签到: ' + u.streak + '天 · 完成任务: ' + u.tasksCompleted + '个';

  alert(msg);
}

// v9: 初始化 — 同步三体系真实数据
document.addEventListener('DOMContentLoaded', function() {
  // 更新成长值显示
  var gzEls = document.querySelectorAll('[data-gz-display]');
  gzEls.forEach(function(el) {
    el.textContent = publishState.userGZ.toLocaleString();
  });
  // 更新PT显示
  var ptEls = document.querySelectorAll('[data-pt-display]');
  ptEls.forEach(function(el) {
    el.textContent = publishState.userPT.toLocaleString();
  });
  // 同步v9三体系数据
  setTimeout(function() {
    if (typeof syncRealDataToUI === 'function') {
      syncRealDataToUI();
    }
  }, 100);
});

