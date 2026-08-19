(function() {
  'use strict';

  // ========== 状态机 ==========
  var OnboardingState = {
    KEYS: {
      L1_DONE: 'wzy_l1_done',
      L2_DONE: 'wzy_l2_done',
      L3_DONE: 'wzy_l3_done',
      L4_DONE: 'wzy_l4_done',
      ALL_DONE: 'wzy_onboarding_all_done'
    },

    init: function() {
      return {
        isNewUser: !localStorage.getItem(this.KEYS.ALL_DONE)
      };
    },

    markAllDone: function() {
      Object.values(this.KEYS).forEach(function(k) {
        localStorage.setItem(k, '1');
      });
    },

    resetAll: function() {
      Object.values(this.KEYS).forEach(function(k) {
        localStorage.removeItem(k);
      });
    }
  };

  // ========== 屏幕管理 ==========
  var onboardingScreen = 0; // Patch 34: 0=L4(恭喜页), 1=L1, 2=L2-1, 3=L2-2, 4=L2-3
  var L4_WELCOME_ID = 'ob-screen-l4-welcome';
  var L1_ID = 'ob-screen-l1';
  var ID_FLOW_IDS = ['ob-screen-id-choice', 'ob-screen-id-form', 'ob-screen-id-search', 'ob-screen-id-preview', 'ob-screen-id-done'];
  // 价值引导页 L2 (3 张) - 在 S1 之前展示
  var L2_IDS = ['ob-screen-l2-1', 'ob-screen-l2-2', 'ob-screen-l2-3'];
  // 全部流程: L1 -> L2-1 -> L2-2 -> L2-3 -> S1 -> S2 -> S3 -> S4(管理者) -> S5 -> L4
  var L4_IDS = ['ob-screen-l4-welcome'];

  function showObScreen(id) {
    document.querySelectorAll('.ob-screen').forEach(function(s) {
      s.classList.remove('active');
    });
    var el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  // Patch 34: 流程反转 — L4（恭喜页）作为入口，L1/L2 作为后续引导
  function showModal() {
    var modal = document.getElementById('onboardingModal');
    if (!modal) return;
    modal.classList.add('active');
    modal.style.display = 'flex';
    // Patch v3017: 删除 L4 入口页（重复了），直接显示 L1
    onboardingScreen = 1;
    showObScreen(L1_ID);
  }

  // Patch v3016: L4 入口页 → 点击 "开始我的旅程" 进入 L1
  window.startOnboardingJourney = function() {
    // 进入 L1
    onboardingScreen = 1;
    showObScreen(L1_ID);
  };

  function hideModal() {
    var modal = document.getElementById('onboardingModal');
    if (!modal) return;
    modal.classList.remove('active');
    setTimeout(function() {
      modal.style.display = 'none';
    }, 300);
  }

  // 重看引导：从功能区点击 “重看引导” 按钮调用
  window.replayOnboarding = function() {
    console.log('[Onboarding] 手动重看引导');
    // 重置 localStorage 以便所有屏都重新走一遍
    OnboardingState.resetAll();
    // 关闭 L3 spotlight（如果开着）
    closeL3Spotlight();
    // Patch v3017: 从 L1 开始（删除 L4 入口页）
    var modal2 = document.getElementById('onboardingModal');
    if (modal2) {
      modal2.classList.add('active');
      modal2.style.display = 'flex';
    }
    onboardingScreen = 1;
    showObScreen(L1_ID);
  };

  // ========== L1 / L2 导航 ==========
  // Patch 34: 流程反转后索引含义: 0=L4, 1=L1, 2=L2-1, 3=L2-2, 4=L2-3
  window.onboardingNext = function() {
    if (onboardingScreen === 1) {
      // L1 -> L2-1 (价值引导第一张)
      onboardingScreen = 2;
      showObScreen(L2_IDS[0]);
    } else if (onboardingScreen >= 2 && onboardingScreen <= 3) {
      // L2-1 -> L2-2 -> L2-3 (screen 2,3 -> 3,4)
      onboardingScreen++;
      showObScreen(L2_IDS[onboardingScreen - 2]);
    } else if (onboardingScreen === 4) {
      // L2-3 -> S1 (选择身份) screen 4 -> 6
      onboardingScreen = 6;
      showObScreen(ID_FLOW_IDS[0]);
    } else if (onboardingScreen >= 6 && onboardingScreen <= 12) {
      // S1-S5 流程（员工跳过 S4 证件上传）
      // v18: 流程为 S1->S2->S3->S3.5团队选择->S4证件->S4.5时间->S5审核
      var isMember = ID_STATE.role === 'member';
      var isManager = ID_STATE.role === 'manager';
      if (onboardingScreen === 9 && isMember) {
        // 员工路径跳过 S4（证件上传），从 S3.5 直接跳到 S4.5
        onboardingScreen = 11;
      } else {
        onboardingScreen++;
      }
      if (onboardingScreen <= 12) {
        showObScreen(ID_FLOW_IDS[onboardingScreen - 6]);
        // 初始化当前屏
        if (onboardingScreen === 7) initS2();
        if (onboardingScreen === 8) initS3();
        if (onboardingScreen === 9) initS35();
        if (onboardingScreen === 11) initS45();
        if (onboardingScreen === 12) {
          // 进入 S5，开始自动进度
          startS5AutoProgress();
        }
      } else {
        // S5 完成 -> 进入 L4 勋章 Modal
        localStorage.setItem(OnboardingState.KEYS.L1_DONE, '1');
        localStorage.setItem(OnboardingState.KEYS.L2_DONE, '1');
        startL4Ritual();
      }
    }
  };

  // Patch 34: 流程反转后的 prev — L4(0) 不可后退
  window.onboardingPrev = function() {
    if (onboardingScreen === 2) {
      // L2-1 -> L1
      onboardingScreen = 1;
      showObScreen(L1_ID);
    } else if (onboardingScreen >= 3 && onboardingScreen <= 4) {
      // L2-2 -> L2-1, L2-3 -> L2-2 (screen 3,4 -> 2,3)
      onboardingScreen--;
      showObScreen(L2_IDS[onboardingScreen - 2]);
    } else if (onboardingScreen === 6) {
      // S1 -> L2-3 (后退到价值引导最后一屏)
      onboardingScreen = 4;
      showObScreen(L2_IDS[2]);
      return;
    } else if (onboardingScreen >= 6 && onboardingScreen <= 12) {
      // S1-S5 范围内后退
      var isMember = ID_STATE.role === 'member';
      onboardingScreen--;
      // 员工路径跳过 S4 时，从 S4.5 回退应跳到 S3.5
      if (onboardingScreen === 10 && isMember) {
        onboardingScreen = 9;
      }
      // 从 S5 回退到 S4.5，从 S4.5 回退到 S4（manager）或 S3.5（member）已在上面处理
      showObScreen(ID_FLOW_IDS[onboardingScreen - 6]);
    }
    // L4 不可后退
  };

  window.onboardingSkipAll = function() {
    OnboardingState.markAllDone();
    hideModal();
    closeL3Spotlight();
    console.log('[Onboarding] 跳过全部引导');
  };

  window.onboardingComplete = function() {
    OnboardingState.markAllDone();
    // v17: 完成引导时再次持久化所选公司，确保前后端一致
    if (ID_STATE.company) saveUserCompanyToStorage(ID_STATE.company);
    // v18: 完成引导时持久化团队/部门及时间信息
    if (ID_STATE.department) {
      if (window.REAL_DATA && REAL_DATA.user) {
        REAL_DATA.user.departmentId = ID_STATE.department.id;
        REAL_DATA.user.departmentName = ID_STATE.department.name;
        REAL_DATA.user.joinCompanyDate = ID_STATE.joinCompanyDate || REAL_DATA.user.joinCompanyDate || '';
        REAL_DATA.user.joinTeamDate = ID_STATE.joinTeamDate || REAL_DATA.user.joinTeamDate || '';
        REAL_DATA.user.teamAuditStatus = 'approved';
      }
      saveUserTeamToStorage({
        departmentId: ID_STATE.department.id,
        departmentName: ID_STATE.department.name,
        joinCompanyDate: ID_STATE.joinCompanyDate || '',
        joinTeamDate: ID_STATE.joinTeamDate || '',
        teamAuditStatus: 'approved'
      });
    }
    hideModal();
    closeL3Spotlight();
    console.log('[Onboarding] 完成全部引导');
  };

  // ========== L4 每日仪式 ==========
  // Patch 08: L4 简化为单屏"新用户欢迎页"（删除原 greet→checkin→celebrate 三屏）
  function startL4Ritual() {
    onboardingScreen = 5;
    showObScreen('ob-screen-l4-welcome');
    createConfetti();
  }

  function createConfetti() {
    var bg = document.getElementById('l4ConfettiBg');
    if (!bg) return;
    bg.innerHTML = '';
    // Patch 09: 更密集 + 更多颜色 + 多种大小
    var colors = ['#fbbf24', '#f97316', '#34d399', '#f472b6', '#60a5fa', '#a78bfa', '#fbbf24', '#22d3ee', '#fb7185', '#84cc16'];
    // 上半部分静态撒花（参考图 1 顶部散布效果）
    for (var i = 0; i < 40; i++) {
      var c = document.createElement('div');
      c.className = 'l4-confetti-static';
      c.style.left = Math.random() * 100 + '%';
      c.style.top = (Math.random() * 70) + '%'; // 只在上 70% 区域
      var size = 4 + Math.random() * 6;
      c.style.width = size + 'px';
      c.style.height = size + 'px';
      c.style.background = colors[Math.floor(Math.random() * colors.length)];
      c.style.animationDelay = (Math.random() * 3) + 's';
      bg.appendChild(c);
    }
    // 下落动画撒花（参考图 1 下落彩点）
    for (var j = 0; j < 50; j++) {
      var c2 = document.createElement('div');
      c2.className = 'l4-confetti';
      c2.style.left = Math.random() * 100 + '%';
      c2.style.top = '-10px';
      var size2 = 4 + Math.random() * 5;
      c2.style.width = size2 + 'px';
      c2.style.height = size2 + 'px';
      c2.style.background = colors[Math.floor(Math.random() * colors.length)];
      c2.style.animationDelay = (Math.random() * 4) + 's';
      c2.style.animationDuration = (3 + Math.random() * 2) + 's';
      bg.appendChild(c2);
    }
  }

  // ========== L3 首次任务引导（简化版：点击屏幕即推进） ==========
  var L3Steps = [
    {
      text: '这里是任务中心，所有要做的事都归我管',
      title: '任务中心',
      rect: { x: 0, y: 664, w: 95, h: 64 }
    },
    {
      text: '挑一个任务，点击领取，开始你的第一份努力',
      title: '领取任务',
      rect: { x: 0, y: 448, w: 375, h: 90 }
    },
    {
      text: '太棒了！你解锁了第一枚勋章「初心启程」',
      title: '勋章解锁',
      rect: { x: 0, y: 0, w: 0, h: 0 }
    }
  ];

  var l3CurrentStep = 0;

  // Patch 18: 定位 l3-spotlight + 4 块 mask 精确覆盖 phone-frame
  // 不管视口大小（PC 1280 / 移动 375），都能正确对齐
  window.positionL3OverPhoneFrame = function() {
    var phoneFrame = document.querySelector('.phone-frame');
    if (!phoneFrame) return null;
    var pr = phoneFrame.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;

    var sp = document.getElementById('l3Spotlight');
    if (sp) {
      sp.style.left = pr.left + 'px';
      sp.style.top = pr.top + 'px';
      sp.style.width = pr.width + 'px';
      sp.style.height = pr.height + 'px';
    }

    var masks = {
      top: document.querySelector('.l3-mask-top'),
      bottom: document.querySelector('.l3-mask-bottom'),
      left: document.querySelector('.l3-mask-left'),
      right: document.querySelector('.l3-mask-right')
    };
    if (masks.top) {
      masks.top.style.left = '0';
      masks.top.style.top = '0';
      masks.top.style.width = vw + 'px';
      masks.top.style.height = pr.top + 'px';
    }
    if (masks.bottom) {
      masks.bottom.style.left = '0';
      masks.bottom.style.top = pr.bottom + 'px';
      masks.bottom.style.width = vw + 'px';
      masks.bottom.style.height = Math.max(0, vh - pr.bottom) + 'px';
    }
    if (masks.left) {
      masks.left.style.left = '0';
      masks.left.style.top = pr.top + 'px';
      masks.left.style.width = pr.left + 'px';
      masks.left.style.height = pr.height + 'px';
    }
    if (masks.right) {
      masks.right.style.left = pr.right + 'px';
      masks.right.style.top = pr.top + 'px';
      masks.right.style.width = Math.max(0, vw - pr.right) + 'px';
      masks.right.style.height = pr.height + 'px';
    }

    return pr;
  };

  function startL3Spotlight() {
    // 保留 modal 在最外层，关闭内层屏幕让 L3 透出
    var modal = document.getElementById('onboardingModal');
    if (modal) {
      modal.classList.add('active');
      modal.style.display = 'flex';
      // 半透背景：让真实 V29 任务 Tab 透出
      modal.style.background = 'transparent';
    }
    // 隐藏所有内屏
    document.querySelectorAll('.ob-screen').forEach(function(s) {
      s.classList.remove('active');
    });
    // 打开 L3 spotlight
    var spotlight = document.getElementById('l3Spotlight');
    if (spotlight) {
      spotlight.classList.add('active');
      spotlight.style.display = 'block';
      spotlight.onclick = function(e) {
        // Patch 28: 点击 hole 内部不推进（用户在操作目标），其他位置都推进
        if (e.target.closest && e.target.closest('#l3Hole')) return;
        advanceL3();
      };
    }
    // Patch 18: 立即定位 spotlight 到 phone-frame 位置
    if (window.positionL3OverPhoneFrame) window.positionL3OverPhoneFrame();
    // Patch 18: 视口 resize 时重新定位
    if (!window._l3ResizeBound) {
      window.addEventListener('resize', window.positionL3OverPhoneFrame);
      window._l3ResizeBound = true;
    }
    // 关键：切到 V29 真实任务 Tab（Patch 13：修复 click 冒泡触发 advanceL3）
    // 保存 phoneFrame.onclick 以便 closeL3Spotlight 恢复
    var phoneFrameForL3 = document.querySelector('.phone-frame');
    if (phoneFrameForL3) {
      window._l3PhoneFrameClickBackup = phoneFrameForL3.onclick;
      phoneFrameForL3.onclick = null;  // 临时屏蔽，避免 click 冒泡触发 advanceL3
    }
    setTimeout(function() {
      try {
        var taskTab = document.querySelector('.tab-item[data-tab="task"]');
        if (taskTab) {
          // 用 dispatchEvent 不冒泡，避免触发 phoneFrame.onclick
          var ev = new MouseEvent('click', { bubbles: false, cancelable: true });
          taskTab.dispatchEvent(ev);
          // 同时设置 active class（以防 V29 tab 切换不依赖 click）
          document.querySelectorAll('.tab-item').forEach(function(t) { t.classList.remove('active'); });
          taskTab.classList.add('active');
          document.querySelectorAll('.tab-content').forEach(function(c) { c.classList.remove('active'); });
          var taskContent = document.getElementById('tab-task');
          if (taskContent) taskContent.classList.add('active');
        }
      } catch(e) { console.warn('switchTab failed:', e); }
    }, 50);
    l3CurrentStep = 0;
    renderL3Step();
  }

  function closeL3Spotlight() {
    var spotlight = document.getElementById('l3Spotlight');
    if (spotlight) {
      spotlight.classList.remove('active');
      spotlight.style.display = 'none';
    }
    // 恢复 modal 背景
    var modal = document.getElementById('onboardingModal');
    if (modal) modal.style.background = '';
    // Patch 14：恢复 phoneFrame.onclick
    var phoneFrameForL3 = document.querySelector('.phone-frame');
    if (phoneFrameForL3 && window._l3PhoneFrameClickBackup !== undefined) {
      phoneFrameForL3.onclick = window._l3PhoneFrameClickBackup;
      window._l3PhoneFrameClickBackup = undefined;
    }
  }

  function renderL3Step() {
    var step = L3Steps[l3CurrentStep];

    var phoneFrame = document.querySelector('.phone-frame');
    var phoneRect = phoneFrame ? phoneFrame.getBoundingClientRect() : { left: 100, top: 50, width: 375, height: 812 };

    var hole = document.getElementById('l3Hole');
    var tooltip = document.getElementById('l3Tooltip');
    var stepLabel = document.getElementById('l3StepLabel');
    var stepText = document.getElementById('l3StepText');
    var stepBar = document.getElementById('l3StepBar');

    if (!hole || !tooltip || !stepLabel || !stepText || !stepBar) return;

    // 高亮位置：V29 真实任务 Tab 元素坐标（CSS pixel，相对于 viewport）
    // 视口 375x812，phone-frame 在 (20, 153, 335, 747)
    // hole 用 absolute 定位，需要减去 onboardingModal 的偏移
    var modal = document.getElementById('onboardingModal');
    var modalRect = modal ? modal.getBoundingClientRect() : { left: 0, top: 0 };
    var padding = 4;

    // Patch 18: rects 用 phone-frame 内部 375x812 坐标系，渲染时按 phoneRect 缩放换算
    var scaleX = phoneRect.width / 375;
    var scaleY = phoneRect.height / 812;
    // 4 步真实元素坐标（来自 puppeteer 在 375x812 视口下实测）
    var rects = [
      { x: 0,  y: 664, w:  95, h:  64 },  // Step 0: 底部 Tab Bar 任务 Tab（375x812 坐标系）
      { x: 0,  y: 448, w: 375, h:  90 },  // Step 1: 第一张任务卡（拜访重点客户）
      { x: 0,  y: 0,   w: 0,   h: 0 }     // Step 2: 勋章解锁（关闭 hole）
    ];

    var rect = rects[l3CurrentStep] || rects[0];

    // phone-frame 内部坐标 → 视口坐标
    var viewportX = phoneRect.left + rect.x * scaleX;
    var viewportY = phoneRect.top + rect.y * scaleY;
    var viewportW = rect.w * scaleX;
    var viewportH = rect.h * scaleY;

    // Step 3（勋章解锁）：隐藏 hole，让 mask 渐隐，让出屏幕给 L4 勋章 Modal
    if (l3CurrentStep === 2) {
      hole.style.display = 'none';
      var masks_hide = ['l3-mask-top', 'l3-mask-bottom', 'l3-mask-left', 'l3-mask-right'];
      masks_hide.forEach(function(cls) {
        var m = document.querySelector('.' + cls);
        if (m) m.style.opacity = '0';
      });
      tooltip.style.opacity = '0';
      stepBar.style.opacity = '0';
    } else {
      hole.style.display = 'block';
      var masks_show = ['l3-mask-top', 'l3-mask-bottom', 'l3-mask-left', 'l3-mask-right'];
      masks_show.forEach(function(cls) {
        var m = document.querySelector('.' + cls);
        if (m) m.style.opacity = '';
      });
      tooltip.style.opacity = '';
      stepBar.style.opacity = '';
    }

    // Step 3（勋章解锁）：隐藏 hole，让 mask 渐隐，让出屏幕给 L4 勋章 Modal
    if (l3CurrentStep === 2) {
      hole.style.display = 'none';
      var masks_hide = ['l3-mask-top', 'l3-mask-bottom', 'l3-mask-left', 'l3-mask-right'];
      masks_hide.forEach(function(cls) {
        var m = document.querySelector('.' + cls);
        if (m) m.style.opacity = '0';
      });
      tooltip.style.opacity = '0';
      stepBar.style.opacity = '0';
    } else {
      hole.style.display = 'block';
      var masks_show = ['l3-mask-top', 'l3-mask-bottom', 'l3-mask-left', 'l3-mask-right'];
      masks_show.forEach(function(cls) {
        var m = document.querySelector('.' + cls);
        if (m) m.style.opacity = '';
      });
      tooltip.style.opacity = '';
      stepBar.style.opacity = '';
    }

    hole.style.left = (viewportX - padding) + 'px';
    hole.style.top = (viewportY - padding) + 'px';
    hole.style.width = (viewportW + padding * 2) + 'px';
    hole.style.height = (viewportH + padding * 2) + 'px';

    stepLabel.textContent = '小值说 · 第 ' + (l3CurrentStep + 1) + '/' + L3Steps.length + ' 步';
    stepText.innerHTML = step.text;
    stepBar.textContent = '第 ' + (l3CurrentStep + 1) + ' 步 / 共 ' + L3Steps.length + ' 步 · 引导中';

// Patch 22: tooltip 智能放置 — 下方溢出则放到 hole 上方
    var tooltipH = tooltip.offsetHeight || 80;
    var desiredY = phoneRect.top + (rect.y + rect.h + 16) * scaleY;
    if (desiredY + tooltipH > window.innerHeight - 8) {
      // 溢出：放到 hole 上方
      tooltip.classList.add('l3-tooltip-above');
      tooltip.style.top = (phoneRect.top + rect.y * scaleY - tooltipH - 16) + 'px';
    } else {
      tooltip.classList.remove('l3-tooltip-above');
      tooltip.style.top = desiredY + 'px';
    }
    // Patch 31: tooltip 居中在 hole 正下方（不是全宽 phone-frame）
    tooltip.style.left = '50%';
    tooltip.style.transform = 'translateX(-50%)';
    tooltip.style.width = '320px';
    tooltip.style.right = 'auto';
  }

  // 使用 inline onclick 而不是 addEventListener（避免 box-shadow 阻挡）
  function bindL3Click() {
    var spotlight = document.getElementById('l3Spotlight');
    if (spotlight) {
      spotlight.onclick = function() { advanceL3(); };
    }
  }

  // L3 推进逻辑：点击屏幕任意位置都推进一步
  // Patch v3016: L3 spotlight 真实化引导已删除
  // 此函数保留但不会被调用（onboardingNext 直接跳到 startL4Ritual）
  function advanceL3() {
    l3CurrentStep++;
    if (l3CurrentStep >= L3Steps.length) {
      // 兜底：如果意外触发，直接关闭 modal 进入正式操作
      localStorage.setItem(OnboardingState.KEYS.L3_DONE, '1');
      closeL3Spotlight();
      console.log('[Track] onb_l3_complete');
      hideModal();
      onboardingScreen = -1;
    } else {
      renderL3Step();
    }
  }

  // ========== 屏外点击 = 重置演示 ==========
  function handleModalBgClick(event) {
    // 关键判断：只有点击发生在 modal 本身的背景（即不是 phone-frame）时触发
    // phone-frame 是 modal 的唯一子元素
    if (event.target === event.currentTarget) {
      console.log('[Onboarding] 屏外点击 - 重置引导流程');
      OnboardingState.resetAll();
      closeL3Spotlight();
      hideModal();
      setTimeout(function() {
        showModal();
      }, 400);
    }
  }

  // ========== 启动入口 ==========
  document.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
      var state = OnboardingState.init();
      // Patch 08: URL 参数 ?demo=1 强制重置 + 重看引导
      var urlParams = new URLSearchParams(window.location.search);
      var demoMode = urlParams.get('demo') === '1';
      if (demoMode) {
        OnboardingState.resetAll();
        console.log('[Onboarding] demo=1 触发，重置引导');
      }
      if (state.isNewUser || demoMode) {
        showModal();
        console.log('[Onboarding] 启动新用户引导流程');
      }
      bindL3Click();
      // 给 phone-frame 绑定点击：如果 L3 激活，点击 phone-frame 内部也应推进
      var phoneFrame = document.querySelector('.phone-frame');
      if (phoneFrame) {
        phoneFrame.onclick = function() {
          var spotlight = document.getElementById('l3Spotlight');
          if (spotlight && spotlight.classList.contains('active')) {
            advanceL3();
          }
        };
      }
    }, 100);
  });
})();

