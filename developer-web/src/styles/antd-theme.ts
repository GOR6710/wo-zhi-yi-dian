/**
 * antd-theme.ts — Ant Design v6 主题配置（开发者端 · 深蓝系）
 *
 * 功能概述：
 *   定义开发者端专属的 Ant Design 主题 tokens，供 App.tsx 中 ConfigProvider.theme 消费。
 *   主题色为深蓝 #2F54EB，与企业端紫色系 #6D4AFF 做品牌差异化区分。
 *
 * 结构说明：
 *   - token：全局设计 tokens（品牌色、功能色、文本色、字号、圆角、阴影等），所有 AntD 组件默认继承
 *   - components：按组件维度覆盖 tokens（Layout/Button/Card/Table/Input/Tabs 等个别组件的专项定制）
 *
 * 使用方式：
 *   在 App.tsx 中通过 <ConfigProvider theme={antdTheme}> 注入到整棵组件树。
 *   业务组件直接使用 AntD 默认组件即可，无需重复传颜色/圆角 props。
 */

import type { ThemeConfig } from 'antd'; // 导入 AntD 主题配置的 TypeScript 类型定义，用于 antdTheme 做类型推导与校验

/**
 * Ant Design 主题配置对象（开发者端 · 深蓝主题）
 *
 * 设计原则：
 *   - 主色：深蓝 #2F54EB（区别于企业端紫色系 #6D4AFF）
 *   - 页面背景：浅蓝灰 #F5F7FD（降低阅读疲劳）
 *   - 圆角：整体偏大（12~16px），营造现代感
 *   - 阴影：所有阴影均带主色 alpha 通道，统一品牌视觉调性
 *
 * 类型：ThemeConfig — AntD 官方主题配置类型，启用 IDE 补全与类型检查
 */
