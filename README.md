# 简记 · 跨端记事本（PWA）

零框架、零构建的轻量记事本：**手机可像 APP 一样装到桌面，电脑双击 HTML 就能用，用手机号登录后任意设备自动云同步**，支持标签、板块分类与颜色标记、置顶、搜索、日历视图、放大查看日程、提前提醒、离线编辑和定时提醒。

---

## 一、文件清单

```
notepad-pwa/
├── index.html              页面结构（唯一入口，双击即可打开）
├── style.css               样式：手机竖屏优先 + 宽屏双栏 + 深浅色自适应
├── script.js               全部逻辑；顶部 CONFIG 是唯一需要改的地方
├── manifest.json           PWA 清单（图标、全屏、桌面快捷方式）
├── service-worker.js       离线缓存 + 后台通知 + 通知点击唤起
├── icons/                  图标：192 / 512 / maskable 512 / apple-touch 180 / 1024
├── render.yaml             Render 一键部署配置（可选）
└── supabase/
    ├── schema.sql          建表 SQL（必需，2 分钟）
    ├── push-reminders.sql  每分钟推送任务（可选，用于真·后台通知）
    └── functions/push-reminders/index.ts  推送函数源码（可选）
```

---

## 二、3 步跑起来

### 第 1 步：Supabase 建表

1. 打开 <https://supabase.com> → 新建项目（免费版即可，区域建议选 Singapore / Tokyo）
2. 左侧 **SQL Editor** → **New query** → 把 [`supabase/schema.sql`](supabase/schema.sql) 全文粘贴 → **Run**
3. 复制两个值（Supabase 改过版，下面按 2026 新版界面写；旧版在第 4 点给了对照）：
   - **Project URL**：左侧栏拉到底 → **Project Settings**（齿轮）→ **Data API** → 顶部的 **Project URL**，形如 `https://abcdefghijk.supabase.co`
     （旧版界面：**Settings → API → Project URL**）
   - **公开密钥**：**Project Settings → API Keys**，二选一即可：
     - 新版 **Publishable key**，形如 `sb_publishable_xxxxxxxx`
     - 旧版：切到 **Legacy API keys** 标签 → **anon public**，形如 `eyJhbGciOi...`
     ⚠️ **不要**复制 **secret key / service_role key**（那是管理密钥，只能留在服务端，绝不放进前端）

### 第 2 步：填写配置（只改这一处）

打开 [script.js](script.js)，最顶部 `CONFIG` 里替换前两项：

```js
var CONFIG = {
  // 【必填 1】Supabase 项目地址，结尾不要带 /
  SUPABASE_URL: 'https://abcdefghijk.supabase.co',

  // 【必填 2】公开密钥：新版 publishable 或旧版 anon，填哪个都行
  SUPABASE_ANON_KEY: 'sb_publishable_xxxxxxxx',   // 或 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....'
  ...
};
```

> 其余字段都有默认值，不用动。表名默认 `notes`，与 `schema.sql` 完全对应。

### 第 3 步：进入应用时登录（首次即注册）

1. 手机、电脑打开应用 → **先看到登录页**，输入 **手机号** 和 **密码**（≥6 位）→ **登录 / 注册**
2. 登录后即为「常态登录」：账号会记住，下次打开自动进入并自动同步，无需再登录
3. 同一手机号 + 密码在任意设备登录，数据会自动互相同步

**账号即密钥**：同一手机号 = 同一个账号（`user_key` 取手机号的 SHA-256，用于隔离不同用户）；密码经 PBKDF2(SHA-256, 120000 次) 派生出 AES 密钥，云端只保存密文，服务端也看不到你的笔记内容。**忘记密码会导致历史云端数据无法解密，请记牢或用密码管理器保存。**

> 说明：本项目是纯静态 PWA（无后端服务器），无法发送短信验证码，因此不校验手机号真实性——手机号仅作为账号标识，密码才是真正的加密密钥。「注册」与「登录」是同一个动作：首次使用某手机号登录即完成注册。登录页底部有「暂不登录，先以本地模式使用」，可跳过登录仅在本机使用；之后点设置里的「登录 / 注册」可再打开登录页。

---

## 三、本地预览

```bash
cd notepad-pwa
python3 -m http.server 8080      # 然后浏览器打开 http://localhost:8080
```