// ========== Onboarding v2: Identity + Company ==========
// State
var ID_STATE = {
  role: 'member',           // 'member' | 'manager'
  avatar: 0,
  gender: 'male',
  position: '',
  company: null,            // selected company object or null
  department: null,         // v18: selected department object or null
  joinCompanyDate: '',      // v18: 加入公司时间
  joinTeamDate: '',         // v18: 加入团队时间
  searchMode: 'join',       // 'join' | 'create'
  certs: { 1: null, 2: null }, // uploaded certs
  nick: ''
};

// Replaces old L2_IDS
// v18: 增加团队选择(S3.5)和入司/入团时间填写(S4.5)
var ID_FLOW_IDS = ['ob-screen-id-choice', 'ob-screen-id-form', 'ob-screen-id-search', 'ob-screen-id-team', 'ob-screen-id-preview', 'ob-screen-id-time', 'ob-screen-id-done'];

// Sample company list (in real app: fetch from backend)
// v17: ID 与 SHARED_DATA.COMPANIES 打通，确保 onboarding 选择的公司在企业端/个人端一致
var COMPANY_LIST = [
  { id: 'c001', name: '华胜科技', meta: '互联网 · 6人', status: 'verified', initial: '华' },
  { id: 'c002', name: '鼎峰制造', meta: '制造业 · 8人', status: 'verified', initial: '鼎' },
  { id: 'c003', name: '蓝海贸易', meta: '商贸 · 6人', status: 'verified', initial: '蓝' },
  { id: 'c004', name: '启明教育', meta: '教育 · 5人', status: 'verified', initial: '启' },
  { id: 'c005', name: '青云科技', meta: '互联网 · 4人', status: 'verified', initial: '青' }
];

