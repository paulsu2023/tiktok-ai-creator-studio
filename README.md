
# TikTok AI Creator Studio

一款基于 **Google Gemini AI** 的短视频创作工具，支持产品分析、分镜脚本生成和高质量首帧图输出。

## ✨ 功能特点

- 🎬 AI 智能分析产品，生成爆款 TikTok 分镜脚本
- 🖼️ 使用 Gemini 图像生成模型（Banana/Banana Pro）生成首帧图
- 🔑 **支持用户自定义 Google API Key**（浏览器本地存储，不上传服务器）
- 📹 支持参考视频上传，自动匹配分镜节奏
- 🌍 支持部署到 Vercel

## 🚀 快速部署到 Vercel

### 方式一：一键部署（推荐）
1. 将代码推送到 GitHub
2. 访问 [vercel.com](https://vercel.com) 导入仓库
3. 无需设置任何环境变量（用户在页面上自行输入 API Key）
4. 点击 Deploy

### 方式二：预设 API Key（适合自用）
在 Vercel 控制台设置环境变量：
```
VITE_GEMINI_API_KEY=你的GoogleAPIKey
```

## 🔑 获取 Google API Key

访问 [Google AI Studio](https://aistudio.google.com/app/apikey) 免费获取。

## 💻 本地开发

```bash
npm install
npm run dev
```

如需本地使用固定 API Key，创建 `.env.local`：
```
VITE_GEMINI_API_KEY=你的GoogleAPIKey
```

## 🏗️ 技术栈

- **框架**: React 18 + TypeScript + Vite 5
- **样式**: Tailwind CSS 3
- **AI**: Google Gemini (@google/genai)
- **图标**: Lucide React
- **路由**: React Router v6
