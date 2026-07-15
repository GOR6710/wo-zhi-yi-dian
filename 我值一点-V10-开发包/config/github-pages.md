# GitHub Pages 部署指南

## 1. 创建 GitHub 仓库

```bash
# 初始化本地仓库
cd 我值一点-V10-开发包
git init
git add .
git commit -m "V10 release: 员工端 + 企业端 Dashboard"
```

## 2. 推送到 GitHub

1. 在 GitHub 创建新仓库 `wozhi-yidian`（或任意名）
2. 添加远程地址并推送：

```bash
git remote add origin https://github.com/你的用户名/wozhi-yidian.git
git branch -M main
git push -u origin main
```

## 3. 启用 GitHub Pages

1. 进入仓库 → **Settings** → **Pages**
2. **Source** 选择 `main` 分支
3. **Folder** 选择 `/ (root)` 或 `/src`（如果想让 index.html 在根目录）
4. 点击 **Save**
5. 几分钟后访问：`https://你的用户名.github.io/wozhi-yidian/`

## 4. 自定义域名（可选）

1. 在 `docs/` 目录新建 `CNAME` 文件
2. 写入你的域名，例如 `demo.wozhiyidian.com`
3. 在域名 DNS 添加 CNAME 记录指向 `你的用户名.github.io`

## 5. 自动部署（推荐）

添加 `.github/workflows/deploy.yml`：

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Deploy
        uses: peaceiris/actions-gh-pages@v3
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          publish_dir: ./src
```

---

## 🇨🇳 国内访问加速

GitHub Pages 在国内访问较慢，建议改用：

- **Vercel**（[vercel.com](https://vercel.com)）- 国内访问快，自动 HTTPS
- **Netlify**（[netlify.com](https://netlify.com)）- 同样快速
- **腾讯云静态网站托管** - 国内最快
- **阿里云 OSS + CDN** - 国内企业首选
- **Coding Pages**（[coding.net](https://coding.net)）- 腾讯旗下，国内访问稳定

详细配置见 `vercel.json` 和 `netlify.toml`。