var POSITION_LIST = ['销售经理', '产品经理', '运营专员', '技术开发', '市场推广', '人力资源'];

// S1: Select role
function selectRole(role) {
    ID_STATE.role = role;
    document.querySelectorAll('.s1-card').forEach(function(c) {
      if (c.getAttribute('data-role') === role) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });
    // 点击卡片后 350ms 自动推进到下一步（让用户看到选中态）
    setTimeout(function() {
      if (typeof onboardingNext === 'function') onboardingNext();
    }, 350);
  }

// S2: Render avatar row (6 avatars default = male, switch on gender change)
function renderAvatars() {
  var row = document.getElementById('avatarRow');
  if (!row) return;
  // We'll use the 6 male avatars (M1-M6) by default; switch to female when gender=female
  var prefix = ID_STATE.gender === 'female' ? 'avatar_f' : 'avatar_m';
  var max = 6;
  var html = '';
  for (var i = 1; i <= max; i++) {
    var src = prefix + i + '_.png';
    var sel = (i - 1) === ID_STATE.avatar ? ' selected' : '';
    html += '<div class="s2-av-wrap' + sel + '" onclick="selectAvatar(' + (i - 1) + ')">';
    html += '<img src="' + src + '" alt="avatar' + i + '" data-i="' + i + '"/>';
    html += '<div class="dot"></div></div>';
  }
  // Add error handler via delegation
  setTimeout(function() {
    document.querySelectorAll('.s2-av-wrap img').forEach(function(img) {
      img.onerror = function() {
        this.style.background = '#f3e8ff';
        this.alt = 'A' + this.getAttribute('data-i');
      };
    });
  }, 0);
  row.innerHTML = html;
}

