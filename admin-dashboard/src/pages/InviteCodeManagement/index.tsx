/**
 * InviteCodeManagement 页面 - 邀请码管理页
 *
 * 功能清单（与 docs/02-架构设计/invite-code-admin-dashboard-spec.md 对齐）：
 *   1. 顶部统计卡：总名额 / 已发放 / 已核销 / 剩余可发放 4 个 Statistic + 小字明细
 *   2. 操作工具栏：状态筛选 / 关键字搜索 / 生成邀请码按钮 / 刷新按钮
 *   3. 邀请码列表 Table：复制码、状态标签、使用进度、使用者、批次、备注、有效期、操作列
 *   4. Modal 1（生成）：表单（数量/次数/批次/备注/有效期/高级折叠项）+ 结果展示 + 一键复制 + 下载 CSV
 *   5. Modal 2（回收）：展示使用者列表 + 选择回收谁 + kickUser 复选框
 *
 * 技术要点：
 *   - 遵循 admin-dashboard 现有风格：和 TaskManagement 相同的 StyledCard、h1 标题、按钮尺寸
 *   - 数据层走 services/api.ts 的 inviteApi（目前对接 inviteMock.ts，切换真实后端零页面改动）
 *   - 所有异步操作用 try/catch，错误通过 message.error 提示
 */
import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Card, Table, Input, Button, Space, Modal, Form, Select, InputNumber, Tag,
  Progress, Tooltip, Popconfirm, Statistic, Row, Col, message, Alert, Checkbox,
  Empty, Typography, Divider
} from 'antd'
import {
  GiftOutlined, SearchOutlined, CopyOutlined, PlusOutlined,
  ReloadOutlined, DownloadOutlined, StopOutlined, PlayCircleOutlined,
  SettingOutlined, ExclamationCircleOutlined
} from '@ant-design/icons'
import { styled } from 'styled-components'
import { inviteApi } from '../../services/api'
import type { InviteCodeItem, InviteStats } from '../../services/inviteMock'
import './index.css'

const { Title, Text, Paragraph } = Typography

// ================== 样式（与 TaskManagement 的 StyledCard 完全一致）==================

/** 统一的卡片样式：圆角 8px、阴影 0 1px 4px、底部间距 24px */
const StyledCard = styled(Card)`
  margin-bottom: 24px;
  border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);

  .ant-card-head {
    border-bottom: 1px solid #f0f0f0;
  }

  .ant-card-head-title {
    font-size: 16px;
    font-weight: 600;
  }
`

/** 邀请码单元格样式：等宽字体 + 字距拉大 + 可点击复制光标 */
const CodeCell = styled.span`
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-weight: 600;
  letter-spacing: 2px;
  font-size: 14px;
  color: #1a1a1a;
  cursor: pointer;
  user-select: all;
  padding: 2px 6px;
  border-radius: 4px;
  transition: background-color 0.15s;

  &:hover {
    background-color: #f0ebff;
    color: #6D4AFF;
  }
`

/** 统计卡片：Statistic 4 块的外层 Card 内边距稍微拉大，视觉更透气 */
const StatsCard = styled(StyledCard)`
  .ant-statistic-title {
    font-size: 13px;
    color: rgba(0, 0, 0, 0.55);
    margin-bottom: 4px;
  }
  .ant-statistic-content {
    font-size: 28px;
    font-weight: 600;
  }
`

// ================== 组件 Props（无外部 props）==================
interface InviteCodeManagementProps {}

/**
 * 状态标签：unused=blue 未使用 / used=green 已用满 / disabled=red 已禁用
 * 叠加 expired 标签：过期码会在右侧额外加一个灰色"已过期"Tag
 */
function StatusTags({ item }: { item: InviteCodeItem }) {
  // 基础状态对应的文字与颜色
  const map: Record<string, { text: string; color: string }> = {
    unused:   { text: '未使用', color: 'blue' },
    used:     { text: '已用满', color: 'green' },
    disabled: { text: '已禁用', color: 'red' }
  }
  const base = map[item.status] || map.unused
  return (
    <Space size={4} wrap>
      <Tag color={base.color}>{base.text}</Tag>
      {/* expired=true 时追加"已过期"Tag */}
      {item.expired && <Tag color="default">已过期</Tag>}
    </Space>
  )
}

/**
 * 使用者列渲染：
 *   - maxUses === 1（一码一人）：直接显示昵称，hover 用 Tooltip 展示使用时间
 *   - maxUses > 1：显示 "n 人"，Tooltip 列出所有人 + 使用时间
 *   - 0 人使用：灰色"-"占位
 */
function UsedByCell({ item }: { item: InviteCodeItem }) {
  if (item.usedCount === 0) return <Text type="secondary">-</Text>
  // 单码单人
  if (item.maxUses === 1) {
    const u = item.usedBy[0]
    if (!u) return <Text type="secondary">-</Text>
    return (
      <Tooltip title={`核销时间：${new Date(u.usedAt).toLocaleString()}`}>
        <span>{u.nickname || '匿名用户'}</span>
      </Tooltip>
    )
  }
  // 多人码：Tooltip 里列表展示
  const listLines = item.usedBy.map(u => (
    <div key={u.userId}>
      · {u.nickname || '匿名'}
      <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
        {new Date(u.usedAt).toLocaleString()}
      </Text>
    </div>
  ))
  return (
    <Tooltip title={<div style={{ maxWidth: 280 }}>{listLines}</div>}>
      <span style={{ cursor: 'help' }}>
        {item.usedCount} 人
        <Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
          (/{item.maxUses})
        </Text>
      </span>
    </Tooltip>
  )
}

