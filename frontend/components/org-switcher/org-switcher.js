// components/org-switcher/org-switcher.js
// 【V1.4】「我的企业 / 团队」切换面板
//
// 一个组件覆盖三个入口：
//   ① 「我的」页 → 我的团队卡片「切换团队」
//   ② 「我的」页 → 顶部公司名
//   ③ 任务广场 → 点头像弹窗 →「我的企业/团队」
//
// 两个 Tab：
//   org  —— 切换企业（搜索 / 最近加入 / 热门），可勾选「同步迁移我的任务与笔记」
//   dept —— 切换部门（企业预设部门 + 自定义）与岗位
//
// 用法：
//   json: { "usingComponents": { "org-switcher": "/components/org-switcher/org-switcher" } }
//   wxml: <org-switcher id="org-switcher" bind:changed="onOrgChanged" />
//   js  : this.selectComponent('#org-switcher').open()
//         切换成功后组件会触发 changed 事件，页面自行 refreshData()
//
// ⚠️ 滚动注意（踩坑铁律）：本组件用「mask 与 sheet 平级兄弟节点」避免滚动穿透，
//    绝不给 sheet 内部滚动容器加 catchtouchmove，否则列表划不动。
const { listMyOrgs, switchOrg, updateDept, updatePosition } = require('../../utils/auth')

/**
 * 把「当前企业 / 最近加入 / 可选企业」拼成分组结构，供 WXML 嵌套 wx:for 渲染
 * 分组为空时直接丢弃，WXML 侧不需要再做 length 判断（避开 WXML 表达式限制）
 * @param {Object} p            listMyOrgs 返回的面板数据
 * @param {string} keyword      当前搜索词（决定第三组标题是「搜索结果」还是「热门企业」）
 * @param {string} currentId    当前企业 id
 * @param {string} selectedId   已选中的目标企业 id
 */
function buildOrgGroups(p, keyword, currentId, selectedId) {
  const groups = []

  if (p.current && p.current.id) {
    groups.push({
      key: 'current',
      title: '当前企业',
      items: [{
        id: p.current.id,
        name: p.current.name || '',
        memberCount: p.current.memberCount || 0,
        tag: 'current',
        isCurrent: true,
        isTarget: false
      }]
    })
  }

  const history = (p.history || []).map(o => ({
    id: o.id,
    name: o.name || '',
    memberCount: 0,
    tag: 'history',
    isCurrent: o.id === currentId,
    isTarget: o.id === selectedId
  }))
  if (history.length > 0) groups.push({ key: 'history', title: '最近加入', items: history })

  const hot = (p.hot || []).map(o => ({
    id: o.id,
    name: o.name || '',
    memberCount: o.memberCount || 0,
    tag: 'hot',
    isCurrent: o.id === currentId,
    isTarget: o.id === selectedId
  }))
  if (hot.length > 0) {
    groups.push({
      key: 'candidates',
      title: (keyword && keyword.trim()) ? '搜索结果' : '热门企业',
      items: hot
    })
  }

  return groups
}