export const antdTheme: ThemeConfig = {
  // token：全局 tokens 定义区，所有组件默认继承这些值
  token: {
    // ============================================================
    // 品牌色（primary 系列，深蓝主题）
    // ============================================================
    colorPrimary: '#2F54EB',       // 主色：按钮、链接、选中态、边框高亮等最常用的品牌色
    colorPrimaryHover: '#4460F0',  // 主色悬停态：鼠标悬浮时的颜色（略亮于主色）
    colorPrimaryActive: '#1D39C4', // 主色激活态：按下点击时的颜色（略暗于主色）
    colorPrimaryBg: '#EEF3FF',     // 主色背景：弱提示态的背景（如选中行背景、Tag 浅底色）
    colorPrimaryBgHover: '#D6E0FF',// 主色背景悬停态（略深）
    colorPrimaryBorder: '#ADC0FF', // 主色边框（次一级高亮边框，如禁用态输入框聚焦）
    colorPrimaryBorderHover: '#7C9CFF', // 主色边框悬停态
    colorPrimaryText: '#2F54EB',   // 主色文字（如链接默认颜色）
    colorPrimaryTextHover: '#4460F0',  // 主色文字悬停态
    colorPrimaryTextActive: '#1D39C4', // 主色文字激活态

    // ============================================================
    // 功能色（语义化状态色，全端通用）
    // ============================================================
    colorSuccess: '#12B76A',  // 成功态：绿色（任务完成、健康分良好、签到成功）
    colorWarning: '#F79009',  // 警告态：橙色（续约预警、高休眠天数、待跟进提示）
    colorError: '#F04438',    // 错误态：红色（登录失败、Badge 未读计数、接口异常）
    colorInfo: '#2E90FA',     // 信息态：蓝色（中性提示、通知）

    // ============================================================
    // 文本色阶（四档递减，满足对比度要求）
    // ============================================================
    colorTextBase: '#16213E',       // 文本基准色（最深，正文字号默认前景色）
    colorText: '#16213E',           // 一级文本：标题、正文主内容
    colorTextSecondary: '#5C6B8A',  // 二级文本：副标题、说明文字
    colorTextTertiary: '#8592AD',   // 三级文本：辅助信息、占位符
    colorTextQuaternary: '#B4BDD4', // 四级文本：禁用态文字、最淡的说明

    // ============================================================
    // 背景与容器
    // ============================================================
    colorBgBase: '#F5F7FD',      // 全局背景基准色（页面底色）
    colorBgContainer: '#FFFFFF', // 容器背景：Card、Modal、Table 等白色前景容器
    colorBgElevated: '#FFFFFF',  // 悬浮容器背景：Dropdown、Tooltip、Popover 等高 z-index 层
    colorBgLayout: '#F5F7FD',    // 布局背景：Layout 组件的默认背景
    colorBgSpotlight: '#16213E', // 聚光灯背景：高亮强调的深色背景块

    // ============================================================
    // 边框与分割线
    // ============================================================
    colorBorder: '#D8E0F0',          // 主边框色（常规分割）
    colorBorderSecondary: '#E8EDF8', // 次级边框色（更淡的分割，如卡片内部分隔）
    colorSplit: '#E8EDF8',           // 分割线颜色（Divider / Menu 分隔）

    // ============================================================
    // 字体与字号
    // ============================================================
    fontFamily: "'Noto Sans SC', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", // 字体栈：优先无衬线中文字体，逐级回退
    fontSize: 14,               // 基准字号 14px，影响全局
    fontSizeHeading1: 36,       // H1 标题：大数字 Banner 的核心字号
    fontSizeHeading2: 28,       // H2 标题
    fontSizeHeading3: 22,       // H3 标题：页面主标题
    fontSizeHeading4: 18,       // H4 标题：模块标题
    fontSizeHeading5: 16,       // H5 标题：卡片小标题

    // ============================================================
    // 圆角（整体偏大，营造现代感）
    // ============================================================
    borderRadius: 12,    // 默认圆角 12px（按钮、输入框等基础控件）
    borderRadiusSM: 8,   // 小圆角 8px（小型控件、紧凑场景）
    borderRadiusLG: 16,  // 大圆角 16px（Card、Modal 等容器）
    borderRadiusXS: 4,   // 极小圆角 4px（特殊场景：Tag 装饰条等）

    // ============================================================
    // 控件尺寸（高度）
    // ============================================================
    controlHeight: 40,   // 默认控件高度 40px（Button/Input/Select 等）
    controlHeightSM: 32, // 小控件高度 32px（表格内的小按钮）
    controlHeightLG: 48, // 大控件高度 48px（登录页提交按钮、CTA 按钮）

    // ============================================================
    // 阴影（全部带主色 alpha，品牌感统一）
    // ============================================================
    boxShadow: '0 4px 8px -2px rgba(47,84,235,0.10)',            // 一级阴影：常规悬浮感（小卡片）
    boxShadowSecondary: '0 8px 24px -8px rgba(47,84,235,0.18)',  // 二级阴影：中等悬浮（弹出菜单）
    boxShadowTertiary: '0 16px 40px -12px rgba(47,84,235,0.24)', // 三级阴影：深度悬浮（Modal 大弹层）
  },
  // components：按组件名逐一覆盖 tokens，对个别组件做专项定制
  components: {
    // Layout 组件定制：顶部品牌栏高度与内边距
    Layout: {
      headerHeight: 64,          // Header 高度 64px（固定导航栏高度）
      headerPadding: '0 24px',   // Header 左右内边距各 24px
    },
    // Button 组件定制：圆角略大
    Button: {
      borderRadius: 12,    // 默认按钮圆角 12px
      borderRadiusSM: 8,   // 小按钮圆角 8px
      borderRadiusLG: 12,  // 大按钮圆角 12px（保持同默认的视觉一致）
    },
    // Card 组件定制：大圆角 + 淡阴影
    Card: {
      borderRadius: 16,               // 卡片大圆角 16px
      borderRadiusLG: 16,             // 大型卡片圆角同样 16px
      colorBgContainer: '#FFFFFF',    // 卡片背景纯白
      colorBorderSecondary: '#E8EDF8',// 卡片边框使用次级淡色
      boxShadow: '0 1px 2px rgba(47,84,235,0.06), 0 1px 1px rgba(47,84,235,0.04)', // 卡片柔和阴影（非常淡，保持布局清爽）
    },
    // Table 组件定制：表头浅蓝背景，主色高亮
    Table: {
      borderRadius: 16,        // 表格外层圆角 16px
      headerBg: '#EEF3FF',     // 表头背景：主色 50 级浅色（与主色呼应）
      headerColor: '#2F54EB',  // 表头文字：主色加粗
      headerBorderRadius: 0,   // 表头单独无圆角（由外层容器圆角兜底）
      rowHoverBg: '#F5F7FD',   // 行悬停背景：页面背景色（轻微高亮）
    },
    // Input 组件定制：聚焦主色
    Input: {
      borderRadius: 8,              // 输入框圆角 8px（略小于按钮，显得精致）
      activeBorderColor: '#2F54EB', // 激活态边框使用主色
      hoverBorderColor: '#7C9CFF',  // 悬停态边框使用主色浅色（更柔和的过渡）
    },
    // Tabs 组件定制：主色激活态
    Tabs: {
      colorBgContainer: '#FFFFFF',    // Tabs 背景白色
      itemActiveColor: '#2F54EB',     // Tab 激活文字色：主色
      itemHoverColor: '#4460F0',      // Tab 悬停文字色：主色悬停态
      itemSelectedColor: '#2F54EB',   // Tab 选中文字色：主色
      inkBarColor: '#2F54EB',         // Tab 底部指示条颜色：主色
    },
    // Badge 组件定制：未读计数配色
    Badge: {
      colorError: '#F04438',   // 错误/未读红色（Badge 默认角标色）
      colorWarning: '#F79009', // 警告橙色 Badge
    },
    // Tag 组件定制：药丸形圆角
    Tag: {
      borderRadius: 9999, // 使用极大圆角实现胶囊形状（等级徽章、tier 标签）
    },
    // Modal 组件定制：大圆角
    Modal: {
      borderRadius: 16, // 弹窗大圆角 16px，与 Card 视觉统一
    },
    // Progress 进度条定制：主色进度
    Progress: {
      defaultColor: '#2F54EB', // 进度条默认颜色：主色（行业分布进度条等）
    },
  },
};
