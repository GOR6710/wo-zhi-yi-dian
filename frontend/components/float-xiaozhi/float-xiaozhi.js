const features = require('../../config/features')

Component({
  /**
   * 组件属性
   */
  properties: {
    // 待机状态图片
    defaultImage: {
      type: String,
      value: '/images/xiaozhi-float-side.webp'
    },
    // 打招呼状态图片（正面）
    greetingImage: {
      type: String,
      value: '/images/xiaozhi-tripo-v2-render.webp'
    },
    // 问候语
    greetingText: {
      type: String,
      value: '嗨，我是小值！'
    },
    // 提示语
    teaserText: {
      type: String,
      value: 'AI小值功能即将上线'
    },
    // 初始距右侧距离（rpx）
    right: {
      type: Number,
      value: 16
    },
    // 初始距底部距离（rpx）
    bottom: {
      type: Number,
      value: 160
    }
  },

  /**
   * 组件内部数据
   */
  data: {
    visible: false,
    isGreeting: false,
    isDragging: false,
    moved: false,
    positionStyle: '',
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    windowWidth: 375,
    windowHeight: 812,
    widgetSize: 192
  },

  /**
   * 生命周期
   */
  lifetimes: {
    attached() {
      // 优先用新版 API（无废弃警告）；老基础库降级到 getSystemInfoSync
      const sys = (typeof wx.getWindowInfo === 'function') ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const winW = sys.windowWidth || sys.screenWidth;
      const winH = sys.windowHeight || sys.screenHeight;
      // rpx 换算比例：1rpx = windowWidth / 750 px
      const rpxRatio = winW / 750;
      this.rpxRatio = rpxRatio;
      // 功能开关：开发者在 frontend/config/features.js 改 SHOW_FLOAT_XIAOZHI 即可显隐
      this.setData({
        visible: !!features.SHOW_FLOAT_XIAOZHI,
        windowWidth: winW,
        windowHeight: winH,
        widgetSize: 192 * rpxRatio,
        positionStyle: `right:${this.properties.right}rpx; bottom:${this.properties.bottom}rpx;`
      });
    }
  },

  /**
   * 组件方法
   */
  methods: {
    // 切换打招呼状态
    setGreeting(active) {
      this.setData({
        isGreeting: active
      });
    },

    // 开始触摸
    onTouchStart(e) {
      if (this.data.isGreeting) return;
      const touch = e.touches[0];
      this.setData({
        isDragging: true,
        moved: false,
        startX: touch.clientX,
        startY: touch.clientY,
        originX: this.currentX !== undefined ? this.currentX : this.data.windowWidth - this.data.widgetSize - this.properties.right * this.rpxRatio,
        originY: this.currentY !== undefined ? this.currentY : this.data.windowHeight - this.data.widgetSize - this.properties.bottom * this.rpxRatio
      });
    },

    // 拖动中
    onTouchMove(e) {
      if (!this.data.isDragging) return;
      const touch = e.touches[0];
      const dx = touch.clientX - this.data.startX;
      const dy = touch.clientY - this.data.startY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > 5) {
        this.setData({ moved: true });
      }

      let nextX = this.data.originX + dx;
      let nextY = this.data.originY + dy;
      nextX = Math.max(0, Math.min(nextX, this.data.windowWidth - this.data.widgetSize));
      nextY = Math.max(0, Math.min(nextY, this.data.windowHeight - this.data.widgetSize));

      this.currentX = nextX;
      this.currentY = nextY;

      this.setData({
        positionStyle: `left:${nextX}px; top:${nextY}px; right:auto; bottom:auto;`
      });
    },

    // 结束触摸
    onTouchEnd(e) {
      if (!this.data.isDragging) return;
      this.setData({ isDragging: false });
      if (!this.data.moved) {
        // 点击未拖动，触发打招呼
        this.setGreeting(true);
      }
    },

    // 点击事件（兼容轻触）
    onTap(e) {
      if (this.data.moved || this.data.isDragging) return;
      if (!this.data.isGreeting) {
        this.setGreeting(true);
      }
    },

    // 关闭云朵
    onCloseTap(e) {
      e.stopPropagation && e.stopPropagation();
      this.setGreeting(false);
      // 关闭后重置为默认右下角位置
      this.currentX = undefined;
      this.currentY = undefined;
      this.setData({
        positionStyle: `right:${this.properties.right}rpx; bottom:${this.properties.bottom}rpx;`
      });
    },

    // 点击遮罩关闭
    onBackdropTap(e) {
      this.setGreeting(false);
      this.currentX = undefined;
      this.currentY = undefined;
      this.setData({
        positionStyle: `right:${this.properties.right}rpx; bottom:${this.properties.bottom}rpx;`
      });
    },

    // 阻止云朵冒泡
    onCloudTap(e) {
      e.stopPropagation && e.stopPropagation();
    }
  }
});