function selectAvatar(idx) {
  ID_STATE.avatar = idx;
  document.querySelectorAll('.s2-av-wrap').forEach(function(w, i) {
    if (i === idx) w.classList.add('selected'); else w.classList.remove('selected');
  });
}

function selectGender(el) {
  ID_STATE.gender = el.getAttribute('data-gender');
  document.querySelectorAll('.s2-gender-btn').forEach(function(b) { b.classList.remove('selected'); });
  el.classList.add('selected');
  // Re-render avatars to match gender
  renderAvatars();
}

function selectPosOther() {
  ID_STATE.position = '__other__';
  document.querySelectorAll('.s2-pos-chip').forEach(function(c) { c.classList.remove('selected'); });
  var otherChip = document.getElementById('posOtherChip');
  if (otherChip) otherChip.classList.add('selected');
  var input = document.getElementById('posOtherInput');
  if (input) { input.style.display = 'block'; input.focus(); }
}

function updatePosOther() {
  var input = document.getElementById('posOtherInput');
  if (input) {
    var v = (input.value || '').trim();
    if (v) {
      ID_STATE.position = '__custom__:' + v;
    } else {
      ID_STATE.position = '__other__';
    }
  }
}


function updateNickCount(val) {
  document.getElementById('nickCount').textContent = val.length;
  ID_STATE.nick = val;
}

