# 写一封信（our-letter）

一个两个人之间安静写信的私密小站：用邮箱登录，输入相同的数字暗号进入同一个聊天室，像寄信一样给对方留言。纯静态前端 + Supabase 后端，部署在 Vercel。

## 功能

- **账号**：邮箱 + 密码登录 / 注册（可开启邮箱确认）、忘记密码邮件重置、个人中心（头像、全局唯一用户名、修改绑定邮箱、退出登录）
- **聊天室**：4~20 位数字暗号作为房间号，信件按房间隔离；登录直接进首页，进入写信 / 信件 / 回收站时才选择聊天室；草稿按房间分别自动保存在本机
- **写信**：6 种信纸样式、多图上传、发送成功动画
- **信箱**：「我发出的 / 我收到的」筛选、每页 5 条分页、信件弹窗、存长图 PNG / 存 PDF
- **回收站**：软删除、恢复、彻底删除
- **门户首页**：进入站点先看今天与我们——问候与农历日期、写信/信件/回收站入口、今日一诗、今日小签、两地天气、第一封信日期与互通天数
- **其他**：暗黑模式、左上角三根横杠菜单（所有屏幕点击浮出侧边栏，含首页/写信/信件/回收站、当前房间、个人中心与主题切换）、生活角落（两地天气 + 今天吃什么）、每日一诗（结合节气/节日/农历与季节，未读时显示小红点）、每日运势小签（真实老黄历 + 每日一言，未看时显示小红点）

## 技术栈