> 之所以推荐用 `http://` 而不是双击 `index.html`：
> `file://` 下浏览器禁止注册 Service Worker（离线缓存不可用）、不允许申请通知权限（提醒只会变成页面内提示）。记事、搜索、标签等本地功能在 `file://` 下完全正常。

---

## 四、部署到 Render（免费，自带 https）

部署后拿到 `https://xxx.onrender.com`，手机和电脑都访问这个地址即可（PWA 安装、通知都要求 https）。

**方式 A：GitHub + Render 蓝图（推荐）**

1. 新建一个 GitHub 仓库，把 `notepad-pwa` 目录里的**所有文件**推到仓库根目录
2. 打开 <https://dashboard.render.com> → **New +** → **Blueprint** → 选择该仓库 → Render 会自动读取 [render.yaml](render.yaml)
3. 点 **Apply**，等待 1 分钟左右，得到 `https://jianji-notepad.onrender.com`

**方式 B：手动建静态站点**

1. **New +** → **Static Site** → 连接 GitHub 仓库
2. 配置：
   - **Build Command**：留空
   - **Publish Directory**：`.`（如果仓库里还有上一层目录，就填 `notepad-pwa`）
3. **Create Static Site**

**方式 C：不用 Git**：把整个 `notepad-pwa` 目录打包上传到任意静态托管（Vercel / Netlify / Cloudflare Pages / 自建 Nginx）效果相同，只要是 **https** 且根目录能访问 `index.html` 与 `service-worker.js` 即可。

> 更新代码后：改完文件重新推送，并把 [service-worker.js](service-worker.js) 里的 `CACHE_VERSION` 加一（如 `jianji-v2`），手机端才会拉到新版本。

---

## 五、vivo 手机（OriginOS）添加到桌面

**前置条件**：用 https 地址访问（第四步的 Render 域名），不要用 `file://`。

1. **vivo 自带浏览器**：打开网址 → 右下角菜单「≡」→ **添加到桌面** → 确认
   **Chrome**：打开网址 → 右上角「⋮」→ **添加到主屏幕** → 安装
2. 桌面出现「简记笔记」图标，点开即为**全屏无地址栏**的独立应用（`display: standalone`）
3. 允许通知：首次设置提醒时会弹窗请求，选择**允许**；
   若误点了拒绝：**设置 → 应用与权限 → 权限管理 → 浏览器 → 通知 → 允许**，再回应用里点「开启通知权限」
4. 建议在 **设置 → 电池** 里把浏览器/该应用设为「**允许后台运行**」（OriginOS 省电策略较激进），锁屏提醒更稳定

> 卸载/重建图标：桌面长按图标 → 移除；重新从浏览器菜单添加即可，云端数据不受影响。

---

## 六、Windows 电脑使用

- **要完整功能（同步 + 桌面通知）**：Chrome 打开 Render 的 https 地址 → 地址栏右侧「安装」图标 → 安装，之后从开始菜单直接启动，行为与桌面软件一致
- **只要本地记事**：把整个 `notepad-pwa` 文件夹拷到电脑，双击 [index.html](index.html) 即可读写、搜索、打标签（数据存在浏览器本地）

---

## 七、板块分类 · 置顶 · 日历放大

- **板块分类与颜色**：编辑器里给每条笔记选一个板块（工作 / 生活 / 学习 / 重要 / 其他），每个板块一种颜色。列表卡片左侧显示对应色条与板块标签，日历上的小圆点也按板块着色，一眼区分不同事项。
- **板块筛选**：列表上方会出现板块筛选条（只显示已有笔记的板块，带数量），点一下只看该板块，再点取消。
- **置顶**：编辑器右上角的图钉按钮可把重要笔记置顶，列表里置顶项排在最前并带图钉标记。
- **日历放大查看日程**：日历视图点选某天后，点「放大查看」打开当日日程大字面板，清楚看到每条的时间（大字）、板块、提前量与正文，还能直接在该日新建日程。
- **提前提醒**：编辑器「提前」下拉可选准时 / 提前 5·10·15·30 分钟 / 1·2 小时 / 1 天，实际提醒时刻 = 事项时间 − 提前量，下方会实时提示「将于 xx 提醒」。

---

## 八、提醒与通知说明