function renderPositions() {
  var grid = document.getElementById('posGrid');
  if (!grid) return;
  var html = '';
  for (var i = 0; i < POSITION_LIST.length; i++) {
    var sel = i === 0 ? ' selected' : '';
    html += '<div class="s2-pos-chip' + sel + '" onclick="selectPosition(this)" data-pos="' + POSITION_LIST[i] + '">' + POSITION_LIST[i] + '</div>';
  }
  grid.innerHTML = html;
  ID_STATE.position = POSITION_LIST[0];
}

function selectPosition(el) {
  document.querySelectorAll('.s2-pos-chip').forEach(function(c) { c.classList.remove('selected'); });
  el.classList.add('selected');
  ID_STATE.position = el.getAttribute('data-pos');
  // 取消"其他"chip选中并隐藏输入框
  var otherChip = document.getElementById('posOtherChip');
  if (otherChip) otherChip.classList.remove('selected');
  var otherInput = document.getElementById('posOtherInput');
  if (otherInput) otherInput.style.display = 'none';
}

// S3: Switch search mode
function switchSearchMode(mode, el) {
  ID_STATE.searchMode = mode;
  document.querySelectorAll('.s3-tab').forEach(function(t) { t.classList.remove('selected'); });
  el.classList.add('selected');
  if (mode === 'create') {
    // Show create-company shortcut, hide search
    var bar = document.getElementById('searchBar');
    if (bar) bar.style.display = 'none';
    var list = document.getElementById('companyList');
    if (list) {
      list.innerHTML = '<div style="text-align:center;padding:40px 20px;color:#645a80;font-size:13px;line-height:1.6;">点击下方按钮<br/>开始创建新公司</div>';
    }
    ID_STATE.company = { id: 'new', name: '（即将创建）' };
    var btn = document.getElementById('s3Next');
    if (btn) { btn.disabled = false; btn.textContent = '下一步 →'; }
  } else {
    var bar = document.getElementById('searchBar');
    if (bar) bar.style.display = 'flex';
    ID_STATE.company = null;
    renderCompanyList('');
    var btn = document.getElementById('s3Next');
    if (btn) { btn.disabled = true; btn.textContent = '请选择公司 →'; }
  }
}

