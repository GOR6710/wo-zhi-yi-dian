import React from 'react';
import { Button, Result, Typography } from 'antd';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * 全局错误边界。
 *
 * 上线前的版本没有这一层：任何一个组件渲染时抛错（比如后端某个字段是 undefined，
 * 代码里直接 .toLocaleString()），整个页面会直接白屏，用户完全不知道发生了什么。
 * 有了它至少能看到提示并自行恢复。
 */
class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || '未知错误' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] 页面渲染异常:', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  handleBackHome = () => {
    this.setState({ hasError: false, message: '' });
    window.location.hash = '#/dashboard';
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <Result
        status="error"
        title="页面出错了"
        subTitle="该页面在渲染时遇到问题，可以尝试刷新。如果反复出现，请把下方错误信息发给技术同学。"
        extra={[
          <Button type="primary" key="reload" onClick={this.handleReload}>
            刷新页面
          </Button>,
          <Button key="home" onClick={this.handleBackHome}>
            返回首页
          </Button>,
        ]}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, wordBreak: 'break-all' }}>
          {this.state.message}
        </Typography.Paragraph>
      </Result>
    );
  }
}

export default ErrorBoundary;
