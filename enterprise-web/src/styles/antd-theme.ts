import type { ThemeConfig } from 'antd';

/**
 * Ant Design 主题配置
 * 将 wozhi-yidian-purple 设计系统 token 映射到 Ant Design v6 主题变量
 */
export const antdTheme: ThemeConfig = {
  token: {
    // 品牌色
    colorPrimary: '#6D4AFF',
    colorPrimaryHover: '#7A57FF',
    colorPrimaryActive: '#5A36E0',
    colorPrimaryBg: '#F1ECFF',
    colorPrimaryBgHover: '#E4DAFF',
    colorPrimaryBorder: '#CDB9FF',
    colorPrimaryBorderHover: '#B095FF',
    colorPrimaryText: '#6D4AFF',
    colorPrimaryTextHover: '#7A57FF',
    colorPrimaryTextActive: '#5A36E0',

    // 功能色
    colorSuccess: '#12B76A',
    colorWarning: '#F79009',
    colorError: '#F04438',
    colorInfo: '#2E90FA',

    // 文本与背景
    colorTextBase: '#1E1A2E',
    colorText: '#1E1A2E',
    colorTextSecondary: '#7E6FA0',
    colorTextTertiary: '#9E8FBA',
    colorTextQuaternary: '#BFB5D8',
    colorBgBase: '#F6F4FC',
    colorBgContainer: '#FFFFFF',
    colorBgElevated: '#FFFFFF',
    colorBgLayout: '#F6F4FC',
    colorBgSpotlight: '#1E1A2E',

    // 边框与分割
    colorBorder: '#D9D2EA',
    colorBorderSecondary: '#ECE8F6',
    colorSplit: '#ECE8F6',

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
    boxShadow: '0 4px 8px -2px rgba(109,74,255,0.10)',
    boxShadowSecondary: '0 8px 24px -8px rgba(109,74,255,0.18)',
    boxShadowTertiary: '0 16px 40px -12px rgba(109,74,255,0.24)',
  },
  components: {
    Layout: {
      headerHeight: 64,
      headerPadding: '0 24px',
      siderBg: '#1E1A2E',
      triggerBg: '#2A2540',
      triggerColor: '#BFB5D8',
    },
    Menu: {
      darkItemBg: 'transparent',
      darkItemColor: '#BFB5D8',
      darkItemHoverColor: '#FFFFFF',
      darkItemHoverBg: 'rgba(109,74,255,0.15)',
      darkItemSelectedBg: 'rgba(109,74,255,0.2)',
      darkItemSelectedColor: '#FFFFFF',
      itemBorderRadius: 8,
      itemMarginBlock: 4,
      itemMarginInline: 8,
    },
    Button: {
      borderRadius: 12,
      borderRadiusSM: 8,
      borderRadiusLG: 12,
      primaryShadow: '0 4px 12px rgba(249,115,22,0.25)',
    },
    Card: {
      borderRadius: 16,
      borderRadiusLG: 16,
      colorBgContainer: '#FFFFFF',
      colorBorderSecondary: '#ECE8F6',
      boxShadow: '0 1px 2px rgba(109,74,255,0.06), 0 1px 1px rgba(109,74,255,0.04)',
      boxShadowTertiary: '0 8px 24px -8px rgba(109,74,255,0.18)',
    },
    Table: {
      borderRadius: 16,
      headerBg: '#F1ECFF',
      headerColor: '#6D4AFF',
      headerBorderRadius: 0,
      rowHoverBg: '#F6F4FC',
    },
    Input: {
      borderRadius: 8,
      colorBgContainer: '#ECE8F6',
      colorBorder: '#D9D2EA',
      activeBorderColor: '#6D4AFF',
      hoverBorderColor: '#B095FF',
    },
    Select: {
      borderRadius: 8,
      colorBgContainer: '#ECE8F6',
      colorBorder: '#D9D2EA',
    },
    Tabs: {
      colorBgContainer: '#FFFFFF',
      itemActiveColor: '#6D4AFF',
      itemHoverColor: '#7A57FF',
      itemSelectedColor: '#6D4AFF',
      inkBarColor: '#6D4AFF',
    },
    Badge: {
      colorError: '#F04438',
      colorWarning: '#F79009',
    },
    Avatar: {},
    Tag: {
      borderRadius: 9999,
    },
    Modal: {
      borderRadius: 16,
      boxShadow: '0 16px 40px -12px rgba(109,74,255,0.24)',
    },
    Progress: {
      defaultColor: '#6D4AFF',
      colorSuccess: '#12B76A',
      colorWarning: '#F79009',
      colorError: '#F04438',
    },
    Statistic: {
      colorTextDescription: 'rgba(255,255,255,0.85)',
    },
  },
};