function renderCompanyList(filter) {
  var list = document.getElementById('companyList');
  if (!list) return;
  var html = '';
  var items = COMPANY_LIST.filter(function(c) {
    return !filter || c.name.indexOf(filter) >= 0;
  });
  for (var i = 0; i < items.length; i++) {
    var c = items[i];
    var sel = (ID_STATE.company && ID_STATE.company.id === c.id) ? ' selected' : '';
    var badge = c.status === 'verified' ? '<span class="s3-badge verified">✓ 已认证</span>' : '<span class="s3-badge pending">审核中</span>';
    html += '<div class="s3-company-card' + sel + '" onclick="selectCompany(\'' + c.id + '\', this)">';
    html += '<div class="s3-company-logo">' + c.initial + '</div>';
    html += '<div class="s3-company-info"><h4>' + c.name + '</h4><div class="meta"><span>' + c.meta + '</span>' + badge + '</div></div>';
    html += '</div>';
  }
  list.innerHTML = html;
}

function filterCompanies(val) {
  if (ID_STATE.searchMode === 'create') return;
  renderCompanyList(val);
}

function selectCompany(id, el) {
  var c = COMPANY_LIST.find(function(x) { return x.id === id; });
  if (!c) return;
  ID_STATE.company = c;
  // v18: 切换公司时重置团队选择
  ID_STATE.department = null;
  // v17: 同步到全局用户数据，前后端打通
  if (window.REAL_DATA && REAL_DATA.user) {
    REAL_DATA.user.companyId = c.id;
    REAL_DATA.user.companyName = c.name;
  }
  saveUserCompanyToStorage(c);
  document.querySelectorAll('.s3-company-card').forEach(function(card) { card.classList.remove('selected'); });
  if (el) el.classList.add('selected');
  var btn = document.getElementById('s3Next');
  if (btn) { btn.disabled = false; btn.textContent = '下一步 →'; }
}