- 原生 HTML / CSS / JavaScript（无构建步骤）
- [Supabase](https://supabase.com)：Auth（邮箱密码）、Postgres（`letters` 表）、Storage（`letter-images` 公开桶）
- CDN：`@supabase/supabase-js@2`、`lxgw-wenkai-webfont`、`html2canvas`、`jspdf`
- 部署：Vercel（静态站点），仓库 `Xie081/our-letter`

## 文件结构

| 文件 | 说明 |
|---|---|
| `index.html` | 门户首页（也承载登录/注册/重置密码/改邮箱入口，密码重置回调指向此页） |
| `write.html` | 写信页（信纸选择、图片上传、正文与草稿） |
| `letters.html` | 所有信件列表页 |
| `recycle.html` | 回收站页 |
| `app.js` | 全部业务逻辑（认证、首页、收发信、图片、分页、导出等，四页共用） |
| `shared.css` | 全局样式、主题变量、Toast、弹窗、卡片、底部导航 |
| `home-page.css` / `style.css` / `letter-page.css` / `recycle-page.css` | 各页面专属样式 |
| `favicon.svg` | 站点图标 |

## Supabase 后端配置

### 1. Auth → URL Configuration

- **Site URL**：`https://你的域名/`（生产环境）
- **Redirect URLs**：
  - `https://你的域名/**`
  - `http://localhost:3000/**`（本地开发）
  - 若用 Vercel preview 链接，另加 `https://*-<team-slug>.vercel.app/**`

### 2. Auth → Providers → Email

- 启用 Email 登录；按需开启 **Confirm email** 与 **Secure email change**
- 邮件模板：
  - **Reset Password（重置密码）**：使用 `{{ .Token }}` 展示 6 位数字验证码（推荐模板见下方「密码重置与改邮箱流程」），不要再让用户点邮件链接
  - **Confirm sign up / Confirm Email Change**：链接使用 `{{ .ConfirmationURL }}`
- 内置 SMTP 默认限制：**所有发邮件端点合计每小时 2 封**，且 `/auth/v1/recover` 有 60 秒冷却。需要更高频率时在 **Authentication → Emails → SMTP Settings** 配置自定义 SMTP，并关闭邮件服务的链接追踪

### 3. 数据库表 `public.letters`

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | uuid / bigint | 主键 |
| `sender` | text | 发件人邮箱（展示用） |
| `sender_id` | uuid → `auth.users(id)` | **身份标识**，用于区分「我发出的 / 对方寄来」，改邮箱不受影响 |
| `content` | text | 正文，图片以 `![img](url)` 形式内嵌 |
| `paper_style` | text | 信纸样式 class |
| `room_code` | text | 聊天室暗号 |
| `is_deleted` | boolean | 软删除标记 |
| `created_at` | timestamptz | 发送时间 |

如需在已有旧表上补 `sender_id`：

```sql
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE public.letters l
SET sender_id = u.id
FROM auth.users u
WHERE l.sender = u.email AND l.sender_id IS NULL;

CREATE INDEX IF NOT EXISTS letters_sender_id_idx ON public.letters(sender_id);
```

### 4. 数据库表 `public.profiles`（用户名 / 个人资料）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | uuid → `auth.users(id)` | 主键，与账号一一对应 |
| `username` | text | 全局唯一用户名（大小写不敏感），2~20 字，显示在个人中心和信件署名 |
| `avatar_url` | text | 自定义头像地址（可选，存于 `letter-images` 桶的 `avatars/` 目录；未设置时为白色圆形占位，更换/移除时自动删除旧图） |
| `city_name` | text | 生活角落「我的城市」，定位或手填后写入，供对方自动同步 |
| `city_lat` / `city_lon` | double precision | 城市经纬度，用于精确查询天气 |
| `updated_at` | timestamptz | 更新时间 |

完整建表 SQL（含 RLS、注册自动建资料行、已有账号补齐）：

```sql
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE,
  avatar_url text,
  city_name text,
  city_lat double precision,
  city_lon double precision,
  updated_at timestamptz DEFAULT now()
);

-- 已建过 profiles 表时，仅需补执行下面三条
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS city_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS city_lat double precision;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS city_lon double precision;

-- 大小写不敏感的唯一约束
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx
  ON public.profiles (lower(username)) WHERE username IS NOT NULL;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "登录后可查看资料" ON public.profiles;
CREATE POLICY "登录后可查看资料" ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "仅可创建自己资料" ON public.profiles;
CREATE POLICY "仅可创建自己资料" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "仅可修改自己资料" ON public.profiles;
CREATE POLICY "仅可修改自己资料" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (new.id) ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.profiles (id)
SELECT id FROM auth.users ON CONFLICT (id) DO NOTHING;
```

### 5. Storage

- 公开 bucket：`letter-images`，用于存放信件配图及 `paper/*.png` 信纸纹理

### 6. RLS

当前 `letters` 表使用一条「登录后可读写」策略（ALL / public），即任何已登录用户可读写全部信件，房间隔离仅由前端查询条件保证，适合两人自用。若需更严格隔离，应补充基于 `room_code` 与 `sender_id` 的策略。`profiles` 表则允许所有登录用户读取公开资料（用户名、头像、城市），仅本人可创建/修改自己的资料行。

### 7. 数据库表 `public.garden`（共同小盆栽，需执行）

```sql
CREATE TABLE IF NOT EXISTS public.garden (
  room_code text PRIMARY KEY,
  plant_type text NOT NULL DEFAULT 'pothos',
  planted_at timestamptz NOT NULL DEFAULT now(),
  water_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.garden ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'garden' AND policyname = 'garden_read') THEN
    CREATE POLICY "garden_read" ON public.garden FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'garden' AND policyname = 'garden_write') THEN
    CREATE POLICY "garden_write" ON public.garden FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
```

### 8. 数据库表 `public.notes`（感受此刻，需执行）

```sql
CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_shared boolean NOT NULL DEFAULT false,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 已建过表的只需执行这一行：
-- ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS notes_room_idx ON public.notes(room_code);
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notes' AND policyname = 'notes_read') THEN
    CREATE POLICY "notes_read" ON public.notes FOR SELECT TO authenticated
      USING (user_id = auth.uid() OR is_shared = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notes' AND policyname = 'notes_insert') THEN
    CREATE POLICY "notes_insert" ON public.notes FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notes' AND policyname = 'notes_update') THEN
    CREATE POLICY "notes_update" ON public.notes FOR UPDATE TO authenticated
      USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notes' AND policyname = 'notes_delete') THEN
    CREATE POLICY "notes_delete" ON public.notes FOR DELETE TO authenticated
      USING (user_id = auth.uid());
  END IF;
END $$;
```

## 本地运行与部署

由于使用 ES 模块外的普通脚本，可用任意静态服务器打开（不要直接双击 `file://`，否则 `location.origin` 为 `null`，邮件重置链接无法工作）：

```bash
# 任选一种
npx serve .
python -m http.server 3000
```

访问 `http://localhost:3000/index.html`，并把该地址加入 Supabase 的 Redirect URLs。

推送到 `main` 分支后 Vercel 自动部署；前端配置在 `app.js` 顶部的 `SUPABASE_URL` / `SUPABASE_ANON_KEY`（anon key 可公开）。

## 密码重置与改邮箱流程

1. 登录页点「忘记密码？」→ 输入注册邮箱 → `auth.resetPasswordForEmail()` 发送邮件，页面直接切到验证码重置表单
2. 在邮件里看到 6 位验证码，填入验证码 + 新密码 → `auth.verifyOtp({ email, token, type: "recovery" })` 验证通过后 `auth.updateUser({ password })` 更新密码，随后退出登录回到登录页；可点「重新发送验证码」（60 秒冷却）
3. **Supabase 后台设置**：Authentication → Emails → Templates → **Reset Password**，把邮件正文改成验证码形式，例如：

   ```html
   <h2>重置密码</h2>
   <p>你正在重置 <strong>{{ .Email }}</strong> 的密码，验证码是：</p>
   <p style="font-size:28px; letter-spacing:6px; font-weight:bold;">{{ .Token }}</p>
   <p>验证码 1 小时内有效，请勿告诉他人。若不是你本人操作，忽略这封邮件即可。</p>
   ```

   这样邮箱安全扫描不会「提前点链接」导致验证码失效。旧版链接模板（`{{ .ConfirmationURL }}`）也仍兼容：隐式流程 `#access_token`、`?code=`、`?token_hash=&type=recovery` 会分别由 SDK / `exchangeCodeForSession()` / `verifyOtp()` 处理并拉起新密码表单。
4. 登录后点左上角三根横杠 → 顶部用户区查看头像/用户名/邮箱或进入个人中心；进入写信等页面后侧边栏可切换聊天室（首页不显示房间区），底部可切换暗黑模式；个人中心支持设置用户名、上传/更换/移除头像、修改绑定邮箱、退出登录；改邮箱调用 `auth.updateUser({ email })`，开启 Secure email change 时需新旧邮箱都点确认链接才生效

## 门户首页

`index.html` 是登录进入后的门户首页（`loadHome()`），**无需先选聊天室**，打开站点根路径即可看到：

- 时段问候 + 农历日期 + 当天节气/节日
- 主入口「给 TA 写一封信」→ `write.html`（进入写信页时才提示输入数字暗号选择聊天室），以及「所有信件」「回收站」入口卡
- 「今日一诗」「今日小签」预览卡，点击展开对应弹窗
- 两地天气一行，点击展开「🧺 生活角落」
- 底部「我写了 / 我收到」两项统计：按当前账号统计未删除信件中自己寄出与收到的封数（跨房间，以「我」为主）
- 年末（12 月 / 1 月）显示「✨ 我的年度报告」提示条

## 信件列表

`letters.html` 支持按「我发出的 / 我收到的」和年份组合筛选：

- 年份选项按本机时区从房间内未删除信件的 `created_at` 自动统计，降序展示「全部年份」及有信的每一年（跨年后自动出现新的一年）；年份列表按房间缓存在本机并后台刷新，不阻塞信件首屏加载
- 「全部年份」下，信件按年份插入分隔标题；选中某一年时只显示该年信件（以本机时区的 1 月 1 日 0:00 到下一年 1 月 1 日 0:00 为界）
- 切换年份会重置到第 1 页；分页仍在当前筛选条件下生效
- 图片滚动优化：新上传的信件图片会在前端压缩（最长边 1600px、JPEG 0.85）；列表与弹窗的缩略图通过 Canvas 生成 144px 小图并缓存在内存，滚动接近时才加载（`IntersectionObserver`），点开大图仍用原图；离屏卡片使用 `content-visibility: auto` 跳过绘制。历史已上传的大图首次查看仍需下载一次原图，之后会复用缩略图缓存

## 一起玩的小角落

- **📖 我的年度报告**：仅在 12 月和 1 月出现——首页显示「✨ 2026 我的年度报告已生成 · 点开看看」提示条，且每个账号每年首次进入时自动弹出一次，其他月份不显示常驻入口。以「我」为主，按本机时区统计该年度**自己写下的未删除信件**（跨房间），做成逐页翻阅盘点（共 6 页，点「下一页」依次展开，也支持点圆点、键盘左右键与手机左右滑动）：封面年度写下封数与称号 → 关于数量（写下的信、写信天数、深夜写信、最长连写）→ 关于时间（最晚 / 最早提笔、写得最多的一天、最长的一段沉默）→ 关于字句（最常出现的词、最长一封信与摘录）→ 关于月份（12 个月柱状图、写得最忙的月份、首末封日期）→ 结尾寄语；顶部可切换上一年 / 下一年回看。基于现有 `letters` 表，无需新表。
- **🌱 小盆栽**：选聊天室后可从首页或侧边栏挑一盆一起养（小绿萝、仙人掌、四叶草、向日葵、小樱花），每人每天可浇一次水，按累计浇水天数从发芽长到开花；状态保存在 `public.garden`，按房间共享。未执行建表 SQL 时自动退回本设备保存。
- **✨ 感受此刻（心情手账）**：点「✨ 感受此刻」先进入心情选择页（仿情绪小怪兽）：浅色花瓣底上 7 只彩色小怪兽轻轻晃动，鼠标悬停时该只浮起显色、其余变灰；选今天的心情——躁 / 轻 / 痛 / 燃 / 空 / 漠 / 暖（7 种，各有专属小怪兽与配色），选中后背景才温柔转绿，点「下一步」再写卡片；可加标题、配图、补写以前的日期，卡片按「心情箱子」收纳（每种心情有默认箱子，也可自建「读书笔记」「旅行记录」等纸箱），支持搜索、编辑、切换可见性与删除。默认「🔒 只给自己看」，也可单条切换「💌 也给 TA 看」，对方只能看到你共享出去的卡片，且「💬 给过去的自己留言」仅本人可见。点「📖 我的本子」可按月装订成册：一页对应一天，同一天记下的多张卡片按写入时间排成中轴时间轴，卡片左右交错排列（时间 + 小动物圆点居中），像书一样左右翻页、换封面颜色、满 8 张解锁「已装订成册」标记，并可导出 PDF。卡片扩展信息（风格 / 纸箱 / 日期 / 配图 / 留言）保存在 `public.notes.meta`，已建表的用户只需补执行 `ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;`；未执行时仍可记纯文字卡片，未建表时退回本设备保存。

## 生活角落

侧边栏底部「🧺 生活角落」，两个与信件无关的生活小工具：

- **两地天气**：双方各自在「我的城市」点「📍 定位」设一次（浏览器 Geolocation + BigDataCloud 反向地理编码 `api.bigdatacloud.net`，需 HTTPS 与位置权限），也可手动输入；城市写入 `profiles.city_name / city_lat / city_lon`，对方打开生活角落时自动同步显示，弹窗开着时每 20 秒自动同步一次，也可点「刷新同步」。若对方尚未定位，可先手动填一个临时城市，对方定位后会被云端值覆盖。天气通过 Open-Meteo（`geocoding-api.open-meteo.com`、`api.open-meteo.com`，免密钥、支持 CORS）获取温度、体感、天气描述与当日最高/最低温，结果缓存 30 分钟。对方识别优先取当前房间信件里的另一位发件人，找不到时退回资料表里的另一个账号。
- **今天吃什么**：内置 24 项候选菜单，可自行增删或恢复默认，点击「帮我选一个」带滚动动画随机决定；菜单保存在本设备 `localStorage`，不跨设备同步。

## 每日一诗

侧边栏底部「📜 每日一诗」，未读时显示小红点；按当天日期选出应景的一首，两人同一天读到同一首，像共同翻了一页日历。

- **匹配优先级**：公历节日（元旦、情人节、儿童节、教师节、国庆节等）＞ 农历节日（春节、元宵、端午、七夕、中秋、重阳、腊八、小年、除夕，含大小月与闰月计算）＞ 24 节气（小寒至冬至，按天文公式计算具体日期）＞ 春夏秋冬四季应景诗。
- **诗词库**：24 节气各 2 首（48 首）、21 个节日共 28 首、四季日常 40 首，含标题、朝代作者与诗句，纯前端离线可用；日期行以「冬月十五」这类传统农历写法展示。
- **再读一首**：先轮换当日主题的其他备选，再尝试联网「今日诗词」`https://v2.jinrishici.com/`（免密钥、支持 CORS，token 缓存在 `localStorage`），失败则回退同季诗库。

## 每日运势小签

侧边栏底部「🎋 今日小签」，未翻过时显示小红点；每天按日期 + 用户稳定生成，只看自己的，不显示对方。

- **联网数据**（免密钥、支持 CORS，按天缓存在 `localStorage`，失败自动回退本地题库）：
  - 老黄历 `https://api.tiax.cn/almanac/`：农历、干支、五行纳音、真实宜忌
  - 每日一言 `https://dddn.net/api.php?action=today`：中英对照每日一句
  - 「再抽一句」：`https://dddn.net/api.php?action=history&limit=30`，失败时回退 `https://v1.hitokoto.cn/` 或本地签文
- **本地生成**：签位、幸运色、幸运数字按日期与用户 ID 做确定性伪随机，断网也能翻签。

## 常见问题

- **邮件链接报 `otp_expired` / 验证码无效**：按上面「密码重置与改邮箱流程」把 Reset Password 模板改成只显示 `{{ .Token }}` 验证码，即可避免邮箱安全扫描或 SMTP 链接追踪提前消费一次性链接；若仍在用旧链接模板，需重新发一封邮件并只点一次，同时把 `no-reply@<项目ref>.mail.supabase.com` 加入白名单、关闭链接追踪。
- **提示 `Email rate limit exceeded`**：内置 SMTP 每小时 2 封，需等待或配置自定义 SMTP。
- **点击忘记密码没反应 / 没收到邮件**：`resetPasswordForEmail` 对未注册邮箱会静默成功不发送；确认邮箱已注册且已确认。
- **发信报 `column "sender_id" does not exist`**：先在 Supabase SQL Editor 执行上面的 `sender_id` 迁移 SQL。
- **设置用户名报 `relation "public.profiles" does not exist`**：先执行上面的 `profiles` 建表 SQL。
- **定位城市提示「云端同步失败」**：`profiles` 表尚未加 `city_name / city_lat / city_lon` 三列，执行 README 中对应的 `ALTER TABLE` 语句即可。
