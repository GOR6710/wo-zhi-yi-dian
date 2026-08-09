import type { ThemeConfig } from 'antd';

/**
 * Ant Design 主题配置（开发者端 · 深蓝主题）
 * 与企业端紫色系 (#6D4AFF) 区分，主色 #2F54EB
 */
export const antdTheme: ThemeConfig = {
  token: {
    // 品牌色
    colorPrimary: '#2F54EB',
    colorPrimaryHover: '#4460F0',
    colorPrimaryActive: '#1D39C4',
    colorPrimaryBg: '#EEF3FF',
    colorPrimaryBgHover: '#D6E0FF',
    colorPrimaryBorder: '#ADC0FF',
    colorPrimaryBorderHover: '#7C9CFF',
    colorPrimaryText: '#2F54EB',
    colorPrimaryTextHover: '#4460F0',
    colorPrimaryTextActive: '#1D39C4',

    // 功能色
    colorSuccess: '#12B76A',
    colorWarning: '#F79009',
    colorError: '#F04438',
    colorInfo: '#2E90FA',

    // 文本与背景
    colorTextBase: '#16213E',
    colorText: '#16213E',
    colorTextSecondary: '#5C6B8A',
    colorTextTertiary: '#8592AD',
    colorTextQuaternary: '#B4BDD4',
    colorBgBase: '#F5F7FD',
    colorBgContainer: '#FFFFFF',
    colorBgElevated: '#FFFFFF',
    colorBgLayout: '#F5F7FD',
    colorBgSpotlight: '#16213E',

    // 边框与分割
    colorBorder: '#D8E0F0',
    colorBorderSecondary: '#E8EDF8',
    colorSplit: '#E8EDF8',

    // 字体
    fontFamily: "'Noto Sans SC', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: 14,
    fontSizeHeading1: 36,
    fontSizeHeading2: 28,
    fontSizeHeading3: 22,
    fontSizeHeading4: 18,
    fontSizeHeading5: 16,

    // 圆角
    borderRadius: 12,
    borderRadiusSM: 8,
    borderRadiusLG: 16,
    borderRadiusXS: 4,

    // 尺寸
    controlHeight: 40,
    controlHeightSM: 32,
    controlHeightLG: 48,

    // 阴影
    boxShadow: '0 4px 8px -2px rgba(47,84,235,0.10)',
    boxShadowSecondary: '0 8px 24px -8px rgba(47,84,235,0.18)',
    boxShadowTertiary: '0 16px 40px -12px rgba(47,84,235,0.24)',
  },
  components: {
    Layout: {
      headerHeight: 64,
      headerPadding: '0 24px',
    },
    Button: {
      borderRadius: 12,
      borderRadiusSM: 8,
      borderRadiusLG: 12,
    },
    Card: {
      borderRadius: 16,
      borderRadiusLG: 16,
      colorBgContainer: '#FFFFFF',
      colorBorderSecondary: '#E8EDF8',
      boxShadow: '0 1px 2px rgba(47,84,235,0.06), 0 1px 1px rgba(47,84,235,0.04)',
    },
    Table: {
      borderRadius: 16,
      headerBg: '#EEF3FF',
      headerColor: '#2F54EB',
      headerBorderRadius: 0,
      rowHoverBg: '#F5F7FD',
    },
    Input: {
      borderRadius: 8,
      activeBorderColor: '#2F54EB',
      hoverBorderColor: '#7C9CFF',
    },
    Tabs: {
      colorBgContainer: '#FFFFFF',
      itemActiveColor: '#2F54EB',
      itemHoverColor: '#4460F0',
      itemSelectedColor: '#2F54EB',
      inkBarColor: '#2F54EB',
    },
    Badge: {
      colorError: '#F04438',
      colorWarning: '#F79009',
    },
    Tag: {
      borderRadius: 9999,
    },
    Modal: {
      borderRadius: 16,
    },
    Progress: {
      defaultColor: '#2F54EB',
    },
  },
};