// S4: Upload certs
function uploadCert(idx) {
  // Demo: instant upload simulation
  ID_STATE.certs[idx] = {
    name: idx === 1 ? 'business_license.jpg' : 'position_proof.jpg',
    size: Math.floor(Math.random() * 800) + 200,
    timestamp: new Date().toLocaleString('zh-CN')
  };
  var box = document.getElementById('cert' + idx + 'Box');
  if (box) box.classList.add('uploaded');
  var icon = document.getElementById('cert' + idx + 'Icon');
  if (icon) icon.textContent = '✓';
  var title = document.getElementById('cert' + idx + 'Title');
  if (title) title.textContent = ID_STATE.certs[idx].name;
  var desc = document.getElementById('cert' + idx + 'Desc');
  if (desc) desc.innerHTML = '已上传 · ' + ID_STATE.certs[idx].size + ' KB<br/>' + ID_STATE.certs[idx].timestamp;
  var actions = document.getElementById('cert' + idx + 'Actions');
  if (actions) actions.style.display = 'flex';
  updateS4Next();
}

function removeCert(idx) {
  ID_STATE.certs[idx] = null;
  var box = document.getElementById('cert' + idx + 'Box');
  if (box) box.classList.remove('uploaded');
  var icon = document.getElementById('cert' + idx + 'Icon');
  if (icon) icon.textContent = idx === 1 ? '📄' : '👤';
  var title = document.getElementById('cert' + idx + 'Title');
  if (title) title.textContent = idx === 1 ? '点击上传营业执照' : '点击上传岗位证明';
  var desc = document.getElementById('cert' + idx + 'Desc');
  if (desc) desc.innerHTML = idx === 1 ? '支持 JPG / PNG / PDF<br/>需清晰可识别' : '在职证明 / 任命书 / 工牌等<br/>证明您是该公司的管理者';
  var actions = document.getElementById('cert' + idx + 'Actions');
  if (actions) actions.style.display = 'none';
  updateS4Next();
}

function viewCert(idx) {
  if (!ID_STATE.certs[idx]) return;
  alert('查看 ' + ID_STATE.certs[idx].name + '（演示版）');
}

function updateS4Next() {
  var count = (ID_STATE.certs[1] ? 1 : 0) + (ID_STATE.certs[2] ? 1 : 0);
  var btn = document.getElementById('s4Next');
  if (btn) {
    btn.disabled = count < 2;
    btn.textContent = count === 2 ? '提交审核 ✓' : '提交审核 (' + count + '/2)';
  }
}