Component({
  options: {
    multipleSlots: true
  },

  data: {
    visible: false,
    activeTab: 'org',        // 'org' = 切换企业 | 'dept' = 部门与岗位
    loading: false,
    // ---- Tab 1：切换企业 ----
    keyword: '',
    panel: null,             // { current, departments, dept, position, history, hot }
    // 【派生字段】一律在 JS 侧算好再绑 WXML：
    //   WXML 不支持 (a ? b : c).length / .prop 这类"括号三元结果取成员"的写法，
    //   也不支持在 wx:for 元素上接 wx:elif，因此列表与空态判断全部预计算。
    orgGroups: [],           // [{ key, title, items:[{id,name,memberCount,tag,isCurrent,isTarget}] }]
    deptList: [],            // [{ name, icon, desc, active }]
    hasDeptList: false,      // 部门列表是否非空（WXML 空态判断用）
    hasOrgGroups: false,     // 企业分组是否非空（WXML 空态判断用）
    deptName: '',            // 当前部门（空串=未设置）
    positionName: '',        // 当前岗位（空串=未设置）
    targetOrgId: '',         // 选中的目标企业（空=未选）
    targetOrgName: '',
    migrate: true,           // 是否同步迁移历史任务与笔记
    submitting: false,
    // ---- Tab 2：部门与岗位 ----
    customDept: '',
    positionInput: '',
    deptSaving: false,
    positionSaving: false
  },

  lifetimes: {
    detached() {
      if (this._searchTimer) clearTimeout(this._searchTimer)
    }
  },

  methods: {
    /**
     * 打开面板并加载数据
     * @param {string} tab - 默认打开的 Tab：'org' | 'dept'
     */
    async open(tab) {
      this.setData({
        visible: true,
        activeTab: tab === 'dept' ? 'dept' : 'org',
        targetOrgId: '',
        targetOrgName: '',
        keyword: '',
        migrate: true
      })
      await this.loadPanel()
    },

    /** 关闭面板（点遮罩 / 点 × 都走这里） */
    close() {
      if (this.data.submitting) return   // 切换中不允许关闭，避免状态错乱
      this.setData({ visible: false })
    },

    /** 阻止冒泡的空处理器：sheet 内部点击不应触发遮罩的 close */
    noop() {},

    /** 加载「我的企业」面板数据 */
    async loadPanel(keyword) {
      this.setData({ loading: true })
      try {
        const panel = await listMyOrgs(keyword || '')
        const p = panel || {}
        const currentId = (p.current && p.current.id) || ''
        const deptName = p.dept || ''
        const positionName = p.position || ''
        const selectedId = this.data.targetOrgId

        const patch = {
          panel: p,
          deptName,
          positionName,
          // 部门列表：预置 active 标记，WXML 只做 class 绑定（不写 wx:elif）
          deptList: (p.departments || []).map(d => ({
            name: d.name || '',
            icon: d.icon || '🏢',
            desc: d.desc || '',
            active: (d.name || '') === deptName
          })),
          orgGroups: buildOrgGroups(p, keyword, currentId, selectedId),
          hasOrgGroups: false,   // 下面立刻按实际结果覆盖
          hasDeptList: (p.departments || []).length > 0,
          // 岗位输入框：仅在用户还没手动输入过时，跟随服务端值
          positionInput: this.data.positionInput || positionName
        }
        patch.hasOrgGroups = patch.orgGroups.length > 0
        this.setData(patch)
      } catch (err) {
        console.warn('[org-switcher] loadPanel 失败:', err && err.message)
        wx.showToast({ title: '加载失败，请重试', icon: 'none' })
      } finally {
        this.setData({ loading: false })
      }
    },

    // ==================== Tab 切换 ====================

    onTabTap(e) {
      const tab = e.currentTarget.dataset.tab
      if (tab === this.data.activeTab) return
      this.setData({ activeTab: tab })
    },

    // ==================== Tab 1：切换企业 ====================

    onKeywordInput(e) {
      const keyword = e.detail.value || ''
      this.setData({ keyword })
      // 输入防抖 300ms，避免每敲一个字都打云函数
      if (this._searchTimer) clearTimeout(this._searchTimer)
      this._searchTimer = setTimeout(() => {
        this.loadPanel(keyword.trim())
      }, 300)
    },

    /** 选中目标企业（再次点击同一个 = 取消选中） */
    onOrgTap(e) {
      const { id, name } = e.currentTarget.dataset
      if (!id) return
      // 当前企业已归属，不可再选为目标
      const p = this.data.panel || {}
      if (p.current && p.current.id === id) {
        wx.showToast({ title: '这是你当前所在的企业', icon: 'none' })
        return
      }
      // 再次点击同一个 = 取消选中
      const nextId = (id === this.data.targetOrgId) ? '' : id
      const currentId = (p.current && p.current.id) || ''
      this.setData({
        targetOrgId: nextId,
        targetOrgName: nextId ? (name || '') : '',
        // 重新计算分组，把 isTarget 标记同步到列表（WXML 不做复杂表达式）
        orgGroups: buildOrgGroups(p, this.data.keyword, currentId, nextId)
      })
    },

    /** 迁移历史数据开关 */
    onMigrateToggle() {
      this.setData({ migrate: !this.data.migrate })
    },

    /** 确认切换企业 */
    async confirmSwitch() {
      const { targetOrgId, targetOrgName, migrate, submitting } = this.data
      if (!targetOrgId || submitting) return

      const panel = this.data.panel || {}
      const currentName = (panel.current && panel.current.name) || '当前企业'
      const content = migrate
        ? `切换到「${targetOrgName}」后，你在「${currentName}」下的任务与笔记会一并迁移过去。`
        : `切换到「${targetOrgName}」后，你将看到该企业的任务广场与值圈动态，原企业数据保留不迁移。`

      const confirmRes = await new Promise(resolve => {
        wx.showModal({
          title: '确认切换企业',
          content,
          confirmText: '确认切换',
          cancelText: '再想想',
          success: resolve,
          fail: () => resolve({ confirm: false })
        })
      })
      if (!confirmRes.confirm) return

      this.setData({ submitting: true })
      wx.showLoading({ title: '切换中...', mask: true })
      try {
        const res = await switchOrg({ orgId: targetOrgId, migrate })
        wx.hideLoading()
        wx.showToast({
          title: (res && res.migrated && (res.migrated.tasks || res.migrated.notes))
            ? `已切换，迁移 ${res.migrated.tasks || 0} 个任务 / ${res.migrated.notes || 0} 条笔记`
            : '切换成功',
          icon: 'none',
          duration: 2200
        })
        this.setData({ visible: false, submitting: false })
        // 通知页面刷新（组件不直接操作页面数据，保持职责单一）
        this.triggerEvent('changed', { type: 'org', orgId: targetOrgId, orgName: targetOrgName, migrated: res && res.migrated })
      } catch (err) {
        wx.hideLoading()
        this.setData({ submitting: false })
        wx.showModal({
          title: '切换失败',
          content: (err && (err.message || err.msg)) || '请稍后重试',
          showCancel: false
        })
      }
    },

    // ==================== Tab 2：部门与岗位 ====================

    /** 选择预设部门 */
    async onDeptTap(e) {
      const dept = e.currentTarget.dataset.name
      if (!dept || this.data.deptSaving) return
      if (dept === ((this.data.panel || {}).dept || '')) return   // 已是当前部门

      this.setData({ deptSaving: true })
      try {
        await updateDept(dept)
        // 用服务端返回重建 panel，保证 UI 与后端一致
        await this.loadPanel()
        this.setData({ deptSaving: false })
        wx.showToast({ title: `已切换到「${dept}」`, icon: 'none' })
        this.triggerEvent('changed', { type: 'dept', dept })
      } catch (err) {
        this.setData({ deptSaving: false })
        wx.showToast({ title: (err && err.message) || '切换失败', icon: 'none' })
      }
    },

    onCustomDeptInput(e) {
      this.setData({ customDept: e.detail.value || '' })
    },

    /** 保存自定义部门 */
    async saveCustomDept() {
      const dept = (this.data.customDept || '').trim().slice(0, 30)
      if (!dept) {
        wx.showToast({ title: '请输入部门名称', icon: 'none' })
        return
      }
      if (this.data.deptSaving) return
      this.setData({ deptSaving: true })
      try {
        await updateDept(dept)
        await this.loadPanel()
        this.setData({ deptSaving: false, customDept: '' })
        wx.showToast({ title: `已设为「${dept}」`, icon: 'none' })
        this.triggerEvent('changed', { type: 'dept', dept })
      } catch (err) {
        this.setData({ deptSaving: false })
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' })
      }
    },

    onPositionInput(e) {
      this.setData({ positionInput: e.detail.value || '' })
    },

    /** 保存岗位 */
    async savePosition() {
      const position = (this.data.positionInput || '').trim().slice(0, 30)
      if (this.data.positionSaving) return
      this.setData({ positionSaving: true })
      try {
        await updatePosition(position)
        await this.loadPanel()
        this.setData({ positionSaving: false })
        wx.showToast({ title: position ? `岗位已设为「${position}」` : '已清除岗位', icon: 'none' })
        this.triggerEvent('changed', { type: 'position', position })
      } catch (err) {
        this.setData({ positionSaving: false })
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' })
      }
    }
  }
})