| 场景 | 前台提醒（默认） | 开启后台推送后 |
| --- | --- | --- |
| 应用正打开（任意端） | ✅ 到点弹出系统通知 | ✅ |
| 手机浏览器在后台 | ⚠️ 系统可能冻结页面，通知会延迟到下次回到前台 | ✅ 准时，锁屏可见 |
| 应用完全关闭 | ❌ | ✅ 准时，锁屏可见 |

**前台提醒**由 `script.js` 内的定时器驱动（每 15 秒检查一次），无需任何额外配置，部署好就能用：
- 到点调用系统通知 API（Service Worker `showNotification`），Windows 出现在右下角通知中心，Android 出现在下拉通知栏 / 锁屏
- 未授权通知时自动降级为应用内提示条
- 超过 12 小时才打开应用的历史提醒会被静默标记，避免一次弹出一堆通知

### 可选：开启真·后台推送（应用没打开也能收到锁屏通知）

需要 4 个小步骤，都在免费额度内：

1. **生成 VAPID 密钥**（任意装了 Node 的机器执行一次）：
   ```bash
   npx web-push generate-vapid-keys
   ```
   得到 `Public Key` 与 `Private Key`。
2. **部署推送函数**：
   ```bash
   npm i -g supabase
   supabase login
   supabase link --project-ref <你的项目ID>
   supabase functions deploy push-reminders --no-verify-jwt
   supabase secrets set VAPID_PUBLIC_KEY=xxx VAPID_PRIVATE_KEY=xxx VAPID_SUBJECT=mailto:you@example.com
   ```
   （函数源码见 [supabase/functions/push-reminders/index.ts](supabase/functions/push-reminders/index.ts)）
3. **建立每分钟的定时任务**：把 [supabase/push-reminders.sql](supabase/push-reminders.sql) 里的 `<项目ID>`、`<SERVICE_ROLE_KEY>`（Settings → API → service_role，**不要**写进前端代码）替换后，在 SQL Editor 执行一次。
4. **前端开启**：把第 1 步的 Public Key 填进 [script.js](script.js) 的 `VAPID_PUBLIC_KEY`，重新部署；然后在手机/电脑的「设置 → 后台推送」打开开关。

---

## 九、常见问题

| 现象 | 原因与处理 |
| --- | --- |
| 状态栏一直「未配置 Supabase」 | `CONFIG.SUPABASE_URL` 没改，或结尾多了 `/`，或 anon key 不完整 |
| 点同步提示 `Supabase 404` | 表没建：`schema.sql` 没有执行成功 |
| 点同步提示 `Supabase 401/403` | anon key 写错，或 RLS 策略没建（重跑 `schema.sql`） |
| 提示「有云端笔记无法解密」 | 登录密码不对（或曾用其它密码/同步码加密），用正确密码登录即可 |
| 手机不弹提醒 | ①没给浏览器通知权限 ②vivo 省电策略冻结了浏览器 → 见第五步第 3、4 点，或开启后台推送 |
| 添加桌面后图标是浏览器 logo | 用 `http(s)` 访问且同目录能取到 `manifest.json` 与 `icons/`；图标在根路径下才会被识别 |
| 改完代码手机没更新 | 把 `service-worker.js` 里的 `CACHE_VERSION` 加一，或在系统设置里清一下该站点数据 |
| 电脑 `file://` 打不开同步 | 浏览器对本地文件的跨域/通知有限制，部署到 https 或本地起 `http.server` |

---

## 十、数据与安全

- **端到端加密**：正文用「登录密码 + 手机号」经 PBKDF2(SHA-256, 120000 次) 派生出 AES-GCM 密钥加密后再上云；`user_key` 取手机号的 SHA-256，用于隔离不同用户的数据。Supabase 上存的是 `base64(iv).base64(密文)`，服务端与 anon key 都无法解出内容。
- **明文字段**：为支持后台定时推送，`remind_at`（提醒时间）与 `remind_title`（标题前 60 字）以明文存储；如果你不接受这一点，不开后台推送即可（其余内容仍是密文）。
- **anon key 暴露**：`anon public key` 本来就设计为可公开，前端里出现它是正常的；请**不要**把 `service_role` key 写进前端。
- **离线优先**：所有笔记先写浏览器本地存储（localStorage），断网可正常编辑，联网后自动合并上传；冲突按「最后修改时间较新者胜出」处理，删除操作通过墓碑标记同步到各端。
- **备份**：设置面板「导出备份」可随时导出 JSON，换设备/清缓存前建议导一份。