// S5: Auto-progress after submit
function startS5AutoProgress() {
  // Update info card
  var roleEl = document.getElementById('s5Role');
  if (roleEl) roleEl.textContent = ID_STATE.role === 'manager' ? '管理者' : '个人';
  var nickEl = document.getElementById('s5Nickname');
  if (nickEl) nickEl.textContent = ID_STATE.nick || '未填写';
  var compEl = document.getElementById('s5Company');
  if (compEl) compEl.textContent = (ID_STATE.company && ID_STATE.company.name) || '未选择';
  // v18: 展示团队与入司/入团时间
  var teamEl = document.getElementById('s5Team');
  if (teamEl) teamEl.textContent = (ID_STATE.department && ID_STATE.department.name) || '未选择';
  var jcEl = document.getElementById('s5JoinCompany');
  if (jcEl) jcEl.textContent = ID_STATE.joinCompanyDate || '--';
  var jtEl = document.getElementById('s5JoinTeam');
  if (jtEl) jtEl.textContent = ID_STATE.joinTeamDate || '--';

  // Simulate progress: step 1 done, step 2 in progress, step 3 pending
  // After 1.5s, mark step 2 done and show notification result ready
  setTimeout(function() {
    var icon = document.getElementById('s5StepIcon');
    if (icon) { icon.classList.remove('current'); icon.classList.add('done'); icon.textContent = '✓'; }
    var title = document.getElementById('s5StepTitle');
    if (title) title.textContent = '审核通过';
    var desc = document.getElementById('s5StepDesc');
    if (desc) desc.textContent = '演示模式自动通过';
    var status = document.getElementById('s5Status');
    if (status) { status.textContent = '已通过'; status.style.color = '#15803d'; }
    var s5Title = document.getElementById('s5Title');
    if (s5Title) s5Title.textContent = '🎉 申请已通过';
    var s5Desc = document.getElementById('s5Desc');
    if (s5Desc) s5Desc.innerHTML = '您已成功加入公司与团队<br/>点击下方按钮进入应用';

    // v18: 审核通过，保存团队信息到全局用户数据
    if (window.REAL_DATA && REAL_DATA.user) {
      if (ID_STATE.department) {
        REAL_DATA.user.departmentId = ID_STATE.department.id;
        REAL_DATA.user.departmentName = ID_STATE.department.name;
      }
      REAL_DATA.user.joinCompanyDate = ID_STATE.joinCompanyDate || '';
      REAL_DATA.user.joinTeamDate = ID_STATE.joinTeamDate || '';
      REAL_DATA.user.teamAuditStatus = 'approved';
      saveUserTeamToStorage({
        departmentId: REAL_DATA.user.departmentId,
        departmentName: REAL_DATA.user.departmentName,
        joinCompanyDate: REAL_DATA.user.joinCompanyDate,
        joinTeamDate: REAL_DATA.user.joinTeamDate,
        teamAuditStatus: REAL_DATA.user.teamAuditStatus
      });
      // 加入足迹
      if (ID_STATE.department) {
        addProfileTeamEvent(ID_STATE.department.name, ID_STATE.joinTeamDate || new Date().toISOString().split('T')[0]);
      }
    }

    // Update pending step to done too
    var steps = document.querySelectorAll('.s5-step-icon');
    if (steps.length >= 3) {
      steps[2].classList.remove('pending');
      steps[2].classList.add('done');
      steps[2].textContent = '✓';
    }

    // Enable next button
    var nextBtn = document.getElementById('s5Next');
    if (nextBtn) {
      nextBtn.disabled = false;
      nextBtn.textContent = '开始我的旅程 →';
    }
  }, 1500);
}

// Init S2 avatars and positions when S2 shown
function initS2() {
  renderAvatars();
  renderPositions();
}

// Init S3 company list
function initS3() {
  if (ID_STATE.searchMode === 'create') {
    switchSearchMode('create', document.querySelector('.s3-tab[data-mode="create"]'));
  } else {
    renderCompanyList('');
  }
}

// v18: S3.5 初始化团队/部门选择
function initS35() {
  var grid = document.getElementById('s35DeptGrid');
  var companyNameEl = document.getElementById('s35CompanyName');
  if (companyNameEl) companyNameEl.textContent = (ID_STATE.company && ID_STATE.company.name) || '未选择公司';
  if (!grid) return;
  grid.innerHTML = DEPARTMENT_LIST.map(function(d) {
    var selected = ID_STATE.department && ID_STATE.department.id === d.id ? 'selected' : '';
    return '<div class="s35-dept-card ' + selected + '" data-id="' + d.id + '" onclick="selectDepartment(\'' + d.id + '\', this)">' +
      '<div class="s35-dept-emoji">' + d.emoji + '</div>' +
      '<div class="s35-dept-name">' + d.name + '</div>' +
      '<div class="s35-dept-desc">' + d.desc + '</div>' +
      '</div>';
  }).join('');
  updateS35Next();
}

function selectDepartment(id, el) {
  var d = DEPARTMENT_LIST.find(function(x) { return x.id === id; });
  if (!d) return;
  ID_STATE.department = d;
  document.querySelectorAll('.s35-dept-card').forEach(function(card) { card.classList.remove('selected'); });
  if (el) el.classList.add('selected');
  updateS35Next();
}

function updateS35Next() {
  var btn = document.getElementById('s35Next');
  if (btn) { btn.disabled = !ID_STATE.department; }
}

// v18: S4.5 初始化入司/入团时间
function initS45() {
  var cInput = document.getElementById('joinCompanyDateInput');
  var tInput = document.getElementById('joinTeamDateInput');
  // 默认今天
  var today = new Date().toISOString().split('T')[0];
  if (cInput) { cInput.value = ID_STATE.joinCompanyDate || today; }
  if (tInput) { tInput.value = ID_STATE.joinTeamDate || today; }
  updateJoinDates();
}

function updateJoinDates() {
  var cInput = document.getElementById('joinCompanyDateInput');
  var tInput = document.getElementById('joinTeamDateInput');
  ID_STATE.joinCompanyDate = cInput ? cInput.value : '';
  ID_STATE.joinTeamDate = tInput ? tInput.value : '';
  var btn = document.getElementById('s45Next');
  if (btn) { btn.disabled = !ID_STATE.joinCompanyDate || !ID_STATE.joinTeamDate; }
}