const InviteCodeManagement: React.FC<InviteCodeManagementProps> = () => {
  // ================== 全局状态：统计、列表、筛选、分页 ==================

  /** 名额统计数据：4 个 Statistic 卡 + 小字明细用 */
  const [stats, setStats] = useState<InviteStats | null>(null)
  /** 统计刷新 loading */
  const [statsLoading, setStatsLoading] = useState(false)
  /** 列表 loading（刷新 / 搜索 / 切换状态时显示） */
  const [listLoading, setListLoading] = useState(false)
  /** 列表数据：Table 的 dataSource */
  const [list, setList] = useState<InviteCodeItem[]>([])
  /** 列表总条数（带筛选条件的总条数，不是全部条数） */
  const [total, setTotal] = useState(0)
  /** 当前页，从 1 开始 */
  const [page, setPage] = useState(1)
  /** 每页条数 */
  const [pageSize, setPageSize] = useState(20)
  /** 筛选：状态（''=全部 / 'unused' / 'used' / 'disabled' / 'expired'） */
  const [statusFilter, setStatusFilter] = useState<string>('')
  /** 搜索关键字：命中 code/batch/note 任一字段 */
  const [keyword, setKeyword] = useState('')

  // ================== Modal 1：生成邀请码 ==================

  /** 生成 Modal 是否打开 */
  const [genVisible, setGenVisible] = useState(false)
  /** 生成 Modal 的提交 loading */
  const [genLoading, setGenLoading] = useState(false)
  /** 生成成功的结果列表：展示在 Modal 下半部分，支持复制全部 / 下载 CSV */
  const [genResult, setGenResult] = useState<InviteCodeItem[] | null>(null)
  /** antd Form 实例 */
  const [genForm] = Form.useForm()

  // ================== Modal 2：回收名额 / 详情 ==================

  /** 回收 Modal 是否打开 */
  const [revokeVisible, setRevokeVisible] = useState(false)
  /** 回收 Modal 提交 loading */
  const [revokeLoading, setRevokeLoading] = useState(false)
  /** 当前选中的邀请码：回收 Modal 里展示详情 */
  const [revokeItem, setRevokeItem] = useState<InviteCodeItem | null>(null)
  /** 回收目标：已勾选的使用者 userId 列表（支持一次回收多人） */
  const [revokeTargets, setRevokeTargets] = useState<string[]>([])
  /** 是否同时踢出用户（打回未激活状态），默认 false */
  const [kickUser, setKickUser] = useState(false)

  /** 用于搜索输入框延迟 300ms 提交：避免用户每打一个字就请求 */
  const searchTimer = useRef<number | null>(null)

  // ================== 初始加载：进入页面立刻拉取一次统计 + 列表 ==================
  useEffect(() => {
    refreshAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * 刷新统计 + 列表
   * 用途：首次加载、生成成功、禁用/启用/回收后、手动点"刷新"按钮
   */
  async function refreshAll() {
    try {
      // 两个请求并行（统计和列表独立，不互相依赖），Promise.all 省一次 round-trip
      await Promise.all([loadStats(), loadList(true)])
    } catch (e: any) {
      message.error(e?.message || '刷新失败，请重试')
    }
  }

  /**
   * 加载统计卡数据
   * 异常：失败时通过 message.error 提示，不会中断列表加载
   */
  async function loadStats() {
    setStatsLoading(true)
    try {
      const s = await inviteApi.getStats()
      setStats(s)
    } catch (e: any) {
      console.error('[InviteCodeManagement] loadStats 失败：', e)
      message.error(e?.message || '加载统计失败')
    } finally {
      setStatsLoading(false)
    }
  }

  /**
   * 加载列表数据
   * 参数 resetPage：true 时强制回到第 1 页（状态/关键字变更时用）
   * 筛选处理：statusFilter='expired' 是前端过滤（后端 list action 不支持），
   *   这里通过先拉全部（或一大页）再在前端过滤的方式实现（Mock 端数据量小，无性能问题）
   */
  async function loadList(resetPage = false) {
    setListLoading(true)
    try {
      const nextPage = resetPage ? 1 : page
      // 后端参数：传 status（expired 除外）和 keyword
      const params: any = {
        page: nextPage,
        pageSize,
        keyword: keyword || undefined
      }
      // 'expired' 不走后端 status 过滤，后端 status 只支持 unused/used/disabled
      if (statusFilter && statusFilter !== 'expired') {
        params.status = statusFilter
      }
      const r = await inviteApi.getList(params)
      let rows = r.list
      // expired 是前端追加的过滤：只保留 expireAt < now 的
      if (statusFilter === 'expired') {
        rows = rows.filter(r => r.expired)
      }
      setList(rows)
      setTotal(r.total)
      if (resetPage) setPage(1)
    } catch (e: any) {
      console.error('[InviteCodeManagement] loadList 失败：', e)
      message.error(e?.message || '加载列表失败')
    } finally {
      setListLoading(false)
    }
  }

  /**
   * 搜索框 change：300ms 防抖后自动刷新列表（回到第 1 页）
   * 目的：用户连续打字不频繁触发请求
   */
  function onKeywordChange(val: string) {
    setKeyword(val)
    if (searchTimer.current) window.clearTimeout(searchTimer.current)
    searchTimer.current = window.setTimeout(() => {
      loadList(true)
    }, 300)
  }

  /**
   * 状态筛选 change：立即刷新列表并回到第 1 页
   */
  function onStatusChange(val: string) {
    setStatusFilter(val)
    // 下一帧再刷新（保证用最新的 statusFilter）
    setTimeout(() => loadList(true), 0)
  }

  // ================== 复制 / 下载工具函数 ==================

  /**
   * 复制文本到剪贴板：优先用 navigator.clipboard.writeText，降级用 textarea execCommand
   * 返回：true=复制成功，false=复制失败
   */
  async function copyText(text: string, label = '内容'): Promise<boolean> {
    try {
      // 现代浏览器：Clipboard API（需要 HTTPS 或 localhost）
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        // 降级方案：创建一个透明 textarea，选中文本后 execCommand('copy')
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.left = '-9999px'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      message.success(`已复制${label}`)
      return true
    } catch (e) {
      console.error('复制失败：', e)
      message.error(`复制${label}失败，请手动复制`)
      return false
    }
  }

  /**
   * 复制单个邀请码：被邀请码单元格点击触发
   */
  function copyOneCode(code: string) {
    copyText(code, `邀请码 ${code}`)
  }

  /**
   * 复制一批生成成功的全部邀请码（每行一个），方便复制到聊天窗口分发给朋友
   */
  function copyAllGenCodes() {
    if (!genResult || genResult.length === 0) return
    const txt = genResult.map(c => c.code).join('\n')
    copyText(txt, `${genResult.length} 个邀请码`)
  }

  /**
   * 下载 CSV：把邀请码导出 Excel/WPS 可打开的 CSV 文件
   *   - 文件名：invite-codes-YYYY-MM-DD.csv
   *   - 触发方式：创建一个隐藏 <a download>，click 后移除
   */
  function downloadCSV(codes: InviteCodeItem[]) {
    const csv = inviteApi.toCSV(codes)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const dateStr = new Date().toISOString().slice(0, 10)
    a.download = `invite-codes-${dateStr}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    // 释放 Blob URL，避免内存泄漏（Chrome 65 以后不手动释放也会在页面卸载时回收）
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    message.success('CSV 已开始下载')
  }

  // ================== 生成邀请码 Modal 逻辑 ==================

  /**
   * 打开生成 Modal：重置表单 + 清空上次的结果区
   */
  function openGenModal() {
    // 若剩余名额为 0，提前警告（虽然按钮也会 disabled，这里双保险）
    if (stats && stats.remainQuota <= 0) {
      message.warning(`内测名额已用完（总名额 ${inviteApi.CONSTANTS.BETA_TOTAL_QUOTA}），请先调整 config.js 的 BETA_TOTAL_QUOTA 或回收部分名额`)
      return
    }
    genForm.resetFields()
    // 默认值：20 个 + 1 次/码 + 90 天有效期 + 批次默认今天 + 备注提示首期定向邀请
    genForm.setFieldsValue({
      count: 20,
      maxUses: 1,
      batch: `beta-${new Date().toISOString().slice(0, 10)}`,
      note: '首期定向邀请 - 2026-08-15 上线',
      expireDays: 90,
      orgId: '',
      orgName: '',
      bindRole: ''
    })
    setGenResult(null)
    setGenVisible(true)
  }

  /**
   * 提交生成：表单校验通过后调 inviteApi.generate
   * 成功后：
   *   - 把结果塞给 genResult，展示在 Modal 下半部分
   *   - 自动刷新统计卡 + 列表
   */
  async function onGenSubmit() {
    try {
      const v = await genForm.validateFields()
      // 剩余名额二次校验（防止用户打开 Modal 很久没关，期间名额被其他管理员用掉）
      if (stats) {
        const thisQuota = (v.count || 0) * (v.maxUses || 1)
        if (thisQuota > stats.remainQuota) {
          Modal.error({
            title: '名额不足',
            content: `剩余可发放名额仅 ${stats.remainQuota}，本次需要 ${thisQuota}，请减少数量或回收已有名额。`
          })
          return
        }
      }
      setGenLoading(true)
      const r = await inviteApi.generate({
        count: v.count,
        maxUses: v.maxUses,
        batch: v.batch,
        note: v.note,
        expireDays: v.expireDays,
        orgId: v.orgId || undefined,
        orgName: v.orgName || undefined,
        bindRole: v.bindRole || undefined
      })
      setGenResult(r.list)
      message.success(`成功生成 ${r.list.length} 个邀请码`)
      // 数据已变更：刷新统计卡 + 列表（用户还在 Modal 里，后台刷新不干扰交互）
      await refreshAll()
    } catch (e: any) {
      console.error('[InviteCodeManagement] generate 失败：', e)
      // 校验错误不弹 message（Form 自己会在字段下方显示红提示），其他错误弹提示
      if (String(e?.name || '') !== 'ErrorObject') {
        Modal.error({ title: '生成失败', content: e?.message || '请稍后重试' })
      }
    } finally {
      setGenLoading(false)
    }
  }

  /**
   * 关闭生成 Modal
   */
  function closeGenModal() {
    setGenVisible(false)
  }

  // ================== 禁用 / 启用 ==================

  /**
   * 禁用邀请码：status → disabled
   * 二次确认：Popconfirm 已经在按钮外层包了，这里是点了"确定"后的实际逻辑
   */
  async function handleDisable(item: InviteCodeItem) {
    try {
      await inviteApi.disable(item.id)
      message.success(`邀请码 ${item.code} 已禁用`)
      await refreshAll()
    } catch (e: any) {
      message.error(e?.message || '禁用失败')
    }
  }

  /**
   * 启用邀请码：disabled → unused/used
   */
  async function handleEnable(item: InviteCodeItem) {
    try {
      await inviteApi.enable(item.id)
      message.success(`邀请码 ${item.code} 已启用`)
      await refreshAll()
    } catch (e: any) {
      message.error(e?.message || '启用失败')
    }
  }

  // ================== 回收 Modal 逻辑 ==================

  /**
   * 打开回收 Modal：记录当前码 + 清空勾选
   */
  function openRevokeModal(item: InviteCodeItem) {
    if (item.usedCount === 0) {
      message.info('该邀请码还没有使用记录，无需回收')
      return
    }
    setRevokeItem(item)
    // 默认不勾选任何用户（需要管理员明确勾选谁被回收）
    setRevokeTargets([])
    setKickUser(false)
    setRevokeVisible(true)
  }

  /**
   * 勾选/取消单个目标用户
   * 实现：用数组存 userId 集合，toggle 即可
   */
  function toggleRevokeTarget(userId: string) {
    setRevokeTargets(prev =>
      prev.includes(userId)
        ? prev.filter(u => u !== userId)
        : [...prev, userId]
    )
  }

  /**
   * 提交回收：按勾选顺序逐个回收（mock 端无事务，串行调用更稳妥）
   * 成功后关闭 Modal + 刷新统计/列表
   */
  async function onRevokeSubmit() {
    if (!revokeItem) return
    if (revokeTargets.length === 0) {
      message.warning('请先勾选要回收的使用者')
      return
    }
    setRevokeLoading(true)
    try {
      // 逐个回收：目标用户 ID 数组 map 成串行 Promise 链
      let successCount = 0
      for (const uid of revokeTargets) {
        try {
          await inviteApi.revoke({
            codeId: revokeItem.id,
            targetUserId: uid,
            kickUser
          })
          successCount++
        } catch (e: any) {
          message.error(`回收 ${uid} 失败：${e?.message || '未知错误'}`)
        }
      }
      if (successCount > 0) {
        message.success(`成功回收 ${successCount} 个名额`)
      }
      setRevokeVisible(false)
      await refreshAll()
    } finally {
      setRevokeLoading(false)
    }
  }

  // ================== 表格列定义 ==================

  /**
   * antd Table 列：
   *   邀请码 | 状态 | 使用进度 | 使用者 | 批次 | 备注 | 有效期至 | 创建时间 | 操作
   * 每一列都有中文详细注释说明渲染规则
   */
  const columns = useMemo(() => [
    // 列 1：邀请码（等宽字体，可点击复制）
    {
      title: '邀请码',
      dataIndex: 'code',
      key: 'code',
      width: 160,
      render: (_: any, record: InviteCodeItem) => (
        <Tooltip title="点击复制到剪贴板">
          <CodeCell onClick={() => copyOneCode(record.code)}>
            {record.code}
          </CodeCell>
        </Tooltip>
      )
    },
    // 列 2：状态（3 种基础状态 + 已过期叠加）
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (_: any, record: InviteCodeItem) => <StatusTags item={record} />
    },
    // 列 3：使用进度（Progress 组件，percent = usedCount/maxUses*100）
    {
      title: '使用进度',
      key: 'progress',
      width: 160,
      render: (_: any, record: InviteCodeItem) => {
        const percent = record.maxUses > 0
          ? Math.min(100, Math.round((record.usedCount / record.maxUses) * 100))
          : 0
        return (
          <div style={{ paddingRight: 8 }}>
            <Progress
              percent={percent}
              size="small"
              // 用满了 = success 绿色，否则主色紫色
              status={percent >= 100 ? 'success' : undefined}
              strokeColor={percent >= 100 ? undefined : '#6D4AFF'}
              format={() => `${record.usedCount}/${record.maxUses}`}
            />
          </div>
        )
      }
    },
    // 列 4：使用者（1 人/多人/空三种渲染策略）
    {
      title: '使用者',
      key: 'usedBy',
      width: 180,
      render: (_: any, record: InviteCodeItem) => <UsedByCell item={record} />
    },
    // 列 5：批次号（同一批发的码相同）
    {
      title: '批次',
      dataIndex: 'batch',
      key: 'batch',
      width: 160,
      render: (t: string) => t ? <Tag color="purple" style={{ fontFamily: 'monospace' }}>{t}</Tag> : <Text type="secondary">-</Text>
    },
    // 列 6：备注（长文本省略号截断 + Tooltip 看完整）
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (t: string) => t
        ? <Tooltip title={t}><span>{t}</span></Tooltip>
        : <Text type="secondary">-</Text>
    },
    // 列 7：有效期至（过期则红字显示）
    {
      title: '有效期至',
      dataIndex: 'expireAt',
      key: 'expireAt',
      width: 160,
      render: (t: string | null) => {
        if (!t) return <Text type="secondary">永不过期</Text>
        const d = new Date(t)
        const style: React.CSSProperties = d.getTime() < Date.now()
          ? { color: '#cf1322', fontWeight: 500 }
          : {}
        return <span style={style}>{d.toLocaleString()}</span>
      }
    },
    // 列 8：创建时间（展示用）
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (t: string) => t ? new Date(t).toLocaleString() : '-'
    },
    // 列 9：操作列（复制、禁用/启用、回收）
    {
      title: '操作',
      key: 'actions',
      width: 220,
      fixed: 'right' as const,
      render: (_: any, record: InviteCodeItem) => (
        <Space size={4} wrap>
          {/* 复制单个码 */}
          <Tooltip title="复制邀请码">
            <Button
              size="small"
              icon={<CopyOutlined />}
              onClick={() => copyOneCode(record.code)}
            />
          </Tooltip>

          {/* 启用 / 禁用 切换 */}
          {record.status === 'disabled' ? (
            <Tooltip title="重新启用该码">
              <Button
                size="small"
                icon={<PlayCircleOutlined />}
                type="primary"
                ghost
                onClick={() => handleEnable(record)}
              >
                启用
              </Button>
            </Tooltip>
          ) : (
            <Popconfirm
              title={`确认禁用邀请码 ${record.code}？`}
              description={record.usedCount > 0 ? '已核销的用户不会被踢出，只是该码不能再被新用户使用。' : undefined}
              onConfirm={() => handleDisable(record)}
              okText="确定禁用"
              cancelText="取消"
            >
              <Tooltip title="禁用：新用户无法再使用该码">
                <Button size="small" icon={<StopOutlined />} danger>
                  禁用
                </Button>
              </Tooltip>
            </Popconfirm>
          )}

          {/* 回收名额（有使用记录才可点） */}
          <Tooltip title={record.usedCount > 0 ? '回收名额 / 查看使用者' : '暂无使用记录'}>
            <Button
              size="small"
              icon={<SettingOutlined />}
              onClick={() => openRevokeModal(record)}
              disabled={record.usedCount === 0}
            >
              回收
            </Button>
          </Tooltip>
        </Space>
      )
    }
  ], [stats, list]) // eslint-disable-line react-hooks/exhaustive-deps

  // ================== 小字明细行（统计卡下方，显示 codeCount、verifiedUsers 等）==================

  /** 统计卡下方的小字明细 HTML 片段，写在 useMemo 里避免每次 render 重复拼接字符串 */
  const statsDetail = useMemo(() => {
    if (!stats) return null
    return (
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col xs={24}>
          <Text type="secondary" style={{ fontSize: 13 }}>
            已生成邀请码总数：
            <Text strong style={{ marginLeft: 4 }}>{stats.codeCount}</Text> 个
            <Text type="secondary">（</Text>
            未使用 <Text strong style={{ color: '#1677ff' }}>{stats.unusedCount}</Text>
            <Text type="secondary"> · </Text>
            已用满 <Text strong style={{ color: '#52c41a' }}>{stats.usedCount}</Text>
            <Text type="secondary"> · </Text>
            已禁用 <Text strong style={{ color: '#ff4d4f' }}>{stats.disabledCount}</Text>
            <Text type="secondary">）</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>
              已激活用户：<Text strong>{stats.verifiedUsers}</Text> 人
            </Text>
          </Text>
        </Col>
      </Row>
    )
  }, [stats])

  // ================== 渲染 ==================
  return (
    <div>
      {/* 页面大标题行：左侧标题 + 右侧可选 Mock 模式提示 Tag */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 24,
      }}>
        {/* 页面大标题，和 TaskManagement 风格保持一致 */}
        <h1 style={{ margin: 0 }}>邀请码管理</h1>

        {/* 当 inviteApi 走 mock（localStorage 持久化）时，右上角显示警示 Tag，
            防止管理员在真实发布环境中不小心配置错了环境变量，把数据存到本地丢了 */}
        {inviteApi.USE_MOCK && (
          <Tooltip title="当前为 Mock 模式：邀请码数据保存在浏览器 localStorage，刷新浏览器会清空。生产发布请在 .env.local 中设置 VITE_USE_INVITE_MOCK=false">
            <Tag color="warning" icon={<ExclamationCircleOutlined />} style={{ fontSize: 13, padding: '4px 10px', margin: 0 }}>
              🟡 Mock 模式 · 数据本地存储
            </Tag>
          </Tooltip>
        )}
      </div>

      {/* ============== 卡片 1：名额统计概览 ============== */}
      <StatsCard
        title={
          <Space size={8}>
            <GiftOutlined style={{ color: '#6D4AFF' }} />
            <span>内测名额概览</span>
            <Text type="secondary" style={{ fontSize: 12 }}>
              （首发内测总名额 {inviteApi.CONSTANTS.BETA_TOTAL_QUOTA}，后续可在 invite/config.js 中调整）
            </Text>
          </Space>
        }
        extra={
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={loadStats}
            loading={statsLoading}
          >
            刷新
          </Button>
        }
      >
        <Row gutter={16}>
          {/* 1.1 内测总名额 */}
          <Col xs={12} md={6}>
            <Statistic
              title="内测总名额"
              value={inviteApi.CONSTANTS.BETA_TOTAL_QUOTA}
              valueStyle={{ color: '#6D4AFF' }}
              loading={statsLoading}
            />
          </Col>
          {/* 1.2 已发放名额 */}
          <Col xs={12} md={6}>
            <Statistic
              title="已发放名额"
              value={stats?.issuedQuota ?? 0}
              valueStyle={{ color: '#1677ff' }}
              loading={statsLoading}
              suffix={stats ? <Text type="secondary" style={{ fontSize: 14, fontWeight: 400 }}>/ {inviteApi.CONSTANTS.BETA_TOTAL_QUOTA}</Text> : undefined}
            />
          </Col>
          {/* 1.3 已核销名额 */}
          <Col xs={12} md={6}>
            <Statistic
              title="已核销名额"
              value={stats?.usedQuota ?? 0}
              valueStyle={{ color: '#52c41a' }}
              loading={statsLoading}
            />
          </Col>
          {/* 1.4 剩余可发放 */}
          <Col xs={12} md={6}>
            <Statistic
              title="剩余可发放"
              value={stats?.remainQuota ?? 0}
              valueStyle={{ color: (stats?.remainQuota ?? 0) === 0 ? '#ff4d4f' : '#fa8c16' }}
              loading={statsLoading}
            />
          </Col>
        </Row>
        {statsDetail}
      </StatsCard>

      {/* ============== 卡片 2：操作工具栏 + 列表 ============== */}
      <StyledCard>
        {/* 2.1 工具栏 */}
        <Space wrap style={{ marginBottom: 16 }}>
          {/* 状态筛选下拉 */}
          <Select
            style={{ width: 140 }}
            placeholder="状态筛选"
            allowClear
            value={statusFilter || undefined}
            onChange={onStatusChange}
            options={[
              { label: '全部状态', value: '' },
              { label: '未使用', value: 'unused' },
              { label: '已用满', value: 'used' },
              { label: '已禁用', value: 'disabled' },
              { label: '已过期', value: 'expired' }
            ]}
          />
          {/* 搜索框：搜索邀请码/批次号/备注 */}
          <Input.Search
            placeholder="搜索邀请码 / 批次号 / 备注"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={(v) => { setKeyword(v); loadList(true) }}
            onChange={(e) => onKeywordChange(e.target.value)}
            value={keyword}
            style={{ width: 340 }}
          />
          {/* 生成邀请码按钮：主按钮，剩余名额为 0 时 disabled + 提示 */}
          <Tooltip title={stats && stats.remainQuota <= 0 ? '已无剩余名额，请先调整总名额或回收已有名额' : '批量生成邀请码'}>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={openGenModal}
              disabled={!!stats && stats.remainQuota <= 0}
            >
              生成邀请码
            </Button>
          </Tooltip>
          {/* 列表刷新按钮 */}
          <Button
            icon={<ReloadOutlined />}
            onClick={() => loadList()}
          >
            刷新列表
          </Button>
          {/* 下载全部 CSV：列表里有数据才显示为可点 */}
          <Button
            icon={<DownloadOutlined />}
            onClick={() => downloadCSV(list)}
            disabled={list.length === 0}
          >
            导出当前页 CSV
          </Button>
        </Space>

        {/* 2.2 列表 Table */}
        <Table<InviteCodeItem>
          columns={columns}
          dataSource={list}
          rowKey="id"
          loading={listLoading}
          bordered
          scroll={{ x: 1400 }}
          locale={{
            // 空状态：友好提示，带礼物图标
            // 注：antd 6.x TableLocale 使用 emptyText 而不是 empty 字段
            emptyText: (
              <Empty
                description={
                  <>
                    <Paragraph style={{ marginBottom: 4 }}>暂无邀请码数据</Paragraph>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openGenModal}>
                      生成第一批邀请码
                    </Button>
                  </>
                }
              />
            )
          }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showQuickJumper: true,
            showTotal: (t) => `共 ${t} 条邀请码`,
            position: ['bottomRight'],
            // 页码变更 → 刷列表
            onChange: (p, ps) => {
              setPage(p)
              setPageSize(ps)
              setTimeout(() => loadList(false), 0)
            }
          }}
        />
      </StyledCard>

      {/* ============== Modal 1：生成邀请码 ============== */}
      <Modal
        title={
          <Space>
            <GiftOutlined style={{ color: '#6D4AFF' }} />
            <span>批量生成邀请码</span>
            <Tag color="purple">内测总名额 {inviteApi.CONSTANTS.BETA_TOTAL_QUOTA}</Tag>
          </Space>
        }
        open={genVisible}
        onCancel={closeGenModal}
        width={760}
        // 生成结果区出现后，底部按钮不再显示"生成"（改为"关闭"），避免重复生成
        footer={genResult ? (
          <Button type="primary" onClick={closeGenModal}>
            完成
          </Button>
        ) : (
          <Space>
            <Button onClick={closeGenModal}>取消</Button>
            <Button
              type="primary"
              loading={genLoading}
              onClick={onGenSubmit}
            >
              生成
            </Button>
          </Space>
        )}
        destroyOnClose
      >
        {/* 结果展示前：表单 */}
        {!genResult ? (
          <Form
            form={genForm}
            layout="vertical"
            size="middle"
            initialValues={{
              count: 20,
              maxUses: 1,
              expireDays: 90,
              bindRole: ''
            }}
          >
            {/* 2 列栅格：左列数量/次数/有效期，右列批次/备注 */}
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="count"
                  label={
                    <Space>
                      生成数量
                      <Tooltip title="内测一期发放 20 个邀请码，一码一人，定向发放给早期用户">
                        <ExclamationCircleOutlined style={{ color: 'rgba(0,0,0,0.45)' }} />
                      </Tooltip>
                    </Space>
                  }
                  rules={[{ required: true, message: '请输入生成数量' }]}
                >
                  <InputNumber
                    min={1}
                    max={stats ? stats.remainQuota : 200}
                    style={{ width: '100%' }}
                    addonAfter={`剩余可发：${stats?.remainQuota ?? '—'} 个`}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="maxUses"
                  label={
                    <Space>
                      单码使用次数
                      <Tooltip title="1 = 一码一人（推荐）；>1 时一个码可以多个人用（如企业集体邀请）">
                        <ExclamationCircleOutlined style={{ color: 'rgba(0,0,0,0.45)' }} />
                      </Tooltip>
                    </Space>
                  }
                  rules={[{ required: true, message: '请输入使用次数' }]}
                >
                  <InputNumber min={1} max={200} style={{ width: '100%' }} addonAfter="人/码" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="batch" label="批次号">
                  <Input placeholder="如：beta-2026-08-15，便于后续筛选同一批发的码" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="expireDays"
                  label={
                    <Space>
                      有效期（天）
                      <Tooltip title="填 0 或留空表示永不过期（不推荐，邀请码应当有保质期）">
                        <ExclamationCircleOutlined style={{ color: 'rgba(0,0,0,0.45)' }} />
                      </Tooltip>
                    </Space>
                  }
                >
                  <InputNumber
                    min={0}
                    max={3650}
                    style={{ width: '100%' }}
                    addonAfter="天（0=永不过期）"
                  />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item name="note" label="备注">
                  <Input.TextArea
                    rows={2}
                    maxLength={200}
                    showCount
                    placeholder="如：首期定向邀请，分发给 XX、YY、ZZ 等 20 位朋友"
                  />
                </Form.Item>
              </Col>
            </Row>

            {/* 高级选项：绑定组织 / 绑定角色；默认折叠，点击展开 */}
            <CollapsePanel title={
              <Space>
                <SettingOutlined /> 高级选项（绑定组织 / 绑定角色）
              </Space>
            }>
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item name="orgId" label="绑定企业 ID（可选）">
                    <Input placeholder="核销后小程序端可跳过「选择企业」步骤" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="orgName" label="绑定企业名称（可选）">
                    <Input placeholder="仅展示，核销后显示在提示里" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="bindRole"
                    label={
                      <Space>
                        绑定角色（可选）
                        <Tooltip title="核销时直接把该用户设置成这个角色，定向邀请管理员用">
                          <ExclamationCircleOutlined style={{ color: 'rgba(0,0,0,0.45)' }} />
                        </Tooltip>
                      </Space>
                    }
                  >
                    <Select
                      options={[
                        { label: '不绑定（保持默认角色）', value: '' },
                        { label: '管理员 admin', value: 'admin' },
                        { label: '团队负责人 leader', value: 'leader' },
                        { label: '普通员工 employee', value: 'employee' }
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </CollapsePanel>
          </Form>
        ) : (
          /* 生成结果区：展示新码 + 复制全部 + 下载 CSV */
          <div>
            <Alert
              type="success"
              showIcon
              message={`🎉 成功生成 ${genResult.length} 个邀请码`}
              description={
                <span>
                  已从总名额中扣除 {genResult.reduce((s, c) => s + c.maxUses, 0)} 个名额。
                  请立即把邀请码分发给对应的朋友，分发完成后可关闭此窗口。
                </span>
              }
              style={{ marginBottom: 16 }}
            />

            {/* 操作按钮行 */}
            <Space style={{ marginBottom: 12 }} wrap>
              <Button
                type="primary"
                icon={<CopyOutlined />}
                onClick={copyAllGenCodes}
              >
                一键复制全部（每行一个）
              </Button>
              <Button
                icon={<DownloadOutlined />}
                onClick={() => downloadCSV(genResult)}
              >
                下载 CSV（Excel 可打开）
              </Button>
            </Space>

            {/* 生成结果小 Table */}
            <Table
              size="small"
              dataSource={genResult}
              rowKey="id"
              pagination={false}
              bordered
              columns={[
                {
                  title: '#',
                  key: 'idx',
                  width: 50,
                  render: (_: any, __: any, i: number) => i + 1
                },
                {
                  title: '邀请码',
                  dataIndex: 'code',
                  width: 150,
                  render: (c: string) => <CodeCell onClick={() => copyOneCode(c)}>{c}</CodeCell>
                },
                {
                  title: '每人可用',
                  dataIndex: 'maxUses',
                  width: 100,
                  render: (n: number) => `${n} 人`
                },
                {
                  title: '有效期至',
                  dataIndex: 'expireAt',
                  width: 180,
                  render: (t: string | null) => t ? new Date(t).toLocaleString() : '永不过期'
                },
                {
                  title: '操作',
                  key: 'act',
                  width: 90,
                  render: (_: any, r: InviteCodeItem) => (
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() => copyOneCode(r.code)}
                    >
                      复制
                    </Button>
                  )
                }
              ]}
            />
          </div>
        )}
      </Modal>

      {/* ============== Modal 2：回收名额 / 详情 ============== */}
      <Modal
        title={
          <Space>
            <SettingOutlined />
            <span>回收名额 / 邀请码详情</span>
            {revokeItem && (
              <Tag style={{ marginLeft: 8 }}>
                <CodeCell onClick={() => copyOneCode(revokeItem.code)}>
                  {revokeItem.code}
                </CodeCell>
              </Tag>
            )}
          </Space>
        }
        open={revokeVisible}
        onCancel={() => setRevokeVisible(false)}
        width={640}
        onOk={onRevokeSubmit}
        confirmLoading={revokeLoading}
        okText="确认回收"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        destroyOnClose
      >
        {revokeItem ? (
          <div>
            {/* 邀请码摘要：状态、使用进度、有效期 */}
            <Row gutter={12} style={{ marginBottom: 12 }}>
              <Col xs={8}>
                <Text type="secondary">状态：</Text>
                <StatusTags item={revokeItem} />
              </Col>
              <Col xs={8}>
                <Text type="secondary">使用：</Text>
                {revokeItem.usedCount} / {revokeItem.maxUses}
              </Col>
              <Col xs={8}>
                <Text type="secondary">有效期：</Text>
                {revokeItem.expireAt
                  ? new Date(revokeItem.expireAt).toLocaleDateString()
                  : '永不过期'}
              </Col>
            </Row>

            <Divider style={{ margin: '12px 0' }} />

            {/* 使用者列表：勾选要回收的人 */}
            <Title level={5} style={{ marginTop: 0 }}>
              使用者列表（勾选要回收名额的用户）
            </Title>
            {revokeItem.usedBy.length === 0 ? (
              <Empty description="暂无使用记录" style={{ padding: '24px 0' }} />
            ) : (
              <div
                style={{
                  border: '1px solid #f0f0f0',
                  borderRadius: 8,
                  padding: 8,
                  maxHeight: 280,
                  overflowY: 'auto'
                }}
              >
                {revokeItem.usedBy.map(u => (
                  <div
                    key={u.userId}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 6,
                      cursor: 'pointer',
                      backgroundColor: revokeTargets.includes(u.userId)
                        ? '#fff1f0'
                        : 'transparent'
                    }}
                    onClick={() => toggleRevokeTarget(u.userId)}
                  >
                    <Space size={12} align="center">
                      <Checkbox
                        checked={revokeTargets.includes(u.userId)}
                        onChange={() => toggleRevokeTarget(u.userId)}
                      />
                      <div style={{ flex: 1 }}>
                        <div>
                          <Text strong>{u.nickname || '匿名用户'}</Text>
                          <Text type="secondary" style={{ marginLeft: 12, fontSize: 12 }}>
                            userId: {u.userId.slice(0, 12)}...
                          </Text>
                        </div>
                        <div>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            核销时间：{new Date(u.usedAt).toLocaleString()}
                          </Text>
                        </div>
                      </div>
                    </Space>
                  </div>
                ))}
              </div>
            )}

            <Divider style={{ margin: '16px 0' }} />

            {/* 是否踢出用户：回收名额时是否把用户打回未激活 */}
            <div style={{ padding: '4px 0 12px' }}>
              <Checkbox
                checked={kickUser}
                onChange={(e) => setKickUser(e.target.checked)}
              >
                <span style={{ fontWeight: 500 }}>同时踢出用户</span>
                <Text type="secondary" style={{ marginLeft: 8 }}>
                  （下次进入小程序时该用户会被重新要求输入邀请码；不勾选则只回收名额，用户仍可正常使用）
                </Text>
              </Checkbox>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}

/**
 * CollapsePanel：一个轻量的可折叠面板，用在生成 Modal 的高级选项
 * 优点：比 antd 的 Collapse 更轻、样式更贴合 Form 场景
 */
function CollapsePanel(props: { title: React.ReactNode; children: React.ReactNode }) {
  // 是否展开状态
  const [open, setOpen] = useState(false)
  return (
    <div style={{ border: '1px dashed #e0d7ff', borderRadius: 8, padding: '4px 12px', marginTop: 8 }}>
      <div
        onClick={() => setOpen(!open)}
        style={{
          cursor: 'pointer',
          padding: '8px 0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: open ? '#6D4AFF' : 'rgba(0,0,0,0.65)'
        }}
      >
        <span>{props.title}</span>
        <span style={{ fontSize: 12 }}>{open ? '收起 ▲' : '展开 ▼'}</span>
      </div>
      {/* 展开才渲染 children，隐藏态不要占高度 */}
      {open && <div style={{ paddingBottom: 8 }}>{props.children}</div>}
    </div>
  )
}

export default InviteCodeManagement
