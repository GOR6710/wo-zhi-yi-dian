const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  let pageErr = null;
  page.on('pageerror', e => { pageErr = e.message; });
  let alertMsgs = [];
  page.on('dialog', async d => { alertMsgs.push(d.message()); await d.dismiss(); });

  await page.setViewport({ width: 1400, height: 900 });
  const filePath = 'C:\\Users\\华为\\Desktop\\我职\\demo\\我值一点-V1-demo-v10.html';
  await page.goto('file:///' + filePath.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 1500));

  // 1. 员工端默认
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_01_employee.png' });
  console.log('1. v10_01_employee.png saved');

  // 2. 切到企业端（点 nav-tab[data-view="enterprise"]）
  await page.click('button.nav-tab[data-view="enterprise"]');
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_02_dashboard.png' });
  console.log('2. v10_02_dashboard.png saved (数据总览)');

  // 3. 任务管理
  await page.click('button.dash-nav-item[data-dash-tab="tasks"]');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_03_tasks.png' });
  console.log('3. v10_03_tasks.png saved (任务管理)');

  // 4. 审批中心
  await page.click('button.dash-nav-item[data-dash-tab="approval"]');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_04_approval.png' });
  console.log('4. v10_04_approval.png saved (审批中心)');

  // 5. 排行榜
  await page.click('button.dash-nav-item[data-dash-tab="ranking"]');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_05_ranking.png' });
  console.log('5. v10_05_ranking.png saved (排行榜)');

  // 6. 回到数据总览，点 AI 建议
  await page.click('button.dash-nav-item[data-dash-tab="overview"]');
  await new Promise(r => setTimeout(r, 500));
  await page.click('button.dash-ai-btn');
  await new Promise(r => setTimeout(r, 500));
  console.log('6. AI 建议 alert:', alertMsgs[alertMsgs.length - 1] || 'NONE');

  // 7. 点一个审批通过
  await page.click('button.dash-nav-item[data-dash-tab="approval"]');
  await new Promise(r => setTimeout(r, 500));
  await page.click('.approval-actions .approval-btn.approve');
  await new Promise(r => setTimeout(r, 500));
  console.log('7. 审批 alert:', alertMsgs[alertMsgs.length - 1] || 'NONE');
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_06_after_approve.png' });
  console.log('   v10_06_after_approve.png saved');

  // 8. 切回员工端
  await page.click('button.nav-tab[data-view="employee"]');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'C:\\Users\\华为\\Desktop\\我职\\demo\\v10_07_employee_back.png' });
  console.log('8. v10_07_employee_back.png saved (切回员工端)');

  // DOM 验证
  const domCheck = await page.evaluate(() => {
    return {
      // 视图切换
      navTabs: document.querySelectorAll('.nav-tab').length,
      navTabDataView: Array.from(document.querySelectorAll('.nav-tab')).map(t => t.getAttribute('data-view')),
      // 企业端结构
      enterpriseVisible: getComputedStyle(document.getElementById('enterprise-dashboard')).display,
      dashNavItems: document.querySelectorAll('.dash-nav-item').length,
      dashNavDataTab: Array.from(document.querySelectorAll('.dash-nav-item')).map(t => t.getAttribute('data-dash-tab')),
      dashTabs: document.querySelectorAll('.dash-tab').length,
      kpiCards: document.querySelectorAll('.kpi-card').length,
      kpiValues: Array.from(document.querySelectorAll('.kpi-value')).map(e => e.textContent.trim().split('\n')[0]),
      kpiLabels: Array.from(document.querySelectorAll('.kpi-label')).map(e => e.textContent.trim().split('\n')[0]),
      chartCards: document.querySelectorAll('.chart-card').length,
      // 各 Tab 数据
      approvalItems: document.querySelectorAll('.approval-item').length,
      taskMgrCards: document.querySelectorAll('.task-mgr-card').length,
      podiumItems: document.querySelectorAll('.podium-item').length,
      rankingRows: document.querySelectorAll('.ranking-row').length,
      // 员工端仍可用
      phoneFrameVisible: getComputedStyle(document.querySelector('.phone-frame')).display,
      pillCount: document.querySelectorAll('.tab-filter .filter-pill').length
    };
  });
  console.log('=== DOM 验证 ===');
  console.log(JSON.stringify(domCheck, null, 2));
  console.log('=== pageErr ===');
  console.log(pageErr || 'NONE');
  console.log('=== 总 alert 数量 ===');
  console.log(alertMsgs.length);

  await browser.close();
})();
