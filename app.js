// ==============================================
// 配置
// ==============================================
const SUPABASE_URL = "https://jihygwuxpgvukruiqvqg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_IRdpgnmzz2W6AeEj9R-1ug_ZvAlJQLE";

// 更新通知：每次发布新版本只需改 version 和 items，所有用户打开网站会自动弹一次
const UPDATE_NOTICE = {
  version: "2026-12-24",
  title: "这里悄悄长大了一点 ✿",
  items: [
    { icon: "🪪", title: "有了自己的小名片", desc: "可以起一个全世界独一份的名字，再挑张合眼缘的头像，个人页终于像自己啦。" },
    { icon: "🔮", title: "每天来抽一支小签", desc: "联网运势配上每日一诗，还有「冬月十五」这样的农历，每天都有一点小仪式感。" },
    { icon: "🌤️", title: "两座城市的天色", desc: "一键定位，看看彼此那边的天气；纠结今天吃什么时，就把选择题交给它。" },
    { icon: "📅", title: "信件按年份排好队", desc: "想回看哪一年就翻哪一年，相伴的日子也从第一封信那天开始轻轻数起。" },
    { icon: "🌱", title: "一起养一盆小植物", desc: "挑一盆合眼缘的，记得常来浇浇水，看它慢慢长大。" },
    { icon: "🎞️", title: "年末才冒头的小册子", desc: "只有 12 月和 1 月才出现，一页一页慢慢翻，主角只有「我」自己，全是好玩的小盘点。" },
    { icon: "✨", title: "感受此刻", desc: "原来的随手记换了个名字，挑一只今天的心情，把这一刻装进小箱子、收进本子；不想给 TA 看就悄悄藏好。" },
    { icon: "📓", title: "会翻页的本子", desc: "像真笔记本一样一页页翻过去；同一天记了好几笔，就沿着中间的时间轴左右错开着排。" },
    { icon: "🎨", title: "7 只心情小怪兽", desc: "躁、轻、痛、燃、空、漠、暖，从原图一只只请回来；鼠标点到谁，谁就亮着颜色浮起来，其它小伙伴退成灰灰的。" },
    { icon: "🔑", title: "忘密码也不慌", desc: "邮箱收一封 6 位验证码，安安心心换个新密码。" }
  ]
};
const UPDATE_NOTICE_KEY = "update_notice_seen_version";

const client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 从重置密码邮件跳回时 URL 里带 type=recovery。
// 必须在 SDK 异步清理 URL 之前同步取到，所以放在脚本顶层。
let isRecovering = /(?:^|[#&?])type=recovery(?:&|=|$)/.test(location.hash + "&" + location.search);

// Supabase 校验邮件链接失败时会在 hash 里带回 error_code（如 otp_expired）
const authLinkErrorParams = new URLSearchParams(location.hash.replace(/^#/, ""));
const authLinkErrorCode = authLinkErrorParams.get("error_code");
const hasAuthLinkError = !!authLinkErrorCode;

// 验证码重置状态（默认走邮件链接兼容模式；点「忘记密码？」后切成验证码模式）
let resetEmail = "";
let resetMode = "link";
let resendTimer = null;

// 以 SDK 的 PASSWORD_RECOVERY 事件为准：恢复会话真正建立成功时才拉起重置表单
client.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    if (isRecovering && resetMode === "code") return;
    isRecovering = true;
    showResetPasswordUI("link");
  }
});

// 用户资料与用户名缓存（user_id -> username）
let currentUserId = null;
let currentProfile = null;
const usernameCache = new Map();

let selectedImages = [];
let imageObjectUrls = [];
let selectedPaper = "paper-white";
let filterType = "other";
let selectedYear = "all";
let allLetterData = [];
const PAGE_SIZE = 5;
let lettersPage = 1;
let lettersTotal = 0;
let recyclePage = 1;
let recycleTotal = 0;

// 当前聊天室（房间暗号），保存在本机
const ROOM_KEY = "letterRoom";
let currentRoom = (localStorage.getItem(ROOM_KEY) || "").trim();

// ======================
// 工具函数
// ======================
function getCurrentPage() {
  const path = location.pathname;
  if (path.endsWith("letters.html")) return "letters";
  if (path.endsWith("recycle.html")) return "recycle";
  if (path.endsWith("write.html")) return "write";
  return "home";
}

// ======================
// 通用 UI：轻提示 / 确认框 / 转义 / 空状态
// ======================
function showToast(message, type) {
  let container = document.querySelector(".toast-container");
  if (!container) {
    container = document.createElement("div");
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = "toast" + (type ? " toast-" + type : "");
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 300);
  }, type === "error" ? 5000 : 2600);
}

function showConfirm(message) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "confirm-overlay";

    const box = document.createElement("div");
    box.className = "confirm-box";

    const text = document.createElement("p");
    text.textContent = message;

    const actions = document.createElement("div");
    actions.className = "confirm-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.className = "confirm-cancel";
    cancelBtn.textContent = "取消";

    const okBtn = document.createElement("button");
    okBtn.className = "confirm-ok";
    okBtn.textContent = "确定";

    const close = (result) => {
      overlay.remove();
      resolve(result);
    };
    cancelBtn.addEventListener("click", () => close(false));
    okBtn.addEventListener("click", () => close(true));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close(false);
    });

    actions.append(cancelBtn, okBtn);
    box.append(text, actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  });
}

// 更新通知：同一版本只在用户本机显示一次，等其它弹窗关掉后再出现
let updateNoticeRetries = 0;
function showUpdateNoticeIfNeeded() {
  if (isRecovering || !currentUserId) return;
  let seen = "";
  try { seen = localStorage.getItem(UPDATE_NOTICE_KEY) || ""; } catch (_) {}
  if (seen === UPDATE_NOTICE.version) return;
  updateNoticeRetries = 0;

  const show = () => {
    if (document.querySelector(".update-notice-overlay")) return;
    if (document.querySelector(".profile-overlay") || document.querySelector(".confirm-overlay")) {
      if (updateNoticeRetries++ < 20) setTimeout(show, 500);
      return;
    }
    const overlay = document.createElement("div");
    overlay.className = "update-notice-overlay";
    overlay.innerHTML = `
      <div class="update-notice-card" role="dialog" aria-modal="true" aria-label="更新通知">
        <button type="button" class="update-notice-close" aria-label="关闭">×</button>
        <div class="update-notice-badge">NEW · ${escapeHtml(UPDATE_NOTICE.version)}</div>
        <h2 class="update-notice-title">${escapeHtml(UPDATE_NOTICE.title)}</h2>
        <ul class="update-notice-list">
          ${UPDATE_NOTICE.items.map(it => `
            <li class="update-notice-item">
              <span class="update-notice-icon">${escapeHtml(it.icon)}</span>
              <div class="update-notice-text">
                <strong>${escapeHtml(it.title)}</strong>
                <p>${escapeHtml(it.desc)}</p>
              </div>
            </li>`).join("")}
        </ul>
        <button type="button" class="update-notice-ok">知道啦</button>
      </div>`;
    const dismiss = () => {
      try { localStorage.setItem(UPDATE_NOTICE_KEY, UPDATE_NOTICE.version); } catch (_) {}
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (e) => { if (e.key === "Escape") dismiss(); };
    overlay.querySelector(".update-notice-close").addEventListener("click", dismiss);
    overlay.querySelector(".update-notice-ok").addEventListener("click", dismiss);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) dismiss(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("is-visible"));
  };
  setTimeout(show, 450);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function renderEmptyState(container, icon, text) {
  const empty = document.createElement("div");
  empty.className = "empty-state";

  const iconEl = document.createElement("div");
  iconEl.className = "empty-icon";
  iconEl.textContent = icon;

  const textEl = document.createElement("p");
  textEl.textContent = text;

  empty.append(iconEl, textEl);
  container.appendChild(empty);
}

// 发送成功时的信纸飞走 + 火漆印章动画
function playSendAnimation() {
  const wrap = document.createElement("div");
  wrap.className = "send-anim";
  wrap.innerHTML = '<div class="send-paper"></div><div class="send-seal">♥</div><div class="send-done">已寄出</div>';
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1700);
}

function updateBottomNav() {
  const page = getCurrentPage();
  document.querySelectorAll(".bottom-nav-item").forEach(item => {
    item.classList.toggle("active", item.dataset.page === page);
  });
}

// ======================
// 草稿自动保存 + 自动长高
// ======================
// 草稿按房间分开存，换房间不会串内容
function draftKey() {
  return "letterDraft:" + (currentRoom || "none");
}

function loadDraft() {
  if (!contentTxt) return;
  contentTxt.value = localStorage.getItem(draftKey()) || "";
}

const contentTxt = document.getElementById("content");
if (contentTxt) {
  loadDraft();

  contentTxt.addEventListener("input", () => {
    localStorage.setItem(draftKey(), contentTxt.value);
  });
}

// ======================
// 图片上传
// ======================
const imageInput = document.getElementById("imageInput");
const imagePreview = document.getElementById("imagePreview");

function renderImagePreview() {
  if (!imagePreview) return;

  imageObjectUrls.forEach(url => URL.revokeObjectURL(url));
  imageObjectUrls = [];
  imagePreview.innerHTML = "";

  selectedImages.forEach((file, index) => {
    const url = URL.createObjectURL(file);
    imageObjectUrls.push(url);

    const item = document.createElement("div");
    item.className = "thumb";

    const img = document.createElement("img");
    img.src = url;
    img.alt = file.name;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "thumb-remove";
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      selectedImages.splice(index, 1);
      renderImagePreview();
    });

    item.append(img, removeBtn);
    imagePreview.appendChild(item);
  });
}

function clearSelectedImages() {
  selectedImages = [];
  renderImagePreview();
  if (imageInput) imageInput.value = "";
}

if (imageInput && imagePreview) {
  document.querySelector(".upload-area button")?.addEventListener("click", () => {
    imageInput.click();
  });

  imageInput.addEventListener("change", (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    selectedImages = files;
    renderImagePreview();
  });
}

// 压缩信件图片：最长边限制 1600px，避免原图（手机动辄几 MB）拖慢列表滚动
function compressLetterImage(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("请选择图片文件"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("图片解析失败"));
      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("图片处理失败")), "image/jpeg", 0.85);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadImage(file) {
  let blob;
  try {
    blob = await compressLetterImage(file);
  } catch (e) {
    showToast(e.message || "图片处理失败", "error");
    return null;
  }
  const fileName = Date.now() + "-" + file.name.replace(/\.[^.]+$/, "") + ".jpg";
  const { data, error } = await client.storage
    .from("letter-images")
    .upload(fileName, blob, { contentType: "image/jpeg", cacheControl: "86400" });

  if (error) {
    showToast("上传失败：" + error.message, "error");
    return null;
  }
  const { data: { publicUrl } } = client.storage.from("letter-images").getPublicUrl(fileName);
  return publicUrl;
}

// 缩略图内存缓存：把大图缩小到 144px 再给列表/弹窗显示，滚动时不再反复解码原图
const thumbUrlCache = new Map();
const thumbPending = new Map();
function getThumbUrl(src) {
  if (!src) return Promise.resolve("");
  if (thumbUrlCache.has(src)) return Promise.resolve(thumbUrlCache.get(src));
  if (thumbPending.has(src)) return thumbPending.get(src);
  const p = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 144;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        canvas.getContext("2d").drawImage(
          img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side,
          0, 0, size, size
        );
        const url = canvas.toDataURL("image/jpeg", 0.72);
        thumbUrlCache.set(src, url);
        resolve(url);
      } catch (_) {
        // 跨域画布受限时直接回退原图
        thumbUrlCache.set(src, src);
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
  thumbPending.set(src, p);
  return p;
}

// 滚动接近卡片时才生成缩略图，避免一次性下载并解码所有原图
function bindLazyThumb(el, src) {
  el.decoding = "async";
  const load = () => getThumbUrl(src).then(url => {
    if (el.isConnected && url) el.src = url;
  });
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        io.disconnect();
        load();
      }
    }, { rootMargin: "300px" });
    io.observe(el);
  } else {
    load();
  }
}

// 渲染头像：默认白色圆形占位，设置了自定义头像时显示图片
function renderAvatar(el, url) {
  if (!el) return;
  el.textContent = "";
  if (url) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    el.appendChild(img);
  }
}

// 从头像公开链接中取出 storage 路径，用于删除旧头像
function avatarStoragePath(url) {
  if (!url) return "";
  const marker = "/letter-images/";
  const idx = url.indexOf(marker);
  return idx === -1 ? "" : decodeURIComponent(url.slice(idx + marker.length).split("?")[0]);
}

async function removeAvatarFile(url) {
  const path = avatarStoragePath(url);
  if (!path) return;
  const { error } = await client.storage.from("letter-images").remove([path]);
  if (error) console.warn("删除旧头像失败:", error);
}

// 居中裁剪并压缩头像，减少上传体积
function compressAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("请选择图片文件"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("图片解析失败"));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("图片处理失败")), "image/jpeg", 0.85);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ======================
// 信纸预览切换
// ======================
const paperPicker = document.getElementById("paperPicker");

function selectPaper(cls) {
  selectedPaper = cls;
  if (paperPicker) {
    paperPicker.querySelectorAll(".paper-swatch").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.paper === cls);
    });
  }
  previewPaper(cls);
}

function previewPaper(cls) {
  if (!contentTxt) return;
  contentTxt.className = "";
  contentTxt.classList.add(cls);
}

if (paperPicker) {
  paperPicker.querySelectorAll(".paper-swatch").forEach(btn => {
    btn.addEventListener("click", () => selectPaper(btn.dataset.paper));
  });
  selectPaper(selectedPaper);
}

// ======================
// 暗黑模式
// ======================
(function initDarkMode() {
  const toggle = document.getElementById("darkToggle");
  if (!toggle) return;

  function syncThemeColor(isDark) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isDark ? "#1a1a2e" : "#f0eadd");
  }

  const isDark = localStorage.getItem("darkMode") === "true";
  if (isDark) {
    document.body.classList.add("dark-mode");
    toggle.textContent = "☀️";
  }
  syncThemeColor(isDark);

  toggle.addEventListener("click", () => {
    const nowDark = document.body.classList.toggle("dark-mode");
    toggle.textContent = nowDark ? "☀️" : "🌙";
    localStorage.setItem("darkMode", nowDark);
    syncThemeColor(nowDark);
    updateSidebar();
  });
})();

// ======================
// 图片大图查看
// ======================
function openImageViewer(src) {
  const viewer = document.createElement("div");
  viewer.className = "image-viewer";
  viewer.innerHTML = '<img src="' + src + '" alt="大图">';
  viewer.addEventListener("click", () => viewer.remove());
  document.body.appendChild(viewer);
}

// ======================
// 登录 / 注册 / 登出
// ======================
function boot() {
  checkAuth();
  if (hasAuthLinkError) handleAuthLinkError();
  else checkRecoveryFlow();
  // 切到邮箱 App 看验证码时若页面被刷新，恢复验证码输入界面
  let savedEmail = null;
  try { savedEmail = sessionStorage.getItem("reset-code-email"); } catch (_) {}
  if (savedEmail && !hasAuthLinkError && !isRecovering) showCodeResetUI(savedEmail);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

async function checkAuth() {
  // 先用本地缓存会话直接渲染，避免每次切页都闪一下登录界面
  const { data: { session } } = await client.auth.getSession();
  const cachedUser = session?.user || null;
  if (cachedUser && !isRecovering) {
    currentUserId = cachedUser.id;
    currentProfile = { ...(currentProfile || {}), id: cachedUser.id, email: cachedUser.email };
    applyRoom();
    initProfileEntry();
  }
  // 再向服务端校验会话是否有效；过期则退回登录界面
  try {
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) throw error || new Error("session expired");
    if (!cachedUser || cachedUser.id !== user.id) {
      currentUserId = user.id;
      currentProfile = { ...(currentProfile || {}), id: user.id, email: user.email };
      applyRoom();
      initProfileEntry();
    }
    await loadMyProfile();
    currentProfile = { ...(currentProfile || {}), id: user.id, email: user.email };
    refreshProfileEntry();
    // 首次登录还没设用户名时，引导设置一次
    if (!isRecovering && !currentProfile?.username) showProfileDialog(true);
  } catch (_) {
    if (isRecovering) return;
    currentUserId = null;
    currentProfile = null;
    document.documentElement.classList.remove("has-session");
    const authSection = document.getElementById("auth-section");
    const roomSection = document.getElementById("room-section");
    const contentSection = document.getElementById("home-section") || document.getElementById("letter-section");
    if (authSection) authSection.style.display = "block";
    if (roomSection) roomSection.style.display = "none";
    if (contentSection) contentSection.style.display = "none";
    hideSidebar();
    document.getElementById("bottom-nav")?.classList.remove("is-visible");
  }
}

// ======================
// 聊天室（暗号）
// ======================
// 首页登录后直接展示；进入写信/信件/回收站时才要求选择聊天室
function applyRoom() {
  const authSection = document.getElementById("auth-section");
  const roomSection = document.getElementById("room-section");
  const contentSection = document.getElementById("home-section") || document.getElementById("letter-section");
  const bottomNav = document.getElementById("bottom-nav");
  const page = getCurrentPage();

  // 重置密码优先：不要让登录态把重置表单冲掉
  if (isRecovering) {
    showResetPasswordUI(resetMode);
    return;
  }

  document.documentElement.classList.remove("show-auth");
  if (authSection) authSection.style.display = "none";
  if (bottomNav) bottomNav.classList.add("is-visible");
  showUpdateNoticeIfNeeded();

  // 首页不依赖聊天室，登录后直接进首页
  if (page === "home") {
    if (roomSection) roomSection.style.display = "none";
    if (contentSection) contentSection.style.display = "block";
    showSidebar();
    loadHome();
    return;
  }

  if (!roomSection || !contentSection) return;

  if (!currentRoom) {
    roomSection.style.display = "block";
    contentSection.style.display = "none";
    hideSidebar();
    return;
  }

  roomSection.style.display = "none";
  contentSection.style.display = "block";
  showSidebar();
  loadDraft();

  if (page === "letters") { lettersPage = 1; loadLettersFilter("other"); }
  if (page === "recycle") { recyclePage = 1; loadRecycle(); }
}

function enterRoom() {
  const input = document.getElementById("roomCode");
  const code = (input ? input.value : "").trim();
  if (!/^\d{4,20}$/.test(code)) return showToast("请输入 4~20 位数字暗号", "error");

  currentRoom = code;
  localStorage.setItem(ROOM_KEY, code);
  if (input) input.value = "";
  applyRoom();
}

async function switchRoom() {
  const ok = await showConfirm("切换聊天室？本房间的草稿会保留，下次输入同一暗号还能继续写。");
  if (!ok) return;

  currentRoom = "";
  localStorage.removeItem(ROOM_KEY);

  // 清掉写信念头的临时状态，避免带进另一个房间
  clearSelectedImages();
  applyRoom();
}

// 读取当前用户资料
async function loadMyProfile() {
  if (!currentUserId) return;
  const { data, error } = await client.from("profiles")
    .select("id, username, avatar_url")
    .eq("id", currentUserId)
    .maybeSingle();
  if (error) console.warn("读取用户资料失败:", error);
  currentProfile = data || { id: currentUserId, username: null };
  if (data?.username) usernameCache.set(currentUserId, data.username);
}

// 批量加载发件人用户名，用于信件卡片/弹窗显示
async function loadUsernames(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))].filter(id => !usernameCache.has(id));
  if (!ids.length) return;
  const { data, error } = await client.from("profiles").select("id, username").in("id", ids);
  if (error) return console.warn("读取用户名失败:", error);
  (data || []).forEach(p => usernameCache.set(p.id, p.username || ""));
}

// ======================
// 侧边栏导航（所有屏幕：点击三根横杠浮出）
// ======================
function initSidebar() {
  if (document.getElementById("app-sidebar")) return updateSidebar();

  const sidebar = document.createElement("aside");
  sidebar.id = "app-sidebar";
  sidebar.className = "app-sidebar";
  sidebar.innerHTML = `
    <button type="button" class="sidebar-user" id="sidebar-profile">
      <span class="sidebar-avatar" id="sidebar-avatar"></span>
      <span class="sidebar-user-info">
        <span class="sidebar-user-name" id="sidebar-user-name">设置用户名</span>
        <span class="sidebar-user-email" id="sidebar-user-email"></span>
      </span>
    </button>
    <div class="sidebar-room">
      <span id="sidebar-room">聊天室 </span>
      <button type="button" id="sidebar-switch-room">切换聊天室</button>
    </div>
    <nav class="sidebar-nav">
      <a href="index.html" data-page="home"><span>🏠</span>首页</a>
      <a href="write.html" data-page="write"><span>✍️</span>写信</a>
      <a href="letters.html" data-page="letters"><span>✉️</span>信件</a>
      <a href="recycle.html" data-page="recycle"><span>🗑️</span>回收站</a>
    </nav>
    <div class="sidebar-footer">
      <button type="button" class="sidebar-theme" id="sidebar-life">
        <span>🧺 生活角落</span>
      </button>
      <button type="button" class="sidebar-theme" id="sidebar-poem">
        <span>📜 每日一诗</span><span class="fortune-dot" id="poem-dot"></span>
      </button>
      <button type="button" class="sidebar-theme" id="sidebar-fortune">
        <span>🎋 今日小签</span><span class="fortune-dot" id="fortune-dot"></span>
      </button>
      <button type="button" class="sidebar-theme" id="sidebar-garden"><span>🌱 小盆栽</span></button>
      <button type="button" class="sidebar-theme" id="sidebar-notes"><span>✨ 感受此刻</span></button>
      <button type="button" class="sidebar-theme" id="sidebar-theme">🌙 暗黑模式</button>
    </div>
  `;

  const backdrop = document.createElement("div");
  backdrop.className = "sidebar-backdrop";
  backdrop.addEventListener("click", closeSidebar);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.id = "sidebar-toggle";
  toggle.className = "sidebar-toggle";
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
  toggle.setAttribute("aria-label", "打开菜单");
  toggle.setAttribute("aria-expanded", "false");
  toggle.addEventListener("click", () => {
    const open = document.body.classList.toggle("sidebar-open");
    toggle.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSidebar();
  });

  document.body.append(sidebar, backdrop, toggle);

  sidebar.querySelector("#sidebar-profile").addEventListener("click", () => {
    closeSidebar();
    showProfileDialog();
  });
  sidebar.querySelector("#sidebar-switch-room").addEventListener("click", () => {
    closeSidebar();
    switchRoom();
  });
  sidebar.querySelector("#sidebar-life").addEventListener("click", () => {
    closeSidebar();
    showLifeDialog();
  });
  sidebar.querySelector("#sidebar-poem").addEventListener("click", () => {
    closeSidebar();
    showPoemDialog();
  });
  sidebar.querySelector("#sidebar-fortune").addEventListener("click", () => {
    closeSidebar();
    showFortuneDialog();
  });
  sidebar.querySelector("#sidebar-garden").addEventListener("click", () => {
    closeSidebar();
    showGardenDialog();
  });
  sidebar.querySelector("#sidebar-notes").addEventListener("click", () => {
    closeSidebar();
    showNotesDialog();
  });
  sidebar.querySelector("#sidebar-theme").addEventListener("click", () => {
    document.getElementById("darkToggle")?.click();
  });
  sidebar.querySelectorAll(".sidebar-nav a").forEach(a => {
    a.addEventListener("click", closeSidebar);
  });

  updateSidebar();
}

function closeSidebar() {
  document.body.classList.remove("sidebar-open");
  document.getElementById("sidebar-toggle")?.setAttribute("aria-expanded", "false");
}

function updateSidebar() {
  const sidebar = document.getElementById("app-sidebar");
  if (!sidebar) return;
  const page = getCurrentPage();
  const roomBox = sidebar.querySelector(".sidebar-room");
  if (roomBox) roomBox.style.display = page === "home" ? "none" : "block";
  const roomEl = sidebar.querySelector("#sidebar-room");
  if (roomEl) roomEl.textContent = currentRoom ? "聊天室 " + currentRoom : "尚未选择聊天室";
  const switchBtn = sidebar.querySelector("#sidebar-switch-room");
  if (switchBtn) switchBtn.textContent = currentRoom ? "切换聊天室" : "选择聊天室";
  sidebar.querySelectorAll(".sidebar-nav a").forEach(a => {
    a.classList.toggle("active", a.dataset.page === page);
  });
  const name = currentProfile?.username || "设置用户名";
  renderAvatar(sidebar.querySelector("#sidebar-avatar"), currentProfile?.avatar_url);
  const nameEl = sidebar.querySelector("#sidebar-user-name");
  if (nameEl) nameEl.textContent = name;
  const emailEl = sidebar.querySelector("#sidebar-user-email");
  if (emailEl) emailEl.textContent = currentProfile?.email || "";
  const themeBtn = sidebar.querySelector("#sidebar-theme");
  if (themeBtn) themeBtn.textContent = document.body.classList.contains("dark-mode") ? "☀️ 亮色模式" : "🌙 暗黑模式";
  refreshPoemDot();
  refreshFortuneDot();
}

function showSidebar() {
  document.body.classList.add("has-sidebar");
  initSidebar();
}

function hideSidebar() {
  document.body.classList.remove("has-sidebar", "sidebar-open");
}

// 登录后在右上角显示个人中心入口（三个页面共用，不用改 HTML）
function initProfileEntry() {
  if (document.getElementById("btn-profile") || isRecovering) return;
  const btn = document.createElement("button");
  btn.id = "btn-profile";
  btn.className = "profile-entry";
  btn.innerHTML = '<span class="profile-entry-avatar"></span><span class="profile-entry-name"></span>';
  btn.addEventListener("click", () => showProfileDialog());
  document.body.appendChild(btn);
  refreshProfileEntry();
}

function refreshProfileEntry() {
  const btn = document.getElementById("btn-profile");
  if (!btn) return;
  const name = currentProfile?.username || "设置用户名";
  renderAvatar(btn.querySelector(".profile-entry-avatar"), currentProfile?.avatar_url);
  btn.querySelector(".profile-entry-name").textContent = name;
}

function showProfileDialog(isFirstTime) {
  if (document.querySelector(".profile-overlay")) return;

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay";

  const box = document.createElement("div");
  box.className = "profile-box";

  // 头部：头像 + 用户名 + 邮箱
  const header = document.createElement("div");
  header.className = "profile-header";
  const avatar = document.createElement("div");
  avatar.className = "profile-avatar";
  const info = document.createElement("div");
  info.className = "profile-info";
  const nameEl = document.createElement("div");
  nameEl.className = "profile-name";
  const emailEl = document.createElement("div");
  emailEl.className = "profile-email";
  info.append(nameEl, emailEl);
  const closeBtn = document.createElement("button");
  closeBtn.className = "profile-close";
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    if (isFirstTime && !currentProfile?.username) return showToast("先给自己起个名字吧", "error");
    overlay.remove();
  });
  header.append(avatar, info, closeBtn);

  const syncHeader = async () => {
    const { data: { user } } = await client.auth.getUser();
    const name = currentProfile?.username;
    renderAvatar(avatar, currentProfile?.avatar_url);
    nameEl.textContent = name || "还没有用户名";
    emailEl.textContent = user?.email || "";
  };
  syncHeader();

  // 用户名编辑
  const section = document.createElement("div");
  section.className = "profile-section";
  const label = document.createElement("label");
  label.textContent = isFirstTime ? "欢迎！给自己起个名字吧" : "用户名（2~20 字，全局唯一）";
  const row = document.createElement("div");
  row.className = "profile-row";
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 20;
  input.placeholder = "例如：小写信人";
  input.value = currentProfile?.username || "";
  const saveBtn = document.createElement("button");
  saveBtn.className = "profile-save";
  saveBtn.textContent = "保存";
  row.append(input, saveBtn);
  section.append(label, row);

  saveBtn.addEventListener("click", async () => {
    const name = input.value.trim();
    if (name.length < 2 || name.length > 20) return showToast("用户名需 2~20 个字符", "error");
    if (!/^[\w\u4e00-\u9fa5-]+$/.test(name)) return showToast("用户名只能包含中英文、数字、下划线或连字符", "error");
    if (name === currentProfile?.username) return showToast("用户名没有变化", "error");

    const { data: { user } } = await client.auth.getUser();
    if (!user) return showToast("登录已过期，请重新登录", "error");

    // 先做大小写不敏感查重，数据库还有唯一索引兜底
    const { data: taken } = await client.from("profiles")
      .select("id").ilike("username", name).neq("id", user.id).limit(1);
    if (taken && taken.length) return showToast("这个用户名已被使用", "error");

    saveBtn.disabled = true;
    const { error } = await client.from("profiles")
      .upsert({ id: user.id, username: name, updated_at: new Date().toISOString() });
    saveBtn.disabled = false;
    if (error) {
      return showToast(error.code === "23505" ? "这个用户名已被使用" : "保存失败：" + error.message, "error");
    }
    currentProfile = { ...(currentProfile || {}), id: user.id, username: name };
    usernameCache.set(user.id, name);
    refreshProfileEntry();
    updateSidebar();
    syncHeader();
    showToast("用户名已保存", "success");
    // 刷新当前页的信件署名
    if (getCurrentPage() === "letters") loadLetters();
    if (getCurrentPage() === "recycle") loadRecycle();
    if (isFirstTime) overlay.remove();
  });

  input.addEventListener("keydown", (e) => { if (e.key === "Enter") saveBtn.click(); });

  // 头像上传（默认白色圆形占位，上传后显示图片）
  const avatarInput = document.createElement("input");
  avatarInput.type = "file";
  avatarInput.accept = "image/*";
  avatarInput.style.display = "none";
  avatarInput.addEventListener("change", async () => {
    const file = avatarInput.files?.[0];
    avatarInput.value = "";
    if (!file) return;
    try {
      const blob = await compressAvatar(file);
      const { data: { user } } = await client.auth.getUser();
      if (!user) return showToast("登录已过期，请重新登录", "error");
      const oldAvatarUrl = currentProfile?.avatar_url;
      const fileName = `avatars/${user.id}-${Date.now()}.jpg`;
      const { error: upErr } = await client.storage
        .from("letter-images")
        .upload(fileName, blob, { contentType: "image/jpeg", cacheControl: "3600" });
      if (upErr) return showToast("头像上传失败：" + upErr.message, "error");
      const { data: { publicUrl } } = client.storage.from("letter-images").getPublicUrl(fileName);
      const { error: dbErr } = await client.from("profiles")
        .upsert({ id: user.id, avatar_url: publicUrl, updated_at: new Date().toISOString() });
      if (dbErr) return showToast("头像保存失败：" + dbErr.message, "error");
      // 删除上一张头像，避免占用存储空间
      await removeAvatarFile(oldAvatarUrl);
      currentProfile = { ...(currentProfile || {}), id: user.id, avatar_url: publicUrl };
      renderAvatar(avatar, publicUrl);
      refreshProfileEntry();
      updateSidebar();
      syncHeader();
      avatarBtn.textContent = "更换头像";
      removeAvatarBtn.style.display = "block";
      showToast("头像已更新", "success");
    } catch (err) {
      showToast(err.message || "头像处理失败", "error");
    }
  });

  // 底部操作：头像 / 改邮箱 / 退出登录
  const actions = document.createElement("div");
  actions.className = "profile-actions";
  const avatarBtn = document.createElement("button");
  avatarBtn.className = "profile-btn-secondary";
  avatarBtn.textContent = currentProfile?.avatar_url ? "更换头像" : "设置头像";
  avatarBtn.addEventListener("click", () => avatarInput.click());
  const removeAvatarBtn = document.createElement("button");
  removeAvatarBtn.className = "profile-btn-secondary";
  removeAvatarBtn.textContent = "移除头像";
  removeAvatarBtn.style.display = currentProfile?.avatar_url ? "block" : "none";
  removeAvatarBtn.addEventListener("click", async () => {
    const { data: { user } } = await client.auth.getUser();
    if (!user) return showToast("登录已过期，请重新登录", "error");
    const oldAvatarUrl = currentProfile?.avatar_url;
    const { error } = await client.from("profiles")
      .upsert({ id: user.id, avatar_url: null, updated_at: new Date().toISOString() });
    if (error) return showToast("移除失败：" + error.message, "error");
    await removeAvatarFile(oldAvatarUrl);
    currentProfile = { ...(currentProfile || {}), id: user.id, avatar_url: null };
    renderAvatar(avatar, null);
    refreshProfileEntry();
    updateSidebar();
    avatarBtn.textContent = "设置头像";
    removeAvatarBtn.style.display = "none";
    showToast("已移除头像", "success");
  });
  const emailBtn = document.createElement("button");
  emailBtn.className = "profile-btn-secondary";
  emailBtn.textContent = "修改绑定邮箱";
  emailBtn.addEventListener("click", () => {
    overlay.remove();
    showChangeEmailDialog();
  });
  const logoutBtn = document.createElement("button");
  logoutBtn.className = "profile-btn-logout";
  logoutBtn.textContent = "退出登录";
  logoutBtn.addEventListener("click", async () => {
    await client.auth.signOut();
    location.reload();
  });
  actions.append(avatarBtn, removeAvatarBtn, emailBtn, logoutBtn);

  box.append(header, section, avatarInput, actions);
  overlay.appendChild(box);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay && (!isFirstTime || currentProfile?.username)) overlay.remove();
  });
  document.body.appendChild(overlay);
}

async function showChangeEmailDialog() {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return showToast("请先登录", "error");

  const overlay = document.createElement("div");
  overlay.className = "confirm-overlay";
  const box = document.createElement("div");
  box.className = "confirm-box";
  const title = document.createElement("p");
  title.textContent = "当前邮箱：" + user.email + "。请输入新邮箱，提交后需到新邮箱和旧邮箱分别点击确认链接才生效。";
  const input = document.createElement("input");
  input.type = "email";
  input.placeholder = "新邮箱地址";
  const actions = document.createElement("div");
  actions.className = "confirm-actions";
  const cancel = document.createElement("button");
  cancel.className = "confirm-cancel";
  cancel.textContent = "取消";
  const ok = document.createElement("button");
  ok.className = "confirm-ok";
  ok.textContent = "提交修改";

  cancel.addEventListener("click", () => overlay.remove());
  ok.addEventListener("click", async () => {
    const newEmail = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return showToast("新邮箱格式不正确", "error");
    if (newEmail.toLowerCase() === user.email.toLowerCase()) return showToast("新邮箱与当前邮箱相同", "error");
    ok.disabled = true;
    const { error } = await client.auth.updateUser({ email: newEmail });
    ok.disabled = false;
    if (error) return showToast("修改失败：" + error.message, "error");
    overlay.remove();
    showToast("已提交，请到新旧两个邮箱分别点击确认链接后生效", "success");
  });

  actions.append(cancel, ok);
  box.append(title, input, actions);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

// ======================
// 每日运势小签（按日期 + 用户稳定生成，只看自己的）
// ======================
const FORTUNE_YI = [
  "睡个懒觉", "回一条拖了很久的消息", "喝一杯热饮", "把桌面收拾干净", "出门走走",
  "给自己买点小零食", "听一首老歌", "早点休息", "认真吃一顿饭", "写下今天的心情",
  "晒晒太阳", "翻翻从前的照片", "和喜欢的人多聊两句", "把没看完的书翻一页", "慢一点做决定",
  "整理手机相册", "给绿植浇浇水", "试试没吃过的东西", "允许自己发一会儿呆", "说一句谢谢",
  "换一条回家的路", "把想说的话写下来", "留十分钟什么都不做", "夸夸自己", "看一场落日"
];
const FORTUNE_JI = [
  "临时改计划", "深夜做决定", "空腹喝咖啡", "反复刷手机", "和自己在意的人赌气",
  "把话憋在心里", "赶时间赶得太急", "熬夜", "答应做不到的请求", "纠结昨天的聊天记录",
  "急着下结论", "一边吃饭一边工作", "过度在意别人的评价", "反复翻旧账", "给自己太大压力",
  "冲动下单", "把所有事都排满", "忘了喝水", "把今天的不顺带进明天", "忽略身体的提醒"
];
const FORTUNE_COLORS = [
  ["雾蓝", "#8fa9bd"], ["米杏", "#e3d2b4"], ["苔绿", "#8b9d83"], ["藕粉", "#d9b2ad"],
  ["暮紫", "#a695b8"], ["琥珀", "#c99a5b"], ["烟灰", "#9a9a9a"], ["薄樱", "#e6b9c2"],
  ["松墨", "#5c6b62"], ["暖橘", "#d99a6c"], ["月白", "#dfe7ec"], ["茶褐", "#9c7c62"]
];
const FORTUNE_WORDS = [
  "今天适合慢一点，好东西都不赶时间。",
  "不必把所有事都做完，留一点余白给傍晚。",
  "你惦记的那件小事，今天会有轻轻的回音。",
  "把注意力放回自己身上，今天会顺遂许多。",
  "一句温柔的话，比十个周全的道理更有用。",
  "允许今天只是普通的一天，也很好。",
  "心里那点犹豫，明天会比你想象中更清楚。",
  "风会替你把没说出口的话，送到该去的地方。",
  "照常吃饭，照常睡觉，日子会自己慢慢变好。",
  "今天遇见的小巧合，值得记一笔。",
  "别急着赶路，路边也有属于你的风景。",
  "给自己留一次不被打扰的安静。",
  "今天适合把复杂的事，拆成很小的一步。",
  "你比自己以为的更稳当，放心往前走。",
  "有些等待不是落空，只是时辰还没到。",
  "把今天过好，就是对明天最好的准备。",
  "小小的善意会绕一圈，回到你身边。",
  "今天不妨对自己宽容一点，不必样样周全。",
  "想起谁，就轻轻记起，不用非得做什么。",
  "天黑得早一点，也意味着灯亮得更早。"
];
const FORTUNE_LEVELS = ["上上签", "上吉", "中吉", "小吉", "平安签"];

function fortuneDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fortuneSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function fortuneRand(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 本地兜底：断网或接口不可用时照样能翻签
function getLocalFortune() {
  const rand = fortuneRand(fortuneSeed(fortuneDateKey() + "|" + (currentUserId || "guest")));
  const pickSome = (arr, n) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  };
  const d = new Date();
  const week = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
  const color = FORTUNE_COLORS[Math.floor(rand() * FORTUNE_COLORS.length)];
  return {
    date: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${week}`,
    level: FORTUNE_LEVELS[Math.floor(rand() * FORTUNE_LEVELS.length)],
    yi: pickSome(FORTUNE_YI, 3),
    ji: pickSome(FORTUNE_JI, 2),
    color,
    number: 1 + Math.floor(rand() * 9),
    word: FORTUNE_WORDS[Math.floor(rand() * FORTUNE_WORDS.length)],
    online: false
  };
}

async function fortuneFetch(url, timeout = 4500, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function splitAlmanacItems(str, max = 8) {
  if (!str) return [];
  return str.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean).slice(0, max);
}

// 联网拉取真实黄历 + 每日一言，按天缓存；失败自动回退本地
async function getDailyFortune() {
  const key = fortuneDateKey();
  const cacheKey = "fortune-net-" + key;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (cached && cached.date) return cached;
  } catch (_) {}

  const d = new Date();
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const week = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
  const local = getLocalFortune();

  const [almanac, dailyQuote] = await Promise.allSettled([
    fortuneFetch(`https://api.tiax.cn/almanac/?year=${y}&month=${m}&day=${day}`),
    fortuneFetch("https://dddn.net/api.php?action=today")
  ]);

  const al = almanac.status === "fulfilled" ? almanac.value : null;
  const quote = dailyQuote.status === "fulfilled" ? dailyQuote.value : null;
  if (!al && !quote) return local;

  const fortune = {
    ...local,
    date: `${y} 年 ${m} 月 ${day} 日 · 星期${week}`,
    lunar: al?.["农历日期"] || "",
    ganzhi: al?.["干支日期"] || "",
    nayin: al?.["五行纳音"] || "",
    yi: al?.["宜"] ? splitAlmanacItems(al["宜"]) : local.yi,
    ji: al?.["忌"] ? splitAlmanacItems(al["忌"], 6) : local.ji,
    word: quote?.data?.zh || local.word,
    wordEn: quote?.data?.en || "",
    online: true
  };
  try { localStorage.setItem(cacheKey, JSON.stringify(fortune)); } catch (_) {}
  return fortune;
}

// 「再抽一句」：优先从每日一言历史池随机换一句，失败再试一言接口，最后本地兜底
let fortuneQuotePool = [];
async function drawFortuneWord(labelEl) {
  try {
    if (!fortuneQuotePool.length) {
      const data = await fortuneFetch("https://dddn.net/api.php?action=history&limit=30");
      fortuneQuotePool = (data?.data?.items || []).map(item => item.zh).filter(Boolean);
    }
    if (fortuneQuotePool.length) {
      labelEl.textContent = fortuneQuotePool[Math.floor(Math.random() * fortuneQuotePool.length)];
      return;
    }
  } catch (_) {}
  try {
    const data = await fortuneFetch("https://v1.hitokoto.cn/?c=d&c=i&max_length=40");
    if (data?.hitokoto) {
      labelEl.textContent = data.hitokoto;
      return;
    }
  } catch (_) {}
  labelEl.textContent = FORTUNE_WORDS[Math.floor(Math.random() * FORTUNE_WORDS.length)];
}

function refreshFortuneDot() {
  const dot = document.getElementById("fortune-dot");
  if (!dot) return;
  const seen = localStorage.getItem("fortune-seen-" + (currentUserId || "guest"));
  dot.style.display = seen === fortuneDateKey() ? "none" : "inline-block";
}

function fortuneEscape(text) {
  return String(text || "").replace(/[&<>"']/g, ch => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

async function showFortuneDialog() {
  if (document.querySelector(".fortune-overlay")) return;

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay fortune-overlay";
  const box = document.createElement("div");
  box.className = "profile-box fortune-box";
  box.innerHTML = `
    <button type="button" class="profile-close fortune-close" aria-label="关闭">×</button>
    <div class="fortune-head">
      <span class="fortune-level">今日小签</span>
      <span class="fortune-date">正在翻签…</span>
    </div>
    <div class="fortune-rows">
      <div class="fortune-row"><span class="fortune-tag fortune-tag-yi">宜</span><span class="fortune-items fortune-loading">…</span></div>
      <div class="fortune-row"><span class="fortune-tag fortune-tag-ji">忌</span><span class="fortune-items fortune-loading">…</span></div>
      <div class="fortune-row"><span class="fortune-tag fortune-tag-luck">运</span><span class="fortune-items fortune-loading">…</span></div>
    </div>
    <p class="fortune-word fortune-loading">…</p>
    <div class="fortune-foot">
      <button type="button" class="fortune-redraw">再抽一句</button>
      <span>明天再来翻一张吧</span>
    </div>
  `;
  box.querySelector(".fortune-close").addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  localStorage.setItem("fortune-seen-" + (currentUserId || "guest"), fortuneDateKey());
  refreshFortuneDot();

  const f = await getDailyFortune();
  if (!overlay.isConnected) return;

  box.querySelector(".fortune-level").textContent = f.level;
  box.querySelector(".fortune-date").textContent = f.date + (f.lunar ? " · " + f.lunar : "");
  const rows = box.querySelectorAll(".fortune-row .fortune-items");
  rows[0].textContent = f.yi.join(" · ");
  rows[1].textContent = f.ji.join(" · ");
  rows[2].innerHTML = `<span class="fortune-swatch" style="background:${fortuneEscape(f.color[1])}"></span>${fortuneEscape(f.color[0])}`
    + `<span class="fortune-divider">｜</span>幸运数字 ${f.number}`;
  if (f.ganzhi) rows[2].innerHTML += `<span class="fortune-divider">｜</span>${fortuneEscape(f.ganzhi)}`;
  const wordEl = box.querySelector(".fortune-word");
  wordEl.textContent = f.word;
  if (f.wordEn) {
    const enEl = document.createElement("span");
    enEl.className = "fortune-word-en";
    enEl.textContent = f.wordEn;
    wordEl.appendChild(enEl);
  }
  box.querySelectorAll(".fortune-loading").forEach(el => el.classList.remove("fortune-loading"));
  box.querySelector(".fortune-redraw").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "抽取中…";
    await drawFortuneWord(wordEl);
    btn.disabled = false;
    btn.textContent = "再抽一句";
  });
}

// ======================
// 每日一诗（按当天日期匹配节气 / 节日 / 农历与季节）
// ======================
const POEM_TERMS = {
  "小寒": [
    { t: "咏廿四气诗·小寒十二月节", a: "唐 · 元稹", l: ["小寒连大吕，欢鹊垒新巢。", "拾食寻河曲，衔紫绕树梢。"], n: "小寒虽冷，喜鹊已开始筑巢，春意悄悄动了起来。" },
    { t: "小寒食舟中作", a: "唐 · 杜甫", l: ["佳辰强饮食犹寒，隐几萧条戴鹖冠。", "春水船如天上坐，老年花似雾中看。"], n: "岁末天寒，且慢些走，给自己一杯热茶的时间。" }
  ],
  "大寒": [
    { t: "大寒吟", a: "宋 · 邵雍", l: ["旧雪未及消，新雪又拥户。", "阶前冻银床，檐头冰钟乳。"], n: "大寒是一年最冷的时候，也是春天到来前的最后一程。" },
    { t: "咏廿四气诗·大寒十二月中", a: "唐 · 元稹", l: ["腊酒自盈樽，金炉兽炭温。", "大寒宜近火，无事莫开门。"], n: "炉火温着腊酒，这样冷的天气，正适合窝在屋里。" }
  ],
  "立春": [
    { t: "立春偶成", a: "宋 · 张栻", l: ["律回岁晚冰霜少，春到人间草木知。", "便觉眼前生意满，东风吹水绿参差。"], n: "立春了，风里有了新的意思，草木比人先知道。" },
    { t: "减字木兰花·立春", a: "宋 · 苏轼", l: ["春牛春杖，无限春风来海上。", "便丐春工，染得桃红似肉红。"], n: "一年从今天起，慢慢染上颜色。" }
  ],
  "雨水": [
    { t: "春夜喜雨", a: "唐 · 杜甫", l: ["好雨知时节，当春乃发生。", "随风潜入夜，润物细无声。"], n: "雨水时节，最温柔的雨总在夜里悄悄落下。" },
    { t: "初春小雨", a: "唐 · 韩愈", l: ["天街小雨润如酥，草色遥看近却无。", "最是一年春好处，绝胜烟柳满皇都。"], n: "草色将显未显，是一年里最轻盈的几天。" }
  ],
  "惊蛰": [
    { t: "咏廿四气诗·惊蛰二月节", a: "唐 · 元稹", l: ["阳气初惊蛰，韶光大地周。", "桃花开蜀锦，鹰老化春鸠。"], n: "春雷一响，沉睡的万物都伸了个懒腰。" },
    { t: "春晴泛舟", a: "宋 · 陆游", l: ["儿童莫笑是陈人，湖海春回发兴新。", "雷动风行惊蛰户，天开地辟转鸿钧。"], n: "惊蛰过后，天地都像重新翻开了新的一页。" }
  ],
  "春分": [
    { t: "春分日", a: "宋 · 徐铉", l: ["仲春初四日，春色正中分。", "绿野徘徊月，晴天断续云。"], n: "昼夜平分，春色也正好分在中间。" },
    { t: "癸丑春分后雪", a: "宋 · 苏轼", l: ["雪入春分省见稀，半开桃李不胜威。", "应惭落地梅花识，却作漫天柳絮飞。"], n: "春分偶遇倒春寒，也算是春天开的小玩笑。" }
  ],
  "清明": [
    { t: "清明", a: "唐 · 杜牧", l: ["清明时节雨纷纷，路上行人欲断魂。", "借问酒家何处有，牧童遥指杏花村。"], n: "清明多雨，适合慢走，也适合想念。" },
    { t: "苏堤清明即事", a: "宋 · 吴惟信", l: ["梨花风起正清明，游子寻春半出城。", "日暮笙歌收拾去，万株杨柳属流莺。"], n: "梨花风起，趁着天光正好，出去走走吧。" }
  ],
  "谷雨": [
    { t: "七言诗", a: "清 · 郑板桥", l: ["不风不雨正晴和，翠竹亭亭好节柯。", "最爱晚凉佳客至，一壶新茗泡松萝。"], n: "谷雨茶香，是春天留给我们的最后一杯。" },
    { t: "蝶恋花·春景", a: "宋 · 苏轼", l: ["花褪残红青杏小，燕子飞时，绿水人家绕。", "枝上柳绵吹又少，天涯何处无芳草。"], n: "春将尽，可天涯处处还有青草。" }
  ],
  "立夏": [
    { t: "初夏即事", a: "宋 · 王安石", l: ["石梁茅屋有弯碕，流水溅溅度两陂。", "晴日暖风生麦气，绿阴幽草胜花时。"], n: "立夏之后，绿荫比花开更让人安心。" },
    { t: "立夏", a: "宋 · 陆游", l: ["赤帜插城扉，东君整驾归。", "泥新巢燕闹，花尽蜜蜂稀。"], n: "春天收拾行李走了，夏天不紧不慢地接了班。" }
  ],
  "小满": [
    { t: "四时田园杂兴·其二", a: "宋 · 范成大", l: ["梅子金黄杏子肥，麦花雪白菜花稀。", "日长篱落无人过，惟有蜻蜓蛱蝶飞。"], n: "小满未满，正是将熟未熟、最有盼头的时候。" },
    { t: "五绝·小满", a: "宋 · 欧阳修", l: ["夜莺啼绿柳，皓月醒长空。", "最爱垄头麦，迎风笑落红。"], n: "麦穗迎着风，把一整个春天轻轻笑成了夏天。" }
  ],
  "芒种": [
    { t: "时雨", a: "宋 · 范成大", l: ["时雨及芒种，四野皆插秧。", "家家麦饭美，处处菱歌长。"], n: "芒种是忙的季节，也是饭菜最香的季节。" },
    { t: "芒种后积雨骤冷", a: "宋 · 范成大", l: ["梅霖倾泻九河翻，百渎交流海面宽。", "良苦吴农田下湿，年年披絮插秧寒。"], n: "雨落得认真，秧插得也认真。" }
  ],
  "夏至": [
    { t: "夏至避暑北池", a: "唐 · 韦应物", l: ["昼晷已云极，宵漏自此长。", "未及施政教，所忧变炎凉。"], n: "今天白昼最长，此后夜会一点点变长。" },
    { t: "晓出净慈寺送林子方", a: "宋 · 杨万里", l: ["毕竟西湖六月中，风光不与四时同。", "接天莲叶无穷碧，映日荷花别样红。"], n: "盛夏的热烈，全在这一片接天的碧绿里。" }
  ],
  "小暑": [
    { t: "咏廿四气诗·小暑六月节", a: "唐 · 元稹", l: ["倏忽温风至，因循小暑来。", "竹喧先觉雨，山暗已闻雷。"], n: "温风一起，盛夏便正式落座了。" },
    { t: "小池", a: "宋 · 杨万里", l: ["泉眼无声惜细流，树阴照水爱晴柔。", "小荷才露尖尖角，早有蜻蜓立上头。"], n: "再热的夏天，也藏得住这一角清凉。" }
  ],
  "大暑": [
    { t: "大暑", a: "宋 · 曾几", l: ["赤日几时过，清风无处寻。", "经书聊枕籍，瓜李漫浮沉。"], n: "大暑天，沉一沉瓜果，也沉一沉心。" },
    { t: "西江月·夜行黄沙道中", a: "宋 · 辛弃疾", l: ["稻花香里说丰年，听取蛙声一片。", "七八个星天外，两三点雨山前。"], n: "暑气散后的夜里，稻香和蛙声一起漫过来。" }
  ],
  "立秋": [
    { t: "立秋", a: "宋 · 刘翰", l: ["乳鸦啼散玉屏空，一枕新凉一扇风。", "睡起秋声无觅处，满阶梧叶月明中。"], n: "一枕新凉，是秋天递来的第一张名片。" },
    { t: "秋词", a: "唐 · 刘禹锡", l: ["自古逢秋悲寂寥，我言秋日胜春朝。", "晴空一鹤排云上，便引诗情到碧霄。"], n: "秋天未必萧瑟，也可以这样开阔。" }
  ],
  "处暑": [
    { t: "长江二首·其一", a: "宋 · 苏泂", l: ["处暑无三日，新凉直万金。", "白头更世事，青草印禅心。"], n: "处暑一过，那点新凉，比什么都值钱。" },
    { t: "咏廿四气诗·处暑七月中", a: "唐 · 元稹", l: ["向来鹰祭鸟，渐觉白藏深。", "叶下空惊吹，天高不见心。"], n: "暑气退场，天一点点高了起来。" }
  ],
  "白露": [
    { t: "月夜忆舍弟", a: "唐 · 杜甫", l: ["露从今夜白，月是故乡明。", "有弟皆分散，无家问死生。"], n: "露从今夜变白，想念也从今夜变深。" },
    { t: "蒹葭", a: "先秦 · 《诗经》", l: ["蒹葭苍苍，白露为霜。", "所谓伊人，在水一方。"], n: "白露清晨，水边那层薄薄的霜，最像旧梦。" }
  ],
  "秋分": [
    { t: "咏廿四气诗·秋分八月中", a: "唐 · 元稹", l: ["琴弹南吕调，风色已高清。", "云散飘飖影，雷收振怒声。"], n: "秋分之后，风清云淡，昼夜又平了。" },
    { t: "山居秋暝", a: "唐 · 王维", l: ["空山新雨后，天气晚来秋。", "明月松间照，清泉石上流。"], n: "雨后的傍晚，秋天安静得能听见泉水。" }
  ],
  "寒露": [
    { t: "咏廿四气诗·寒露九月节", a: "唐 · 元稹", l: ["寒露惊秋晚，朝看菊渐黄。", "千家风扫叶，万里雁随阳。"], n: "菊花黄了，大雁往南去了，秋意渐深。" },
    { t: "暮江吟", a: "唐 · 白居易", l: ["一道残阳铺水中，半江瑟瑟半江红。", "可怜九月初三夜，露似真珠月似弓。"], n: "露珠像珍珠，新月像弯弓，秋夜很好看。" }
  ],
  "霜降": [
    { t: "山行", a: "唐 · 杜牧", l: ["远上寒山石径斜，白云生处有人家。", "停车坐爱枫林晚，霜叶红于二月花。"], n: "霜降之后，枫叶比春花还要红。" },
    { t: "赠刘景文", a: "宋 · 苏轼", l: ["荷尽已无擎雨盖，菊残犹有傲霜枝。", "一年好景君须记，最是橙黄橘绿时。"], n: "橙黄橘绿，是深秋最暖的一笔。" }
  ],
  "立冬": [
    { t: "立冬", a: "唐 · 李白", l: ["冻笔新诗懒写，寒炉美酒时温。", "醉看墨花月白，恍疑雪满前村。"], n: "笔冻住了没关系，炉火还温着酒。" },
    { t: "问刘十九", a: "唐 · 白居易", l: ["绿蚁新醅酒，红泥小火炉。", "晚来天欲雪，能饮一杯无。"], n: "天要下雪了，要不要一起喝一杯？" }
  ],
  "小雪": [
    { t: "小雪", a: "唐 · 戴叔伦", l: ["花雪随风不厌看，更多还肯失林峦。", "愁人正在书窗下，一片飞来一片寒。"], n: "雪落得轻轻的，窗下的人也静了下来。" },
    { t: "咏廿四气诗·小雪十月中", a: "唐 · 元稹", l: ["莫怪虹无影，如今小雪时。", "阴阳依上下，寒暑喜分离。"], n: "小雪未必真的下雪，只是天真正冷了。" }
  ],
  "大雪": [
    { t: "江雪", a: "唐 · 柳宗元", l: ["千山鸟飞绝，万径人踪灭。", "孤舟蓑笠翁，独钓寒江雪。"], n: "大雪封山，天地间只剩一片安静的白。" },
    { t: "逢雪宿芙蓉山主人", a: "唐 · 刘长卿", l: ["日暮苍山远，天寒白屋贫。", "柴门闻犬吠，风雪夜归人。"], n: "风雪夜里，总有一盏灯在等归人。" }
  ],
  "冬至": [
    { t: "冬至", a: "唐 · 杜甫", l: ["天时人事日相催，冬至阳生春又来。", "刺绣五纹添弱线，吹葭六琯动浮灰。"], n: "冬至是最长的一夜，也是阳气重新开始的一天。" },
    { t: "邯郸冬至夜思家", a: "唐 · 白居易", l: ["邯郸驿里逢冬至，抱膝灯前影伴身。", "想得家中夜深坐，还应说着远行人。"], n: "冬至夜长，远方的人也被轻轻惦记着。" }
  ]
};

const POEM_FESTIVALS = {
  "元旦": [{ t: "元日", a: "宋 · 王安石", l: ["爆竹声中一岁除，春风送暖入屠苏。", "千门万户曈曈日，总把新桃换旧符。"], n: "新的一年，从第一缕暖光开始。" }],
  "情人节": [{ t: "越人歌", a: "先秦 · 《楚辞》", l: ["山有木兮木有枝，心悦君兮君不知。", "今夕何夕兮，搴舟中流。"], n: "喜欢这件事，古今都一样笨拙又认真。" }],
  "妇女节": [{ t: "诗经·卫风·硕人", a: "先秦 · 《诗经》", l: ["手如柔荑，肤如凝脂。", "巧笑倩兮，美目盼兮。"], n: "今天，把赞美大大方方地送给她。" }],
  "植树节": [{ t: "咏柳", a: "唐 · 贺知章", l: ["碧玉妆成一树高，万条垂下绿丝绦。", "不知细叶谁裁出，二月春风似剪刀。"], n: "种下一棵树，就是种下一个会变长的春天。" }],
  "劳动节": [{ t: "四时田园杂兴·其三十一", a: "宋 · 范成大", l: ["昼出耘田夜绩麻，村庄儿女各当家。", "童孙未解供耕织，也傍桑阴学种瓜。"], n: "认真生活的人，手里总有做不完的温柔。" }],
  "青年节": [{ t: "行路难·其一", a: "唐 · 李白", l: ["长风破浪会有时，直挂云帆济沧海。", "停杯投箸不能食，拔剑四顾心茫然。"], n: "年轻时允许迷茫，也总相信还有长风。" }],
  "儿童节": [{ t: "宿新市徐公店", a: "宋 · 杨万里", l: ["篱落疏疏一径深，树头新绿未成阴。", "儿童急走追黄蝶，飞入菜花无处寻。"], n: "愿你心里那个追蝴蝶的小孩，永远在。" }],
  "教师节": [{ t: "无题·相见时难别亦难", a: "唐 · 李商隐", l: ["春蚕到死丝方尽，蜡炬成灰泪始干。", "晓镜但愁云鬓改，夜吟应觉月光寒。"], n: "有些光，是别人替我们点了一整程。" }],
  "国庆节": [{ t: "观沧海", a: "汉 · 曹操", l: ["日月之行，若出其中；", "星汉灿烂，若出其里。"], n: "山河辽阔，愿日子也一天比一天开阔。" }],
  "平安夜": [{ t: "问刘十九", a: "唐 · 白居易", l: ["绿蚁新醅酒，红泥小火炉。", "晚来天欲雪，能饮一杯无。"], n: "平安夜不一定要热闹，有炉火和惦记就够了。" }],
  "圣诞节": [{ t: "早梅", a: "唐 · 张谓", l: ["一树寒梅白玉条，迥临村路傍溪桥。", "不知近水花先发，疑是经冬雪未销。"], n: "冬夜里也有提前开放的花，像一份小小的惊喜。" }],
  "春节": [
    { t: "元日", a: "宋 · 王安石", l: ["爆竹声中一岁除，春风送暖入屠苏。", "千门万户曈曈日，总把新桃换旧符。"], n: "爆竹响过，旧岁翻篇，愿你新年顺遂。" },
    { t: "除夜作", a: "唐 · 高适", l: ["旅馆寒灯独不眠，客心何事转凄然。", "故乡今夜思千里，霜鬓明朝又一年。"], n: "团圆之外，也别忘了给远方的人问一声好。" }
  ],
  "元宵": [
    { t: "青玉案·元夕", a: "宋 · 辛弃疾", l: ["众里寻他千百度，蓦然回首，", "那人却在，灯火阑珊处。"], n: "满城灯火里，最动人的总是那个回眸。" },
    { t: "生查子·元夕", a: "宋 · 欧阳修", l: ["月上柳梢头，人约黄昏后。", "今年元夜时，月与灯依旧。"], n: "月色与花灯都刚好，适合约见想见的人。" }
  ],
  "龙抬头": [{ t: "二月二日", a: "唐 · 白居易", l: ["二月二日新雨晴，草芽菜甲一时生。", "轻衫细马春年少，十字津头一字行。"], n: "春雨一晴，草芽齐刷刷地冒了出来。" }],
  "端午": [
    { t: "浣溪沙·端午", a: "宋 · 苏轼", l: ["轻汗微微透碧纨，明朝端午浴芳兰。", "流香涨腻满晴川。"], n: "艾草与粽香，是夏日里最熟悉的一缕清气。" },
    { t: "端午", a: "唐 · 文秀", l: ["节分端午自谁言，万古传闻为屈原。", "堪笑楚江空渺渺，不能洗得直臣冤。"], n: "记得粽香，也记得那份不肯随波逐流的认真。" }
  ],
  "七夕": [
    { t: "鹊桥仙·纤云弄巧", a: "宋 · 秦观", l: ["两情若是久长时，又岂在朝朝暮暮。", "金风玉露一相逢，便胜却人间无数。"], n: "有些惦记，隔着距离也依旧温热。" },
    { t: "迢迢牵牛星", a: "汉 · 《古诗十九首》", l: ["盈盈一水间，脉脉不得语。", "纤纤擢素手，札札弄机杼。"], n: "不必说太多，隔着银河也能望见彼此。" }
  ],
  "中秋": [
    { t: "水调歌头·明月几时有", a: "宋 · 苏轼", l: ["但愿人长久，千里共婵娟。", "人有悲欢离合，月有阴晴圆缺。"], n: "今夜月色共享，隔着多远都算团圆。" },
    { t: "望月怀远", a: "唐 · 张九龄", l: ["海上生明月，天涯共此时。", "情人怨遥夜，竟夕起相思。"], n: "月亮升起来的时候，天涯两端是同一片光。" }
  ],
  "重阳": [
    { t: "九月九日忆山东兄弟", a: "唐 · 王维", l: ["独在异乡为异客，每逢佳节倍思亲。", "遥知兄弟登高处，遍插茱萸少一人。"], n: "重阳登高，也把惦记一并带上了山。" },
    { t: "过故人庄", a: "唐 · 孟浩然", l: ["待到重阳日，还来就菊花。", "开轩面场圃，把酒话桑麻。"], n: "约好了，菊花开时再见。" }
  ],
  "腊八": [{ t: "梅花", a: "宋 · 王安石", l: ["墙角数枝梅，凌寒独自开。", "遥知不是雪，为有暗香来。"], n: "腊八粥冒着热气，墙角的梅也悄悄开了。" }],
  "小年": [{ t: "祭灶词", a: "宋 · 苏轼", l: ["古传腊月二十四，灶君朝天欲言事。", "云车风马小留连，家有杯盘丰典祀。"], n: "小年一到，年味就慢慢升起来了。" }],
  "除夕": [
    { t: "除夜作", a: "唐 · 高适", l: ["故乡今夜思千里，霜鬓明朝又一年。", "旅馆寒灯独不眠，客心何事转凄然。"], n: "旧年在此收尾，明天又是新的一页。" },
    { t: "守岁", a: "宋 · 苏轼", l: ["儿童强不睡，相守夜欢哗。", "坐久灯烬落，起看北斗斜。"], n: "灯火将尽，我们守着这一年最后的夜晚。" }
  ]
};

const POEM_SEASONS = {
  spring: [
    { t: "春晓", a: "唐 · 孟浩然", l: ["春眠不觉晓，处处闻啼鸟。", "夜来风雨声，花落知多少。"], n: "春天总是醒得比人早。" },
    { t: "绝句", a: "唐 · 杜甫", l: ["迟日江山丽，春风花草香。", "泥融飞燕子，沙暖睡鸳鸯。"], n: "日头慢，风也软，连燕子都舍不得赶路。" },
    { t: "惠崇春江晚景", a: "宋 · 苏轼", l: ["竹外桃花三两枝，春江水暖鸭先知。", "蒌蒿满地芦芽短，正是河豚欲上时。"], n: "水暖不暖，鸭子最先知道。" },
    { t: "钱塘湖春行", a: "唐 · 白居易", l: ["几处早莺争暖树，谁家新燕啄春泥。", "乱花渐欲迷人眼，浅草才能没马蹄。"], n: "早春的好，全在这些「刚刚开始」里。" },
    { t: "游园不值", a: "宋 · 叶绍翁", l: ["春色满园关不住，一枝红杏出墙来。", "应怜屐齿印苍苔，小扣柴扉久不开。"], n: "关不住的，从来不止是春色。" },
    { t: "江南春", a: "唐 · 杜牧", l: ["千里莺啼绿映红，水村山郭酒旗风。", "南朝四百八十寺，多少楼台烟雨中。"], n: "春天铺开时，连烟雨都是好看的。" },
    { t: "春日", a: "宋 · 朱熹", l: ["等闲识得东风面，万紫千红总是春。", "胜日寻芳泗水滨，无边光景一时新。"], n: "随便一阵风，都带着新意。" },
    { t: "春江花月夜", a: "唐 · 张若虚", l: ["春江潮水连海平，海上明月共潮生。", "江畔何人初见月，江月何年初照人？"], n: "江月年年相似，而今天的我们又是新的。" },
    { t: "相思", a: "唐 · 王维", l: ["红豆生南国，春来发几枝。", "愿君多采撷，此物最相思。"], n: "春天发了新枝，也发了新的想念。" },
    { t: "鸟鸣涧", a: "唐 · 王维", l: ["人闲桂花落，夜静春山空。", "月出惊山鸟，时鸣春涧中。"], n: "安静到能听见花落，是春天给的礼物。" }
  ],
  summer: [
    { t: "晓出净慈寺送林子方", a: "宋 · 杨万里", l: ["接天莲叶无穷碧，映日荷花别样红。", "毕竟西湖六月中，风光不与四时同。"], n: "盛夏的热烈，全在这一片碧绿里。" },
    { t: "小池", a: "宋 · 杨万里", l: ["小荷才露尖尖角，早有蜻蜓立上头。", "泉眼无声惜细流，树阴照水爱晴柔。"], n: "夏天也有很小、很轻的一面。" },
    { t: "西江月·夜行黄沙道中", a: "宋 · 辛弃疾", l: ["稻花香里说丰年，听取蛙声一片。", "七八个星天外，两三点雨山前。"], n: "晚风里全是稻香，连蛙声都显得热闹。" },
    { t: "饮湖上初晴后雨", a: "宋 · 苏轼", l: ["水光潋滟晴方好，山色空蒙雨亦奇。", "欲把西湖比西子，淡妆浓抹总相宜。"], n: "晴天雨天各有各的好，今天也是。" },
    { t: "夏日南亭怀辛大", a: "唐 · 孟浩然", l: ["荷风送香气，竹露滴清响。", "欲取鸣琴弹，恨无知音赏。"], n: "荷风与竹露，是夏天写给安静人的信。" },
    { t: "约客", a: "宋 · 赵师秀", l: ["黄梅时节家家雨，青草池塘处处蛙。", "有约不来过夜半，闲敲棋子落灯花。"], n: "等一个人时，雨声和蛙声都变得很近。" },
    { t: "纳凉", a: "宋 · 秦观", l: ["月明船笛参差起，风定池莲自在香。", "携扙来追柳外凉，画桥南畔倚胡床。"], n: "风停下来的时候，莲香自己就漫过来了。" },
    { t: "竹里馆", a: "唐 · 王维", l: ["独坐幽篁里，弹琴复长啸。", "深林人不知，明月来相照。"], n: "不必热闹，有月亮作伴就很好。" },
    { t: "观刈麦", a: "唐 · 白居易", l: ["夜来南风起，小麦覆陇黄。", "妇姑荷箪食，童稚携壶浆。"], n: "南风一吹，田野便换上了金黄。" },
    { t: "夏日山中", a: "唐 · 李白", l: ["懒摇白羽扇，裸袒青林中。", "脱巾挂石壁，露顶洒松风。"], n: "夏天最痛快的事，是让松风径直吹过来。" }
  ],
  autumn: [
    { t: "山行", a: "唐 · 杜牧", l: ["停车坐爱枫林晚，霜叶红于二月花。", "远上寒山石径斜，白云生处有人家。"], n: "秋天红得比春天还认真。" },
    { t: "秋词", a: "唐 · 刘禹锡", l: ["自古逢秋悲寂寥，我言秋日胜春朝。", "晴空一鹤排云上，便引诗情到碧霄。"], n: "一只白鹤，就能把整片天空抬高。" },
    { t: "山居秋暝", a: "唐 · 王维", l: ["空山新雨后，天气晚来秋。", "明月松间照，清泉石上流。"], n: "雨后的傍晚，秋天安静得能听见泉水。" },
    { t: "枫桥夜泊", a: "唐 · 张继", l: ["月落乌啼霜满天，江枫渔火对愁眠。", "姑苏城外寒山寺，夜半钟声到客船。"], n: "夜半的钟声，把秋意送得很远。" },
    { t: "赠刘景文", a: "宋 · 苏轼", l: ["一年好景君须记，最是橙黄橘绿时。", "荷尽已无擎雨盖，菊残犹有傲霜枝。"], n: "橙黄橘绿，是深秋最暖的一笔。" },
    { t: "天净沙·秋思", a: "元 · 马致远", l: ["枯藤老树昏鸦，小桥流水人家，", "古道西风瘦马。夕阳西下，断肠人在天涯。"], n: "秋日黄昏，最容易想起一个归处。" },
    { t: "野望", a: "唐 · 王绩", l: ["树树皆秋色，山山唯落晖。", "牧人驱犊返，猎马带禽归。"], n: "每棵树都染了秋色，每座山都披着落日。" },
    { t: "登高", a: "唐 · 杜甫", l: ["无边落木萧萧下，不尽长江滚滚来。", "万里悲秋常作客，百年多病独登台。"], n: "落叶与长江，把秋天写得又远又阔。" },
    { t: "暮江吟", a: "唐 · 白居易", l: ["一道残阳铺水中，半江瑟瑟半江红。", "可怜九月初三夜，露似真珠月似弓。"], n: "半江是绿，半江是红，像谁不小心打翻了颜色。" },
    { t: "子夜吴歌·秋歌", a: "唐 · 李白", l: ["长安一片月，万户捣衣声。", "秋风吹不尽，总是玉关情。"], n: "秋风里，总有些话是替远方的人说的。" }
  ],
  winter: [
    { t: "江雪", a: "唐 · 柳宗元", l: ["千山鸟飞绝，万径人踪灭。", "孤舟蓑笠翁，独钓寒江雪。"], n: "大雪封山，天地间只剩一片安静的白。" },
    { t: "问刘十九", a: "唐 · 白居易", l: ["绿蚁新醅酒，红泥小火炉。", "晚来天欲雪，能饮一杯无。"], n: "天要下雪了，要不要一起喝一杯？" },
    { t: "梅花", a: "宋 · 王安石", l: ["墙角数枝梅，凌寒独自开。", "遥知不是雪，为有暗香来。"], n: "最冷的时候，也有一枝花悄悄替你开着。" },
    { t: "白雪歌送武判官归京", a: "唐 · 岑参", l: ["忽如一夜春风来，千树万树梨花开。", "北风卷地白草折，胡天八月即飞雪。"], n: "雪落满枝时，像春天提前来了一趟。" },
    { t: "别董大", a: "唐 · 高适", l: ["千里黄云白日曛，北风吹雁雪纷纷。", "莫愁前路无知己，天下谁人不识君。"], n: "风雪再大，也别忘了前路有人认得你。" },
    { t: "雪梅", a: "宋 · 卢梅坡", l: ["梅须逊雪三分白，雪却输梅一段香。", "梅雪争春未肯降，骚人搁笔费评章。"], n: "梅与雪各有所长，你也一样。" },
    { t: "北风行", a: "唐 · 李白", l: ["燕山雪花大如席，片片吹落轩辕台。", "烛龙栖寒门，光曜犹旦开。"], n: "雪大得像席子，是冬天最豪放的一笔。" },
    { t: "早梅", a: "唐 · 张谓", l: ["一树寒梅白玉条，迥临村路傍溪桥。", "不知近水花先发，疑是经冬雪未销。"], n: "以为是没化的雪，其实是提前开的梅。" },
    { t: "卜算子·咏梅", a: "宋 · 陆游", l: ["零落成泥碾作尘，只有香如故。", "驿外断桥边，寂寞开无主。"], n: "有些东西不会消散，只是换了个方式留着。" },
    { t: "逢雪宿芙蓉山主人", a: "唐 · 刘长卿", l: ["柴门闻犬吠，风雪夜归人。", "日暮苍山远，天寒白屋贫。"], n: "风雪夜里，总有一盏灯在等归人。" }
  ]
};

// 1900-2100 农历数据（用于精确匹配春节、元宵、端午、七夕、中秋、重阳、腊八、除夕等）
const POEM_LUNAR_INFO = [
  0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
  0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
  0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
  0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
  0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
  0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
  0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
  0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
  0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
  0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
  0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
  0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
  0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
  0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
  0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
  0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
  0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
  0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
  0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
  0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
  0x0d520
];
const POEM_TERM_NAMES = ["小寒","大寒","立春","雨水","惊蛰","春分","清明","谷雨","立夏","小满","芒种","夏至","小暑","大暑","立秋","处暑","白露","秋分","寒露","霜降","立冬","小雪","大雪","冬至"];
const POEM_TERM_MINS = [0,21208,42467,63836,85337,107014,128867,150921,173149,195551,218072,240693,263343,285989,308563,331033,353350,375494,397447,419210,440795,462224,483532,504758];
const POEM_SOLAR_FESTIVALS = {
  "01-01": "元旦", "02-14": "情人节", "03-08": "妇女节", "03-12": "植树节",
  "05-01": "劳动节", "05-04": "青年节", "06-01": "儿童节", "09-10": "教师节",
  "10-01": "国庆节", "12-24": "平安夜", "12-25": "圣诞节"
};
const POEM_LUNAR_FESTIVALS = {
  "1-1": "春节", "1-15": "元宵", "2-2": "龙抬头", "5-5": "端午",
  "7-7": "七夕", "8-15": "中秋", "9-9": "重阳", "12-8": "腊八", "12-23": "小年", "12-24": "小年"
};
const POEM_LUNAR_MONTHS = ["正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","冬月","腊月"];
const POEM_LUNAR_DAYS = [
  "初一","初二","初三","初四","初五","初六","初七","初八","初九","初十",
  "十一","十二","十三","十四","十五","十六","十七","十八","十九","二十",
  "廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"
];

function poemLunarYearDays(y) {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += (POEM_LUNAR_INFO[y - 1900] & i) ? 1 : 0;
  const leap = POEM_LUNAR_INFO[y - 1900] & 0xf;
  return sum + (leap ? ((POEM_LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0);
}

function poemSolarToLunar(date) {
  const info = POEM_LUNAR_INFO;
  let offset = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1900, 0, 31)) / 86400000);
  if (offset < 0 || offset > 73050) return null;
  let i, temp = 0;
  for (i = 1900; i < 2101 && offset > 0; i++) { temp = poemLunarYearDays(i); offset -= temp; }
  if (offset < 0) { offset += temp; i--; }
  const year = i;
  const leap = info[i - 1900] & 0xf;
  let isLeap = false;
  for (i = 1; i < 13 && offset > 0; i++) {
    if (leap > 0 && i === leap + 1 && !isLeap) { --i; isLeap = true; temp = leap ? ((info[year - 1900] & 0x10000) ? 30 : 29) : 0; }
    else temp = (info[year - 1900] & (0x10000 >> i)) ? 30 : 29;
    if (isLeap && i === leap + 1) isLeap = false;
    offset -= temp;
  }
  if (offset === 0 && leap > 0 && i === leap + 1) {
    if (isLeap) isLeap = false; else { isLeap = true; --i; }
  }
  if (offset < 0) { offset += temp; --i; }
  return { year, month: i, day: offset + 1, isLeap };
}

function poemSolarTerm(date) {
  const y = date.getFullYear();
  for (let n = 0; n < 24; n++) {
    const t = new Date(31556925974.7 * (y - 1900) + POEM_TERM_MINS[n] * 60000 + Date.UTC(1900, 0, 6, 2, 5));
    if (t.getUTCFullYear() === y && t.getUTCMonth() === date.getMonth() && t.getUTCDate() === date.getDate()) {
      return POEM_TERM_NAMES[n];
    }
  }
  return "";
}

// 按当天日期决定诗：节日 > 节气 > 季节；两人同一天读到同一首
function getDayPoem(date = new Date()) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const md = String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  const lunar = poemSolarToLunar(date);
  const lunarNext = poemSolarToLunar(new Date(y, m - 1, d + 1));
  const lunarKey = lunar ? `${lunar.month}-${lunar.day}` : "";
  const term = poemSolarTerm(date);
  const week = ["日", "一", "二", "三", "四", "五", "六"][date.getDay()];
  const dateLabel = `${y} 年 ${m} 月 ${d} 日 · 星期${week}`;
  const lunarLabel = lunar
    ? `农历 ${(lunar.isLeap ? "闰" : "") + (POEM_LUNAR_MONTHS[lunar.month - 1] || lunar.month + "月") + (POEM_LUNAR_DAYS[lunar.day - 1] || lunar.day + "日")}`
    : "";

  let tag = "", tagType = "", pool = [];
  const solarFest = POEM_SOLAR_FESTIVALS[md];
  const lunarFest = !lunar?.isLeap && POEM_LUNAR_FESTIVALS[lunarKey];
  const isNewYearEve = lunar && lunarNext && lunarNext.month === 1 && lunarNext.day === 1;

  if (solarFest && POEM_FESTIVALS[solarFest]) {
    tag = solarFest; tagType = "节日"; pool = POEM_FESTIVALS[solarFest];
  } else if (lunarFest && POEM_FESTIVALS[lunarFest]) {
    tag = lunarFest; tagType = "农历节日"; pool = POEM_FESTIVALS[lunarFest];
  } else if (isNewYearEve) {
    tag = "除夕"; tagType = "农历节日"; pool = POEM_FESTIVALS["除夕"];
  } else if (term && POEM_TERMS[term]) {
    tag = term; tagType = "节气"; pool = POEM_TERMS[term];
  } else {
    const season = m >= 2 && m <= 4 ? "spring" : m >= 5 && m <= 7 ? "summer" : m >= 8 && m <= 10 ? "autumn" : "winter";
    const seasonNames = { spring: "春日", summer: "夏日", autumn: "秋日", winter: "冬日" };
    tag = seasonNames[season] + " · 日常"; tagType = "应景";
    pool = POEM_SEASONS[season];
  }

  const idx = fortuneSeed("poem|" + md + "|" + y + "|" + tag) % pool.length;
  return { poem: pool[idx], tag, tagType, dateLabel, lunarLabel, pool, seasonPool: POEM_SEASONS[m >= 2 && m <= 4 ? "spring" : m >= 5 && m <= 7 ? "summer" : m >= 8 && m <= 10 ? "autumn" : "winter"] };
}

function refreshPoemDot() {
  const dot = document.getElementById("poem-dot");
  if (!dot) return;
  const seen = localStorage.getItem("poem-seen-" + (currentUserId || "guest"));
  dot.style.display = seen === fortuneDateKey() ? "none" : "inline-block";
}

// 「再读一首」：先轮换当日主题备选，再尝试联网今日诗词，最后回退同季诗库
let poemExtraPool = [];
let poemExtraIndex = 0;
async function drawAnotherPoem(day, current) {
  const samePool = day.pool.filter(p => p.t !== current.t);
  if (samePool.length) {
    const p = samePool[poemExtraIndex % samePool.length];
    poemExtraIndex++;
    return p;
  }
  try {
    let token = localStorage.getItem("jinrishici-token");
    if (!token) {
      const t = await fortuneFetch("https://v2.jinrishici.com/token", 4000);
      token = t?.data;
      if (token) localStorage.setItem("jinrishici-token", token);
    }
    if (token) {
      const res = await fortuneFetch("https://v2.jinrishici.com/one.json", 4500, { "X-User-Token": token });
      const data = res?.data;
      const content = data?.origin?.content || (data?.content ? [data.content] : []);
      if (content.length && data?.origin?.title) {
        return {
          t: data.origin.title,
          a: [data.origin.dynasty, data.origin.author].filter(Boolean).join(" · "),
          l: content.slice(0, 4),
          online: true
        };
      }
    }
  } catch (_) {}
  if (!poemExtraPool.length) poemExtraPool = day.seasonPool.filter(p => p.t !== current.t);
  return poemExtraPool[Math.floor(Math.random() * poemExtraPool.length)] || current;
}

function showPoemDialog() {
  if (document.querySelector(".poem-overlay")) return;
  const day = getDayPoem();
  const p = day.poem;

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay poem-overlay";
  const box = document.createElement("div");
  box.className = "profile-box poem-box";
  box.innerHTML = `
    <button type="button" class="profile-close poem-close" aria-label="关闭">×</button>
    <div class="poem-head">
      <span class="poem-tag" id="poem-tag"></span>
      <span class="poem-date" id="poem-date"></span>
      <span class="poem-lunar" id="poem-lunar"></span>
    </div>
    <div class="poem-body">
      <h3 class="poem-title" id="poem-title"></h3>
      <p class="poem-author" id="poem-author"></p>
      <div class="poem-lines" id="poem-lines"></div>
    </div>
    <div class="fortune-foot">
      <button type="button" class="fortune-redraw" id="poem-redraw">再读一首</button>
      <span>明天再读一首</span>
    </div>
  `;
  box.querySelector(".poem-close").addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });

  const renderPoem = (poem, tagText) => {
    box.querySelector("#poem-tag").textContent = tagText;
    box.querySelector("#poem-title").textContent = poem.t;
    box.querySelector("#poem-author").textContent = poem.a;
    const lines = box.querySelector("#poem-lines");
    lines.textContent = "";
    (poem.l || []).forEach(line => {
      const el = document.createElement("p");
      el.className = "poem-line";
      el.textContent = line;
      lines.appendChild(el);
    });
  };
  box.querySelector("#poem-date").textContent = day.dateLabel;
  box.querySelector("#poem-lunar").textContent = day.lunarLabel + (day.tagType === "节气" ? " · 今日" + day.tag : "");
  renderPoem(p, day.tagType === "应景" ? day.tag : `${day.tag} · ${day.tagType}`);

  let shown = p;
  box.querySelector("#poem-redraw").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "翻页中…";
    shown = await drawAnotherPoem(day, shown);
    renderPoem(shown, shown.online ? "今日诗词 · 联网" : `${day.tag} · ${day.tagType}`);
    btn.disabled = false;
    btn.textContent = "再读一首";
  });

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  localStorage.setItem("poem-seen-" + (currentUserId || "guest"), fortuneDateKey());
  refreshPoemDot();
}

// ======================
// 生活角落（两地天气 + 今天吃什么，本地设置、联网天气）
// ======================
const LIFE_WMO = {
  0: ["☀️", "晴"], 1: ["🌤", "晴间多云"], 2: ["⛅", "多云"], 3: ["☁️", "阴"],
  45: ["🌫", "雾"], 48: ["🌫", "雾凇"],
  51: ["🌦", "毛毛雨"], 53: ["🌦", "小雨"], 55: ["🌧", "中雨"],
  56: ["🌧", "冻雨"], 57: ["🌧", "冻雨"],
  61: ["🌧", "小雨"], 63: ["🌧", "中雨"], 65: ["🌧", "大雨"],
  66: ["🌧", "冻雨"], 67: ["🌧", "冻雨"],
  71: ["🌨", "小雪"], 73: ["❄️", "中雪"], 75: ["❄️", "大雪"], 77: ["🌨", "米雪"],
  80: ["🌦", "阵雨"], 81: ["🌧", "强阵雨"], 82: ["⛈", "暴雨"],
  85: ["🌨", "阵雪"], 86: ["❄️", "强阵雪"],
  95: ["⛈", "雷阵雨"], 96: ["⛈", "雷暴冰雹"], 99: ["⛈", "强雷暴冰雹"]
};
const LIFE_DEFAULT_FOODS = [
  "火锅", "麻辣烫", "拉面", "牛肉面", "日料", "烧烤", "烤鱼", "家常炒菜",
  "饺子", "馄饨", "煲仔饭", "螺蛳粉", "酸菜鱼", "黄焖鸡", "汉堡", "披萨",
  "泰餐", "韩餐", "轻食沙拉", "粥配小菜", "砂锅", "冒菜", "炒饭", "随便点外卖"
];

function lifeLoadState() {
  try {
    const s = JSON.parse(localStorage.getItem("life-tools-v1") || "{}");
    return {
      cities: s.cities || { me: null, ta: null },
      foods: Array.isArray(s.foods) && s.foods.length ? s.foods : LIFE_DEFAULT_FOODS.slice()
    };
  } catch (_) {
    return { cities: { me: null, ta: null }, foods: LIFE_DEFAULT_FOODS.slice() };
  }
}

function lifeSaveState(state) {
  try { localStorage.setItem("life-tools-v1", JSON.stringify(state)); } catch (_) {}
}

function lifeCityFromProfile(row) {
  if (!row || !row.city_name || typeof row.city_lat !== "number" || typeof row.city_lon !== "number") return null;
  return { name: row.city_name, lat: row.city_lat, lon: row.city_lon };
}

// 把自己的城市写到 profiles，对方打开生活角落时即可自动同步
async function lifeSaveMyCity(city) {
  if (!currentUserId) return false;
  const { error } = await client.from("profiles").update({
    city_name: city.name,
    city_lat: city.lat,
    city_lon: city.lon,
    updated_at: new Date().toISOString()
  }).eq("id", currentUserId);
  if (error) {
    console.warn("城市同步失败:", error.message);
    return false;
  }
  return true;
}

// 读取双方城市：优先从当前房间的发件人里找对方，找不到再退回资料表里的另一个账号
async function lifeSyncCities() {
  if (!currentUserId) return null;
  let taId = null;
  if (currentRoom) {
    const { data: rows } = await client.from("letters")
      .select("sender_id").eq("room_code", currentRoom)
      .order("created_at", { ascending: false }).limit(200);
    const others = [...new Set((rows || []).map(r => r.sender_id).filter(Boolean))]
      .filter(id => id !== currentUserId);
    taId = others[0] || null;
  }
  if (!taId) {
    const { data: rows } = await client.from("profiles")
      .select("id").neq("id", currentUserId).limit(5);
    taId = rows?.[0]?.id || null;
  }
  const ids = taId ? [currentUserId, taId] : [currentUserId];
  const { data, error } = await client.from("profiles")
    .select("id, city_name, city_lat, city_lon").in("id", ids);
  if (error) return null;
  const byId = {};
  (data || []).forEach(r => { byId[r.id] = r; });
  return {
    me: lifeCityFromProfile(byId[currentUserId]),
    ta: taId ? lifeCityFromProfile(byId[taId]) : null,
    taId
  };
}

async function lifeGeocode(name) {
  const url = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(name)
    + "&count=1&language=zh&format=json";
  const data = await fortuneFetch(url, 6000);
  const r = data?.results?.[0];
  return r ? { name: r.name, lat: r.latitude, lon: r.longitude } : null;
}

async function lifeGetWeather(city) {
  const cacheKey = `life-weather-${city.lat.toFixed(2)},${city.lon.toFixed(2)}`;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (cached && Date.now() - cached.ts < 30 * 60 * 1000) return cached.data;
  } catch (_) {}
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}`
    + "&current=temperature_2m,apparent_temperature,weather_code"
    + "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1";
  const data = await fortuneFetch(url, 6000);
  const cur = data?.current;
  if (!cur || typeof cur.temperature_2m !== "number") throw new Error("天气数据为空");
  const w = LIFE_WMO[cur.weather_code] || ["🌡", "未知"];
  const result = {
    temp: Math.round(cur.temperature_2m),
    feel: Math.round(cur.apparent_temperature),
    icon: w[0],
    desc: w[1],
    high: Math.round(data?.daily?.temperature_2m_max?.[0]),
    low: Math.round(data?.daily?.temperature_2m_min?.[0])
  };
  try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result })); } catch (_) {}
  return result;
}

// 浏览器定位 + 反向地理编码，直接得到城市名与精确经纬度
function lifeLocate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      return reject(new Error("当前浏览器不支持定位，请手动输入城市"));
    }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      try {
        const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=zh`;
        const data = await fortuneFetch(url, 6000);
        const raw = data?.city || data?.principalSubdivision || data?.locality || "当前位置";
        const name = String(raw).replace(/(市|地区|自治州|特别行政区)$/, "") || "当前位置";
        resolve({ name, lat, lon });
      } catch (_) {
        resolve({ name: "当前位置", lat, lon });
      }
    }, (err) => {
      const tips = {
        1: "定位权限被拒绝，请在浏览器地址栏允许位置访问，或手动输入城市",
        2: "暂时拿不到位置，请手动输入城市",
        3: "定位超时，请稍后重试或手动输入城市"
      };
      reject(new Error(tips[err.code] || "定位失败，请手动输入城市"));
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 });
  });
}

function showLifeDialog() {
  if (document.querySelector(".life-overlay")) return;
  const state = lifeLoadState();
  let taFromCloud = false;
  let syncTimer = null;
  const cleanup = () => { if (syncTimer) { clearInterval(syncTimer); syncTimer = null; } };

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay life-overlay";
  const box = document.createElement("div");
  box.className = "profile-box life-box";
  box.innerHTML = `
    <button type="button" class="profile-close life-close" aria-label="关闭">×</button>
    <div class="life-tabs">
      <button type="button" class="life-tab active" data-tab="weather">🌤 两地天气</button>
      <button type="button" class="life-tab" data-tab="food">🍜 今天吃什么</button>
    </div>
    <div class="life-panel" id="life-panel-weather">
      <p class="life-hint">双方各自点「📍 定位」设一次，城市会自动同步到对方那边；打开时自动更新。</p>
      <div class="life-weather-grid" id="life-weather-grid"></div>
      <div class="life-refresh-row">
        <button type="button" class="fortune-redraw" id="life-weather-refresh">刷新天气</button>
      </div>
    </div>
    <div class="life-panel" id="life-panel-food" style="display:none;">
      <div class="life-food-result" id="life-food-result">今天吃点什么呢？</div>
      <div class="life-food-actions">
        <button type="button" class="life-roll" id="life-food-roll">帮我选一个</button>
      </div>
      <p class="life-hint">候选菜单（点 × 删除，下方可添加）</p>
      <div class="life-food-chips" id="life-food-chips"></div>
      <div class="life-food-add">
        <input type="text" id="life-food-input" placeholder="加一道想吃的…" maxlength="16">
        <button type="button" id="life-food-add-btn">添加</button>
      </div>
      <div class="life-refresh-row">
        <button type="button" class="fortune-redraw" id="life-food-reset">恢复默认菜单</button>
      </div>
    </div>
  `;
  box.querySelector(".life-close").addEventListener("click", () => { cleanup(); overlay.remove(); });
  overlay.addEventListener("click", (e) => { if (e.target === overlay) { cleanup(); overlay.remove(); } });

  box.querySelectorAll(".life-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      box.querySelectorAll(".life-tab").forEach(t => t.classList.toggle("active", t === tab));
      box.querySelector("#life-panel-weather").style.display = tab.dataset.tab === "weather" ? "block" : "none";
      box.querySelector("#life-panel-food").style.display = tab.dataset.tab === "food" ? "block" : "none";
    });
  });

  // 天气卡片
  const grid = box.querySelector("#life-weather-grid");
  const renderWeatherCards = () => {
    grid.textContent = "";
    [["me", "我的城市"], ["ta", "TA 的城市"]].forEach(([key, label]) => {
      const card = document.createElement("div");
      card.className = "life-weather-card";
      const head = document.createElement("div");
      head.className = "life-card-head";
      const title = document.createElement("span");
      title.textContent = label;
      const actions = document.createElement("span");
      actions.className = "life-card-actions";
      if (key === "me") {
        const locate = document.createElement("button");
        locate.type = "button";
        locate.className = "life-edit";
        locate.textContent = "📍 定位";
        locate.addEventListener("click", async () => {
          locate.disabled = true;
          body.textContent = "定位中…";
          try {
            const city = await lifeLocate();
            state.cities.me = city;
            lifeSaveState(state);
            const synced = await lifeSaveMyCity(city);
            edit.textContent = "更换";
            showToast("已定位到 " + city.name + (synced ? "，已同步给 TA" : "（云端同步失败，暂仅本设备可见）"), synced ? "success" : "error");
            await renderOne("me", body);
          } catch (err) {
            showToast(err.message || "定位失败", "error");
            await renderOne("me", body);
          } finally {
            locate.disabled = false;
          }
        });
        actions.appendChild(locate);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "life-edit";
      edit.textContent = key === "ta" && taFromCloud
        ? "刷新同步"
        : (state.cities[key] ? "更换" : "设置");
      actions.appendChild(edit);
      head.append(title, actions);
      const body = document.createElement("div");
      body.className = "life-card-body";
      body.textContent = state.cities[key] ? "读取中…"
        : (key === "me" ? "点「📍 定位」或手动设置" : "等 TA 定位后自动同步，也可手动填");
      card.append(head, body);

      edit.addEventListener("click", async () => {
        if (key === "ta" && taFromCloud) {
          edit.disabled = true;
          edit.textContent = "同步中…";
          await syncCloud(false);
          edit.disabled = false;
          edit.textContent = "刷新同步";
          return;
        }
        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = "输入城市名，如 北京";
        input.value = state.cities[key]?.name || "";
        input.className = "life-city-input";
        body.textContent = "";
        body.append(input);
        const ok = document.createElement("button");
        ok.type = "button";
        ok.className = "life-city-ok";
        ok.textContent = "确定";
        body.append(ok);
        input.focus();
        const save = async () => {
          const name = input.value.trim();
          if (!name) return showToast("请输入城市名", "error");
          ok.disabled = true;
          ok.textContent = "查询中…";
          try {
            const city = await lifeGeocode(name);
            if (!city) return showToast("没找到这座城市，换个写法试试", "error");
            state.cities[key] = city;
            const synced = key === "me" ? await lifeSaveMyCity(city) : true;
            lifeSaveState(state);
            edit.textContent = "更换";
            await renderOne(key, body);
            if (key === "me") showToast(synced ? "已保存并同步给 TA" : "已保存本设备，但云端同步失败", synced ? "success" : "error");
          } catch (_) {
            showToast("城市查询失败，请稍后重试", "error");
          } finally {
            ok.disabled = false;
            ok.textContent = "确定";
          }
        };
        ok.addEventListener("click", save);
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      });

      grid.appendChild(card);
      renderOne(key, body);
    });
  };

  const renderOne = async (key, body) => {
    const city = state.cities[key];
    if (!city) { body.textContent = key === "me" ? "点「📍 定位」或手动设置" : "等 TA 定位后自动同步，也可手动填"; return; }
    try {
      const w = await lifeGetWeather(city);
      if (!body.isConnected) return;
      body.textContent = "";
      const cityEl = document.createElement("div");
      cityEl.className = "life-city-name";
      cityEl.textContent = city.name;
      const main = document.createElement("div");
      main.className = "life-temp-row";
      const temp = document.createElement("span");
      temp.className = "life-temp";
      temp.textContent = w.temp + "°";
      const desc = document.createElement("span");
      desc.className = "life-desc";
      desc.textContent = w.icon + " " + w.desc;
      main.append(temp, desc);
      const sub = document.createElement("div");
      sub.className = "life-temp-sub";
      sub.textContent = `体感 ${w.feel}° · 今日 ${w.low}° ~ ${w.high}°`;
      body.append(cityEl, main, sub);
    } catch (_) {
      body.textContent = city.name + "：天气暂时拿不到，点「刷新天气」再试";
    }
  };

  box.querySelector("#life-weather-refresh").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "刷新中…";
    try {
      await syncCloud(false);
      const cards = grid.querySelectorAll(".life-weather-card");
      const bodies = [cards[0]?.querySelector(".life-card-body"), cards[1]?.querySelector(".life-card-body")];
      await Promise.all([renderOne("me", bodies[0]), renderOne("ta", bodies[1])]);
    } finally {
      btn.disabled = false;
      btn.textContent = "刷新天气";
    }
  });
  renderWeatherCards();

  // 打开即从云端同步双方城市；弹窗开着时定期同步对方的最新定位
  const syncCloud = async (silent = true) => {
    try {
      const cloud = await lifeSyncCities();
      if (!cloud || !overlay.isConnected) return;
      let changed = false;
      if (cloud.me && JSON.stringify(cloud.me) !== JSON.stringify(state.cities.me)) {
        state.cities.me = cloud.me;
        changed = true;
      }
      if (cloud.ta && JSON.stringify(cloud.ta) !== JSON.stringify(state.cities.ta)) {
        state.cities.ta = cloud.ta;
        taFromCloud = true;
        changed = true;
      }
      if (changed) {
        lifeSaveState(state);
        renderWeatherCards();
      }
    } catch (_) {
      if (!silent) showToast("云端城市同步失败，暂用本设备设置", "error");
    }
  };
  syncCloud(true);
  syncTimer = setInterval(() => {
    if (!overlay.isConnected) return cleanup();
    syncCloud(true);
  }, 20000);

  // 今天吃什么
  const chipsEl = box.querySelector("#life-food-chips");
  const resultEl = box.querySelector("#life-food-result");
  const renderChips = () => {
    chipsEl.textContent = "";
    state.foods.forEach((food, idx) => {
      const chip = document.createElement("span");
      chip.className = "life-chip";
      const text = document.createElement("span");
      text.textContent = food;
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "×";
      del.setAttribute("aria-label", "删除 " + food);
      del.addEventListener("click", () => {
        state.foods.splice(idx, 1);
        lifeSaveState(state);
        renderChips();
      });
      chip.append(text, del);
      chipsEl.appendChild(chip);
    });
    if (!state.foods.length) {
      const empty = document.createElement("span");
      empty.className = "life-hint";
      empty.textContent = "菜单空啦，下面加几道吧";
      chipsEl.appendChild(empty);
    }
  };
  renderChips();

  const addFood = () => {
    const input = box.querySelector("#life-food-input");
    const val = input.value.trim();
    if (!val) return;
    if (state.foods.includes(val)) return showToast("这道已经在菜单里了", "error");
    state.foods.push(val);
    lifeSaveState(state);
    input.value = "";
    renderChips();
  };
  box.querySelector("#life-food-add-btn").addEventListener("click", addFood);
  box.querySelector("#life-food-input").addEventListener("keydown", (e) => { if (e.key === "Enter") addFood(); });
  box.querySelector("#life-food-reset").addEventListener("click", () => {
    state.foods = LIFE_DEFAULT_FOODS.slice();
    lifeSaveState(state);
    renderChips();
    showToast("已恢复默认菜单", "success");
  });

  let rolling = null;
  let lastPick = "";
  box.querySelector("#life-food-roll").addEventListener("click", (e) => {
    if (rolling) return;
    const pool = state.foods;
    if (!pool.length) return showToast("先加几道想吃的吧", "error");
    const btn = e.currentTarget;
    btn.disabled = true;
    let steps = 0;
    rolling = setInterval(() => {
      resultEl.textContent = pool[Math.floor(Math.random() * pool.length)] + " ?";
      steps++;
      if (steps >= 10) {
        clearInterval(rolling);
        rolling = null;
        let pick = pool[Math.floor(Math.random() * pool.length)];
        if (pool.length > 1 && pick === lastPick) {
          pick = pool[(pool.indexOf(pick) + 1) % pool.length];
        }
        lastPick = pick;
        resultEl.textContent = "就吃「" + pick + "」吧";
        btn.disabled = false;
      }
    }, 65);
  });

  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

// ======================
// 门户首页：今日一诗 + 今日小签 + 两地天气 + 我们的日子
// ======================
function homeGreeting() {
  const h = new Date().getHours();
  if (h < 5) return "夜深了";
  if (h < 9) return "早上好";
  if (h < 12) return "上午好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

async function loadHome() {
  const home = document.getElementById("home-section");
  if (!home) return;

  document.getElementById("home-garden")?.addEventListener("click", showGardenDialog);
  document.getElementById("home-notes")?.addEventListener("click", showNotesDialog);

  const reviewYear = defaultReviewYear();
  const reviewBar = document.getElementById("home-review");
  if (reviewBar) {
    if (isReviewSeason()) {
      reviewBar.style.display = "block";
      reviewBar.textContent = `✨ ${reviewYear} 我的年度报告已生成 · 点开看看`;
      reviewBar.onclick = () => showYearReviewDialog(reviewYear);
      let seen = false;
      try { seen = !!localStorage.getItem(reviewSeenKey(reviewYear)); } catch (_) {}
      if (!seen) {
        try { localStorage.setItem(reviewSeenKey(reviewYear), "1"); } catch (_) {}
        setTimeout(() => {
          if (home.isConnected && !document.querySelector(".review-overlay")) showYearReviewDialog(reviewYear);
        }, 900);
      }
    } else {
      reviewBar.style.display = "none";
    }
  }

  const day = getDayPoem();
  const greetingEl = document.getElementById("home-greeting");
  const dateEl = document.getElementById("home-date");
  if (greetingEl) greetingEl.textContent = homeGreeting();
  if (dateEl) {
    const lunar = day.lunarLabel.replace(/^农历 /, "");
    const week = (day.dateLabel.split(" · ")[1] || "").trim();
    dateEl.textContent = [lunar, week, day.tag].filter(Boolean).join(" · ");
  }

  const poemTitle = document.getElementById("home-poem-title");
  const poemLines = document.getElementById("home-poem-lines");
  if (poemTitle) poemTitle.textContent = day.poem?.t || day.tag || "今日一诗";
  if (poemLines) poemLines.textContent = (day.poem?.l || []).slice(0, 2).join("\n");
  const poemBtn = document.getElementById("home-poem");
  if (poemBtn) poemBtn.onclick = showPoemDialog;

  const fortuneLevel = document.getElementById("home-fortune-level");
  const fortuneItems = document.getElementById("home-fortune-items");
  if (fortuneLevel) fortuneLevel.textContent = "翻签中…";
  if (fortuneItems) fortuneItems.textContent = "…";
  const fortuneBtn = document.getElementById("home-fortune");
  if (fortuneBtn) fortuneBtn.onclick = showFortuneDialog;
  getDailyFortune().then(f => {
    if (!home.isConnected) return;
    if (fortuneLevel) fortuneLevel.textContent = f.level;
    if (fortuneItems) fortuneItems.textContent = "宜 " + f.yi.slice(0, 2).join(" · ") + "\n忌 " + f.ji.slice(0, 2).join(" · ");
  }).catch(() => {
    if (fortuneItems) fortuneItems.textContent = "点开翻一张吧";
  });

  const weatherText = document.getElementById("home-weather-text");
  const weatherBtn = document.getElementById("home-weather");
  if (weatherBtn) weatherBtn.onclick = showLifeDialog;
  (async () => {
    try {
      const cities = await lifeSyncCities();
      if (!cities || !home.isConnected) return;
      const parts = [];
      for (const city of [cities.me, cities.ta]) {
        if (!city) continue;
        try {
          const w = await lifeGetWeather(city);
          parts.push(`${city.name} ${w.temp}° ${w.desc}`);
        } catch (_) {
          parts.push(`${city.name} 天气暂缺`);
        }
      }
      if (weatherText) weatherText.textContent = parts.length ? parts.join("　·　") : "点此设置两地天气";
    } catch (_) {
      if (weatherText) weatherText.textContent = "看看两边今天的天气";
    }
  })();

  const sentEl = document.getElementById("home-sent-count");
  const receivedEl = document.getElementById("home-received-count");
  try {
    const { data, error } = await client.from("letters")
      .select("is_deleted, sender_id")
      .eq("is_deleted", false);
    if (error) throw error;
    const rows = data || [];
    if (sentEl) sentEl.textContent = String(rows.filter(r => r.sender_id === currentUserId).length);
    if (receivedEl) receivedEl.textContent = String(rows.filter(r => r.sender_id !== currentUserId).length);
  } catch (_) {
    if (sentEl) sentEl.textContent = "—";
    if (receivedEl) receivedEl.textContent = "—";
  }

  const gardenSub = document.getElementById("home-garden-sub");
  const notesSub = document.getElementById("home-notes-sub");
  if (!currentRoom) {
    if (gardenSub) gardenSub.textContent = "选聊天室后一起养";
    if (notesSub) notesSub.textContent = "选聊天室后开始记";
    return;
  }

  gardenLoad().then(({ state }) => {
    if (!home.isConnected) return;
    if (!gardenSub) return;
    if (!state) { gardenSub.textContent = "一起养一盆吧"; return; }
    const plant = gardenPlantInfo(state.plant_type);
    gardenSub.textContent = `${plant.icon} ${plant.name} · ${gardenStats(state).status}`;
  }).catch(() => {});

  notesLoad().then(({ rows }) => {
    if (!home.isConnected) return;
    if (notesSub) notesSub.textContent = rows.length ? `已记下 ${rows.length} 笔` : "只给自己看的小日记";
  }).catch(() => {});
}

// 显示重置密码界面：mode = "code" 为验证码模式，"link" 为邮件链接兼容模式
function showResetPasswordUI(mode = "link") {
  isRecovering = true;
  resetMode = mode;
  hideSidebar();
  document.getElementById("btn-profile")?.remove();

  const authSection = document.getElementById("auth-section");
  const roomSection = document.getElementById("room-section");
  const letterSection = document.getElementById("letter-section");
  const homeSection = document.getElementById("home-section");
  const resetSection = document.getElementById("reset-pwd-section");

  // 四个页面都有重置表单；若落到缺少表单的页面则跳回首页并保留恢复标记
  if (!resetSection) {
    const marker = /type=recovery/.test(location.hash) ? location.hash : "#type=recovery";
    location.replace("index.html" + marker);
    return;
  }

  document.documentElement.classList.add("show-auth");
  if (authSection) authSection.style.display = "block";
  if (roomSection) roomSection.style.display = "none";
  if (letterSection) letterSection.style.display = "none";
  if (homeSection) homeSection.style.display = "none";
  const bottomNav = document.getElementById("bottom-nav");
  if (bottomNav) bottomNav.classList.remove("is-visible");

  document.querySelectorAll("#email, #password, #btn-login, #btn-register, #btn-forgot")
    .forEach(el => { el.style.display = "none"; });

  const title = document.querySelector("#auth-section h2");
  if (title) title.textContent = "重置密码";
  const sub = document.querySelector("#auth-section .subtitle");
  if (sub) sub.textContent = mode === "code"
    ? `验证码已发往 ${resetEmail}，请查收邮件`
    : "请设置一个新密码";

  const codeWrap = document.getElementById("reset-code-wrap");
  if (codeWrap) codeWrap.style.display = mode === "code" ? "block" : "none";

  resetSection.style.display = "block";

  // 链接失效时给用户一个返回登录的入口
  if (!document.getElementById("btn-back-login")) {
    const backBtn = document.createElement("button");
    backBtn.id = "btn-back-login";
    backBtn.className = "btn-link";
    backBtn.textContent = "返回登录";
    backBtn.style.cssText = "display:block; margin:8px auto 0;";
    backBtn.addEventListener("click", () => {
      try { sessionStorage.removeItem("reset-code-email"); } catch (_) {}
      location.replace(location.pathname);
    });
    resetSection.appendChild(backBtn);
  }
}

// 邮件链接失效（一次性 token 被重复使用、被邮箱安全扫描提前访问、或已过期）
function handleAuthLinkError() {
  const desc = authLinkErrorParams.get("error_description") || "";
  const tip = authLinkErrorCode === "otp_expired"
    ? "重置链接已失效，请返回登录页点「忘记密码？」重新获取验证码"
    : "重置链接不可用：" + desc;

  const overlay = document.createElement("div");
  overlay.className = "confirm-overlay";

  const box = document.createElement("div");
  box.className = "confirm-box";

  const text = document.createElement("p");
  text.textContent = tip;

  const actions = document.createElement("div");
  actions.className = "confirm-actions";

  const backBtn = document.createElement("button");
  backBtn.className = "confirm-ok";
  backBtn.textContent = "返回登录";
  backBtn.addEventListener("click", () => location.replace(location.pathname));

  actions.appendChild(backBtn);
  box.append(text, actions);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  history.replaceState(null, "", location.pathname);
}

// 检测是否从重置密码邮件链接跳转回来，兼容隐式流程 / PKCE / token_hash 三种形态
async function checkRecoveryFlow() {
  if (hasAuthLinkError) return;

  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));

  // 情形 1：PKCE 流程跳回 ?code=xxx
  const code = query.get("code");
  if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) {
      showToast("重置链接无效或已过期：" + error.message, "error");
      history.replaceState(null, "", location.pathname);
    } else {
      showResetPasswordUI();
    }
    return;
  }

  // 情形 2：新版模板 ?token_hash=xxx&type=recovery
  const tokenHash = query.get("token_hash") || hash.get("token_hash");
  const type = query.get("type") || hash.get("type");
  if (tokenHash && type === "recovery") {
    const { error } = await client.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error) {
      showToast("重置链接无效或已过期：" + error.message, "error");
      history.replaceState(null, "", location.pathname);
    } else {
      showResetPasswordUI();
    }
    return;
  }

  // 情形 3：隐式流程 #access_token=...&type=recovery，SDK 已解析
  if (!isRecovering) return;
  // 给 PASSWORD_RECOVERY 事件一点时间，避免竞态下误清 token
  await new Promise(r => setTimeout(r, 600));
  if (isRecovering) return; // 事件已触发并拉起表单
  const { data: { session } } = await client.auth.getSession();
  if (session) {
    showResetPasswordUI();
  } else {
    showToast("重置密码链接无效或已过期，请重新发送", "error");
    history.replaceState(null, "", location.pathname);
  }
}

async function register() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email) return showToast("请输入邮箱");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showToast("邮箱格式不正确", "error");
  if (password.length < 6) return showToast("密码至少 6 位", "error");

  const { error } = await client.auth.signUp({ email, password });
  if (error) showToast(error.message, "error");
  else showToast("注册成功！请先到邮箱点击确认链接，再回来登录", "success");
}

async function login() {
  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;
  if (!email || !password) return showToast("请输入邮箱和密码", "error");

  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) showToast(error.message, "error");
  else location.reload();
}

async function forgotPassword() {
  const email = document.getElementById("email").value.trim();
  if (!email) return showToast("请先输入邮箱地址", "error");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showToast("邮箱格式不正确", "error");
  if (location.protocol === "file:") return showToast("请通过线上网址或本地服务器打开页面后再重置密码", "error");

  const btn = document.getElementById("btn-forgot");
  if (btn) btn.disabled = true;
  try {
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + "/index.html",
    });
    if (error) {
      console.error("重置密码邮件发送失败:", error);
      const msg = (error.status === 429 || /rate limit/i.test(error.message || ""))
        ? "发送过于频繁（内置邮件每小时限 2 封），请稍后重试或配置自定义 SMTP"
        : "发送失败：" + error.message;
      return showToast(msg, "error");
    }
    showCodeResetUI(email);
    showToast("若该邮箱已注册，验证码已发出，请查收邮件", "success");
  } finally {
    if (btn) btn.disabled = false;
  }
}

function showCodeResetUI(email) {
  resetEmail = email;
  try { sessionStorage.setItem("reset-code-email", email); } catch (_) {}
  showResetPasswordUI("code");
  const codeInput = document.getElementById("reset-code");
  const pwdInput = document.getElementById("new-password");
  if (codeInput) {
    codeInput.value = "";
    setTimeout(() => codeInput.focus(), 60);
  }
  if (pwdInput) pwdInput.value = "";
  startResendCooldown();
}

function startResendCooldown() {
  if (resendTimer) clearInterval(resendTimer);
  let left = 60;
  const btn = document.getElementById("btn-resend-code");
  const paint = () => {
    if (!btn) return;
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? `重新发送验证码 (${left}s)` : "重新发送验证码";
  };
  paint();
  resendTimer = setInterval(() => {
    left--;
    paint();
    if (left <= 0) {
      clearInterval(resendTimer);
      resendTimer = null;
      paint();
    }
  }, 1000);
}

async function resendResetCode() {
  if (!resetEmail || resendTimer) return;
  const btn = document.getElementById("btn-resend-code");
  if (btn) btn.disabled = true;
  try {
    const { error } = await client.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: location.origin + "/index.html",
    });
    if (error) {
      const msg = (error.status === 429 || /rate limit/i.test(error.message || ""))
        ? "发送过于频繁（内置邮件每小时限 2 封），请稍后重试或配置自定义 SMTP"
        : "发送失败：" + error.message;
      showToast(msg, "error");
    } else {
      showToast("新的验证码已发出，旧验证码作废", "success");
      startResendCooldown();
    }
  } finally {
    if (btn && !resendTimer) btn.disabled = false;
  }
}

async function resetPassword() {
  const newPassword = document.getElementById("new-password").value;
  if (newPassword.length < 6) return showToast("新密码至少 6 位", "error");

  if (resetMode === "code") {
    const code = (document.getElementById("reset-code")?.value || "").trim();
    if (!/^\d{6,8}$/.test(code)) return showToast("请输入邮件里的 6 位数字验证码", "error");
    if (!resetEmail) return showToast("请返回登录页重新输入邮箱", "error");

    const btn = document.getElementById("btn-reset-pwd");
    if (btn) btn.disabled = true;
    try {
      const { error } = await client.auth.verifyOtp({
        email: resetEmail,
        token: code,
        type: "recovery",
      });
      if (error) return showToast("验证码无效或已过期：" + error.message, "error");
      // 验证码已通过，后续若改密码失败可直接重试，不必重新输验证码
      resetMode = "link";
      const codeWrap = document.getElementById("reset-code-wrap");
      if (codeWrap) codeWrap.style.display = "none";
    } finally {
      if (btn) btn.disabled = false;
    }
  } else {
    const { data: { session } } = await client.auth.getSession();
    if (!session) return showToast("重置会话已失效，请重新发送重置邮件", "error");
  }

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) return showToast(error.message, "error");

  showToast("密码重置成功！", "success");
  isRecovering = false;
  resetMode = "link";
  resetEmail = "";
  try { sessionStorage.removeItem("reset-code-email"); } catch (_) {}
  if (resendTimer) {
    clearInterval(resendTimer);
    resendTimer = null;
  }
  await client.auth.signOut();
  // 清掉 URL 里的 recovery token，避免刷新后仍停在重置界面
  history.replaceState(null, "", location.pathname);
  setTimeout(() => location.reload(), 800);
}

// ======================
// 按钮事件绑定
// ======================
document.getElementById("btn-login")?.addEventListener("click", login);
document.getElementById("btn-register")?.addEventListener("click", register);
document.getElementById("btn-forgot")?.addEventListener("click", forgotPassword);
document.getElementById("btn-reset-pwd")?.addEventListener("click", resetPassword);
document.getElementById("btn-resend-code")?.addEventListener("click", resendResetCode);
document.getElementById("btn-enter-room")?.addEventListener("click", enterRoom);
document.getElementById("roomCode")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") enterRoom();
});
document.getElementById("btn-send")?.addEventListener("click", sendLetter);
document.getElementById("btn-filter-me")?.addEventListener("click", () => loadLettersFilter("me"));
document.getElementById("btn-filter-other")?.addEventListener("click", () => loadLettersFilter("other"));
updateBottomNav();

// ======================
// 发送信件
// ======================
async function sendLetter() {
  const btnSend = document.getElementById("btn-send");
  const content = document.getElementById("content").value;
  if (!content && selectedImages.length === 0) return showToast("请输入内容或选择图片");

  btnSend.disabled = true;
  btnSend.textContent = "发送中…";

  try {
    let finalContent = content;
    if (selectedImages.length > 0) {
      const uploadTasks = selectedImages.map(file => uploadImage(file));
      const imageUrls = await Promise.all(uploadTasks);
      const validUrls = imageUrls.filter(url => url !== null);
      if (validUrls.length === 0) return;
      const imageMarkdown = validUrls.map(url => "![img](" + url + ")").join("\n");
      finalContent = content
        ? content + "\n" + imageMarkdown
        : imageMarkdown;
      clearSelectedImages();
    }

    const { data: { user } } = await client.auth.getUser();
    if (!user) return showToast("请先登录", "error");
    if (!currentRoom) return showToast("请先输入聊天室暗号", "error");

    const { error } = await client.from("letters").insert([{
      sender: user.email,      // 保留仅作展示
      sender_id: user.id,      // 真正的身份标识
      content: finalContent,
      paper_style: selectedPaper,
      room_code: currentRoom,
      is_deleted: false
    }]);

    if (error) return showToast("发送失败：" + error.message, "error");

    localStorage.removeItem(draftKey());
    rememberLetterYear(new Date().getFullYear());
    document.getElementById("content").value = "";
    playSendAnimation();
    showToast("信件已寄出", "success");
  } finally {
    btnSend.disabled = false;
    btnSend.textContent = "发送信件";
  }
}

// ======================
// 信件列表
// ======================
async function loadLettersFilter(type) {
  filterType = type;
  lettersPage = 1;
  updateFilterButtons();
  loadLetters();
}

function updateFilterButtons() {
  document.getElementById("btn-filter-me")?.classList.toggle("active", filterType === "me");
  document.getElementById("btn-filter-other")?.classList.toggle("active", filterType === "other");
}

// 年份选项按房间缓存在本机，先渲染缓存再后台刷新，避免每次进页面都串行等一次全量查询
function yearCacheKey() { return "letterYears_" + currentRoom; }

function getCachedYears() {
  try {
    const raw = localStorage.getItem(yearCacheKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(String).filter(y => /^\d{4}$/.test(y)) : [];
  } catch (_) { return []; }
}

function rememberLetterYear(y) {
  const years = getCachedYears();
  const key = String(y);
  if (!years.includes(key)) {
    const next = [...years, key].sort((a, b) => Number(b) - Number(a));
    try { localStorage.setItem(yearCacheKey(), JSON.stringify(next)); } catch (_) {}
  }
}

function updateYearButtons() {
  document.querySelectorAll("#year-filter button").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.year === selectedYear);
  });
}

function renderYearButtons(years) {
  const bar = document.getElementById("year-filter");
  if (!bar) return;
  if (selectedYear !== "all" && !years.includes(selectedYear)) selectedYear = "all";
  const options = ["all", ...years];
  const signature = options.join(",");
  if (bar.dataset.signature === signature && bar.children.length) {
    updateYearButtons();
    return;
  }
  bar.dataset.signature = signature;
  bar.innerHTML = "";
  options.forEach(opt => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.year = opt;
    btn.textContent = opt === "all" ? "全部年份" : `${opt} 年`;
    btn.classList.toggle("active", selectedYear === opt);
    btn.addEventListener("click", () => {
      if (selectedYear === opt) return;
      selectedYear = opt;
      lettersPage = 1;
      updateYearButtons();
      loadLetters();
    });
    bar.appendChild(btn);
  });
}

async function loadYearFilter() {
  const cached = getCachedYears();
  renderYearButtons(cached);
  try {
    const { data, error } = await client.from("letters")
      .select("created_at")
      .eq("is_deleted", false)
      .eq("room_code", currentRoom);
    if (error) throw error;
    const set = new Set();
    (data || []).forEach(r => {
      if (!r.created_at) return;
      const d = new Date(r.created_at);
      if (!isNaN(d.getTime())) set.add(String(d.getFullYear()));
    });
    const years = Array.from(set).sort((a, b) => Number(b) - Number(a));
    try { localStorage.setItem(yearCacheKey(), JSON.stringify(years)); } catch (_) {}
    renderYearButtons(years);
  } catch (_) {
    // 网络异常时保留缓存年份条，不影响信件列表
  }
}

async function loadLetters() {
  // checkAuth() 已取过登录态，这里优先复用，少一次 auth.getUser 往返
  let user = currentProfile?.id ? { id: currentProfile.id, email: currentProfile.email || "" } : null;
  if (!user) {
    const { data: { user: authUser } } = await client.auth.getUser();
    user = authUser;
  }
  if (!user) return showToast("登录已过期，请重新登录", "error");

  loadYearFilter();

  let query = client.from("letters")
    .select("*", { count: "exact" })
    .eq("is_deleted", false)
    .eq("room_code", currentRoom)
    .order("created_at", { ascending: false });

  if (filterType === "me") {
    query = query.eq("sender_id", user.id);
  } else {
    query = query.neq("sender_id", user.id);
  }

  if (/^\d{4}$/.test(selectedYear)) {
    const y = Number(selectedYear);
    query = query
      .gte("created_at", new Date(y, 0, 1).toISOString())
      .lt("created_at", new Date(y + 1, 0, 1).toISOString());
  }

  const start = (lettersPage - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE - 1;
  const { data, count } = await query.range(start, end);
  lettersTotal = count || 0;
  allLetterData = data;
  await loadUsernames((data || []).map(l => l.sender_id));

  // 如果当前页没数据了，回退到上一页
  if (data.length === 0 && lettersTotal > 0 && lettersPage > 1) {
    lettersPage--;
    loadLetters();
    return;
  }

  const list = document.getElementById("letters-list");
  list.innerHTML = "";

  if (lettersTotal === 0) {
    const emptyText = selectedYear === "all"
      ? (filterType === "me" ? "你还没有寄出过信" : "还没有收到信")
      : `${selectedYear} 年还没有${filterType === "me" ? "寄出" : "收到"}信`;
    renderEmptyState(list, "✉️", emptyText);
  } else {
    let lastYear = null;
    data.forEach(letter => {
      const y = getLetterDate(letter).getFullYear();
      if (selectedYear === "all" && y !== lastYear) {
        const divider = document.createElement("div");
        divider.className = "year-divider";
        divider.textContent = `${y} 年`;
        list.appendChild(divider);
        lastYear = y;
      }
      list.appendChild(buildLetterCard(letter, user, "normal"));
    });
  }

  // 分页控件
  renderLettersPagination();
}

// 生成信件卡片（信箱和回收站共用）
function buildLetterCard(letter, user, mode) {
  const isMine = letter.sender_id
    ? letter.sender_id === user.id
    : letter.sender === user.email;   // 兼容个别没回填上的旧数据
  const paper = letter.paper_style || "paper-white";
  const previewText = letter.content.replace(/!\[img]\(.*?\)/g, "[图片]");
  const imageUrls = [];
  letter.content.replace(/!\[img]\((.*?)\)/g, (_, url) => {
    imageUrls.push(url);
    return "";
  });

  const card = document.createElement("div");
  card.className = "letter-card " + paper;

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const badge = document.createElement("span");
  badge.className = "letter-badge " + (isMine ? "badge-out" : "badge-in");
  const senderName = letter.sender_id ? usernameCache.get(letter.sender_id) : "";
  badge.textContent = isMine ? "我寄出" : (senderName ? "来自 " + senderName : "对方寄来");

  const time = document.createElement("span");
  time.className = "letter-time";
  time.textContent = formatLetterDateTime(letter);

  meta.append(badge, time);

  const previewEl = document.createElement("div");
  previewEl.className = "letter-preview";
  previewEl.innerHTML = escapeHtml(previewText);
  previewEl.addEventListener("click", () => openFullLetter(letter));

  card.append(meta, previewEl);

  // 图片以并排缩略图显示，点击直接看大图（和弹窗一致）
  if (imageUrls.length) {
    const thumbs = document.createElement("div");
    thumbs.className = "card-thumbs";
    imageUrls.forEach(src => {
      const thumb = document.createElement("img");
      thumb.className = "card-thumb";
      thumb.width = 72;
      thumb.height = 72;
      thumb.alt = "";
      bindLazyThumb(thumb, src);
      thumb.addEventListener("click", (e) => {
        e.stopPropagation();
        openImageViewer(src);
      });
      thumbs.appendChild(thumb);
    });
    card.appendChild(thumbs);
  }

  const btnRow = document.createElement("div");
  btnRow.className = "card-btn-row";

  if (mode === "recycle") {
    const restoreBtn = document.createElement("button");
    restoreBtn.className = "btn-restore";
    restoreBtn.textContent = "恢复";
    restoreBtn.addEventListener("click", () => recoverLetter(letter.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn-delete-full";
    deleteBtn.textContent = "彻底删除";
    deleteBtn.addEventListener("click", () => hardDelete(letter.id));

    btnRow.append(restoreBtn, deleteBtn);
  } else {
    const imgBtn = document.createElement("button");
    imgBtn.className = "save-img-btn-sm";
    imgBtn.textContent = "存长图";
    imgBtn.addEventListener("click", () => saveFullLetterAsImg(letter.id));

    const pdfBtn = document.createElement("button");
    pdfBtn.className = "save-pdf-btn-sm";
    pdfBtn.textContent = "存PDF";
    pdfBtn.addEventListener("click", () => saveFullLetterAsPdf(letter.id));

    const delBtn = document.createElement("button");
    delBtn.className = "card-del-btn-sm";
    delBtn.textContent = "删除";
    delBtn.addEventListener("click", () => del(letter.id));

    btnRow.append(imgBtn, pdfBtn, delBtn);
  }

  card.appendChild(btnRow);
  return card;
}

function renderLettersPagination() {
  const list = document.getElementById("letters-list");
  // 移除旧的分页控件
  document.querySelectorAll(".pagination").forEach(el => el.remove());

  const totalPages = Math.ceil(lettersTotal / PAGE_SIZE);
  if (totalPages <= 1) return;

  const nav = document.createElement("div");
  nav.className = "pagination";
  nav.innerHTML = `
    <button class="page-prev" ${lettersPage <= 1 ? "disabled" : ""}>上一页</button>
    <span class="page-info">${lettersPage} / ${totalPages}</span>
    <button class="page-next" ${lettersPage >= totalPages ? "disabled" : ""}>下一页</button>
  `;

  nav.querySelector(".page-prev").addEventListener("click", () => {
    if (lettersPage > 1) { lettersPage--; loadLetters(); }
  });
  nav.querySelector(".page-next").addEventListener("click", () => {
    if (lettersPage < totalPages) { lettersPage++; loadLetters(); }
  });

  list.after(nav);
}

// ======================
// 打开信件弹窗
// ======================
function openFullLetter(letter) {
  const modal = document.createElement("div");
  modal.className = "letter-modal";
  const close = () => modal.remove();

  const closeBtn = document.createElement("button");
  closeBtn.className = "close-btn";
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", close);

  const shell = document.createElement("div");
  shell.className = "modal-shell";

  const contentDiv = document.createElement("div");
  contentDiv.className = "modal-content " + (letter.paper_style || "paper-white");

  // 把图片从正文中抽出来，正文只保留文字
  const imageUrls = [];
  let textContent = letter.content.replace(/!\[img]\((.*?)\)/g, (_, url) => {
    imageUrls.push(url);
    return "";
  });
  textContent = textContent.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  // 正文每段独立成块、各自首行缩进 2em
  let htmlContent = textContent
    ? textContent.split('\n').map(line =>
        line === ''
          ? '<br>'
          : '<div style="text-indent:2em;white-space:pre-wrap;">' + line + '</div>'
      ).join('\n')
    : '';
  contentDiv.innerHTML = htmlContent;

  // 图片改为贴边并排的缩略图，点击查看大图
  if (imageUrls.length) {
    const thumbs = document.createElement("div");
    thumbs.className = "modal-thumbs";
    imageUrls.forEach(src => {
      const img = document.createElement("img");
      img.className = "modal-thumb";
      img.width = 80;
      img.height = 80;
      img.alt = "";
      img.decoding = "async";
      getThumbUrl(src).then(url => { if (img.isConnected && url) img.src = url; });
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        openImageViewer(src);
      });
      thumbs.appendChild(img);
    });
    contentDiv.appendChild(thumbs);
  }

  // 底部：发送时间 + 操作按钮
  const footer = document.createElement("div");
  footer.className = "modal-footer";

  const timeEl = document.createElement("div");
  timeEl.className = "modal-time";
  const isMine = letter.sender_id ? letter.sender_id === currentUserId : letter.sender === (currentProfile?.email || "");
  const senderName = letter.sender_id ? usernameCache.get(letter.sender_id) : "";
  const author = isMine ? "我寄出" : (senderName ? "来自 " + senderName : "对方寄来");
  timeEl.textContent = author + " · 写于 " + formatLetterDateTime(letter);
  footer.appendChild(timeEl);

  const actions = document.createElement("div");
  actions.className = "modal-actions";

  const addAction = (label, className, handler) => {
    const btn = document.createElement("button");
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", handler);
    actions.appendChild(btn);
  };

  if (letter.is_deleted) {
    addAction("恢复", "btn-success", async () => {
      await recoverLetter(letter.id);
      close();
    });
    addAction("彻底删除", "btn-danger", async () => {
      if (await hardDelete(letter.id)) close();
    });
  } else {
    if (getCurrentPage() === "letters") {
      addAction("存长图", "", () => saveFullLetterAsImg(letter.id));
      addAction("存PDF", "", () => saveFullLetterAsPdf(letter.id));
    }
    addAction("删除", "btn-danger", async () => {
      if (await del(letter.id)) close();
    });
  }

  footer.appendChild(actions);
  shell.append(contentDiv, footer);
  modal.append(closeBtn, shell);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });
  document.body.appendChild(modal);
}

function getFullLetterById(id) {
  return allLetterData.find(item => item.id === id);
}

// 把信件的发送时间转成本机时区的 Date（缺失或非法时退回当前时间）
function getLetterDate(letter) {
  const date = letter && letter.created_at ? new Date(letter.created_at) : new Date();
  return isNaN(date.getTime()) ? new Date() : date;
}

// 用信件发送时间生成文件名时间戳（YYYYMMDD_HHmm，按本机时区显示）
function formatLetterTimestamp(letter) {
  const date = getLetterDate(letter);
  return date.getFullYear()
    + String(date.getMonth() + 1).padStart(2, '0')
    + String(date.getDate()).padStart(2, '0') + "_"
    + String(date.getHours()).padStart(2, '0')
    + String(date.getMinutes()).padStart(2, '0');
}

// 信箱/回收站里显示的具体发送时间（YYYY/MM/DD HH:mm）
function formatLetterDateTime(letter) {
  const date = getLetterDate(letter);
  return date.getFullYear() + "/"
    + String(date.getMonth() + 1).padStart(2, '0') + "/"
    + String(date.getDate()).padStart(2, '0') + " "
    + String(date.getHours()).padStart(2, '0') + ":"
    + String(date.getMinutes()).padStart(2, '0');
}

// ======================
// 保存完整长图
// ======================
async function saveFullLetterAsImg(id) {
    if (!window.html2canvas) {
        showToast("请先引入 html2canvas 库！", "error");
        return;
    }

    const letter = getFullLetterById(id);
    if (!letter) {
        showToast("未找到信件数据", "error");
        return;
    }

    const loadingMsg = document.createElement('div');
    loadingMsg.textContent = '正在生成图片，请稍候...';
    loadingMsg.style.cssText = 'position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); background:rgba(0,0,0,0.8); color:white; padding:12px 24px; border-radius:40px; z-index:10000; font-size:14px;';
    document.body.appendChild(loadingMsg);

    try {
        const tempDiv = document.createElement("div");
        tempDiv.style.cssText = 'position: fixed; top: 0; left: 0; width: 500px; max-width: 90vw; z-index: -9999; opacity: 0; pointer-events: none;';

        const contentDiv = document.createElement("div");
        contentDiv.className = "modal-content " + (letter.paper_style || "paper-white");
        contentDiv.style.cssText = 'padding: 40px 35px; font-size: 16px; line-height: 1.8; white-space: pre-wrap; word-break: break-word; height: auto; overflow: visible; max-height: none;';

        let htmlContent = letter.content;
        htmlContent = htmlContent.replace(/!\[img]\((.*?)\)/g, '<img src="$1" style="max-width:100%; border-radius:12px; margin:16px 0; display:block;" crossorigin="anonymous">');
        htmlContent = htmlContent.replace(/\n/g, '<br>');
        contentDiv.innerHTML = htmlContent;

        tempDiv.appendChild(contentDiv);
        document.body.appendChild(tempDiv);

        const images = contentDiv.querySelectorAll('img');
        await Promise.all(Array.from(images).map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = () => resolve();
            });
        }));

        await new Promise(resolve => setTimeout(resolve, 300));

        const canvas = await html2canvas(contentDiv, {
            scale: 2.5,
            useCORS: true,
            backgroundColor: null,
            logging: false,
            allowTaint: false
        });

        const timestamp = formatLetterTimestamp(letter);

        const link = document.createElement("a");
        link.download = "信件_" + timestamp + ".png";
        link.href = canvas.toDataURL("image/png");
        link.click();

        showToast("已保存成功", "success");
        document.body.removeChild(tempDiv);

    } catch (error) {
        console.error('保存失败:', error);
        showToast("保存失败：" + error.message, "error");
    } finally {
        if (loadingMsg.parentNode) loadingMsg.parentNode.removeChild(loadingMsg);
    }
}

// ======================
// 保存完整PDF
// ======================
async function saveFullLetterAsPdf(id) {
    if (!window.jspdf || !window.html2canvas) {
        showToast("请先引入依赖库！", "error");
        return;
    }

    const { jsPDF } = window.jspdf;
    const letter = getFullLetterById(id);
    if (!letter) return;

    const loadingMsg = document.createElement('div');
    loadingMsg.textContent = '正在生成PDF，请稍候...';
    loadingMsg.style.cssText = 'position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); background:rgba(0,0,0,0.8); color:white; padding:12px 24px; border-radius:40px; z-index:10000;';
    document.body.appendChild(loadingMsg);

    try {
        const tempDiv = document.createElement("div");
        tempDiv.style.cssText = 'position:fixed; top:0; left:0; width:500px; max-width:90vw; z-index:-9999; opacity:0; pointer-events:none;';

        const contentDiv = document.createElement("div");
        contentDiv.className = "modal-content " + (letter.paper_style || "paper-white");
        contentDiv.style.cssText = 'padding:40px 35px; font-size:16px; line-height:1.8; white-space:pre-wrap; word-break:break-word; height:auto; overflow:visible; max-height:none;';

        let htmlContent = letter.content;
        htmlContent = htmlContent.replace(/!\[img]\((.*?)\)/g, '<img src="$1" style="max-width:100%; border-radius:12px; margin:16px 0; display:block;" crossorigin="anonymous">');
        htmlContent = htmlContent.replace(/\n/g, '<br>');
        contentDiv.innerHTML = htmlContent;

        tempDiv.appendChild(contentDiv);
        document.body.appendChild(tempDiv);

        const images = contentDiv.querySelectorAll('img');
        await Promise.all(Array.from(images).map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
        }));

        await new Promise(resolve => setTimeout(resolve, 300));

        const canvas = await html2canvas(contentDiv, {
            scale: 2.5,
            useCORS: true,
            backgroundColor: null,
            logging: false
        });

        const imgData = canvas.toDataURL("image/jpeg", 1.0);
        const pdf = new jsPDF({
            orientation: canvas.height > canvas.width ? "portrait" : "landscape",
            unit: "px",
            format: [canvas.width, canvas.height]
        });

        pdf.addImage(imgData, "JPEG", 0, 0, canvas.width, canvas.height);

        const timestamp = formatLetterTimestamp(letter);

        pdf.save("信件_" + timestamp + ".pdf");
        showToast("PDF保存成功", "success");

        document.body.removeChild(tempDiv);
    } catch (error) {
        console.error('PDF生成失败:', error);
        showToast("生成失败：" + error.message, "error");
    } finally {
        if (loadingMsg.parentNode) loadingMsg.parentNode.removeChild(loadingMsg);
    }
}

// ======================
// 删除到回收站
// ======================
async function del(id) {
  const ok = await showConfirm("确定删除？可在回收站找回");
  if (!ok) return false;

  await client.from("letters").update({ is_deleted: true }).eq("id", id).eq("room_code", currentRoom);
  showToast("已移入回收站");
  loadLetters();
  return true;
}

// ======================
// 回收站
// ======================
async function loadRecycle() {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return showToast("登录已过期，请重新登录", "error");

  const start = (recyclePage - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE - 1;
  const { data, count } = await client.from("letters")
    .select("*", { count: "exact" })
    .eq("is_deleted", true)
    .eq("room_code", currentRoom)
    .order("created_at", { ascending: false })
    .range(start, end);

  recycleTotal = count || 0;
  await loadUsernames((data || []).map(l => l.sender_id));

  // 如果当前页没数据了，回退到上一页
  if (data.length === 0 && recycleTotal > 0 && recyclePage > 1) {
    recyclePage--;
    loadRecycle();
    return;
  }

  const list = document.getElementById("recycle-list");
  list.innerHTML = "";

  if (recycleTotal === 0) {
    renderEmptyState(list, "🗑️", "回收站是空的");
  } else {
    data.forEach(letter => {
      list.appendChild(buildLetterCard(letter, user, "recycle"));
    });
  }

  renderRecyclePagination();
}

function renderRecyclePagination() {
  const list = document.getElementById("recycle-list");
  document.querySelectorAll(".pagination").forEach(el => el.remove());
  const totalPages = Math.ceil(recycleTotal / PAGE_SIZE);
  if (totalPages <= 1) return;

  const nav = document.createElement("div");
  nav.className = "pagination";
  nav.innerHTML = `
    <button class="page-prev" ${recyclePage <= 1 ? "disabled" : ""}>上一页</button>
    <span class="page-info">${recyclePage} / ${totalPages}</span>
    <button class="page-next" ${recyclePage >= totalPages ? "disabled" : ""}>下一页</button>
  `;

  nav.querySelector(".page-prev").addEventListener("click", () => {
    if (recyclePage > 1) { recyclePage--; loadRecycle(); }
  });
  nav.querySelector(".page-next").addEventListener("click", () => {
    if (recyclePage < totalPages) { recyclePage++; loadRecycle(); }
  });

  list.after(nav);
}

async function recoverLetter(id) {
  await client.from("letters").update({ is_deleted: false }).eq("id", id).eq("room_code", currentRoom);
  showToast("已恢复", "success");
  loadRecycle();
}

async function hardDelete(id) {
  const ok = await showConfirm("确定永久删除？不可恢复！");
  if (!ok) return false;

  await client.from("letters").delete().eq("id", id).eq("room_code", currentRoom);
  showToast("已彻底删除", "success");
  loadRecycle();
  return true;
}

// ======================
// 我的年度报告（仅 12 月 / 1 月出现提示）
// ======================
const REVIEW_KEYWORDS = ["想你", "晚安", "早上好", "今天", "天气", "好好吃饭", "见面", "抱抱", "爱你", "辛苦了", "开心", "下雨", "月亮", "想见你", "慢慢来"];

function isReviewSeason() {
  const m = new Date().getMonth();
  return m === 11 || m === 0; // 12 月或 1 月
}

function defaultReviewYear() {
  const now = new Date();
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

function reviewSeenKey(year) {
  return `year-review-seen:${currentUserId || "guest"}:${year}`;
}

function letterPlainText(content) {
  return (content || "").replace(/!\[img]\(.*?\)/g, "").replace(/\s+/g, " ").trim();
}

async function showYearReviewDialog(year) {
  const targetYear = Number(year) || new Date().getFullYear();
  if (typeof window.__reviewClose === "function") window.__reviewClose();
  document.querySelector(".review-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay review-overlay";
  const box = document.createElement("div");
  box.className = "profile-box review-box";
  box.innerHTML = `
    <button type="button" class="profile-close review-close" aria-label="关闭">×</button>
    <div class="review-head">
      <button type="button" class="review-year-btn" id="review-prev">‹ 上一年</button>
      <div class="review-head-title">
        <span class="review-kicker">我的年度报告</span>
        <h3 id="review-title">我的 ${targetYear}</h3>
      </div>
      <button type="button" class="review-year-btn" id="review-next">下一年 ›</button>
    </div>
    <div class="review-stage" id="review-stage"><p class="review-loading">正在翻这一年的信…</p></div>
    <div class="review-nav" id="review-nav" hidden>
      <button type="button" class="review-nav-btn" id="review-slide-prev">‹ 上一页</button>
      <div class="review-dots" id="review-dots"></div>
      <button type="button" class="review-nav-btn primary" id="review-slide-next">下一页 ›</button>
    </div>
  `;
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  const close = () => {
    document.removeEventListener("keydown", onKey);
    if (window.__reviewClose === close) window.__reviewClose = null;
    overlay.remove();
  };
  window.__reviewClose = close;
  box.querySelector(".review-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  box.querySelector("#review-prev").addEventListener("click", () => {
    close(); showYearReviewDialog(targetYear - 1);
  });
  box.querySelector("#review-next").addEventListener("click", () => {
    close(); showYearReviewDialog(targetYear + 1);
  });

  const stage = box.querySelector("#review-stage");
  const nav = box.querySelector("#review-nav");
  const dots = box.querySelector("#review-dots");
  const slidePrev = box.querySelector("#review-slide-prev");
  const slideNext = box.querySelector("#review-slide-next");
  let slides = [];
  let slideIndex = 0;

  function renderSlide(index) {
    if (!slides.length) return;
    slideIndex = Math.max(0, Math.min(slides.length - 1, index));
    stage.classList.remove("review-slide-in");
    void stage.offsetWidth;
    stage.innerHTML = slides[slideIndex];
    stage.classList.add("review-slide-in");
    dots.innerHTML = slides.map((_, i) =>
      `<button type="button" class="review-dot${i === slideIndex ? " active" : ""}" data-i="${i}" aria-label="第 ${i + 1} 页"></button>`
    ).join("");
    dots.querySelectorAll(".review-dot").forEach(dot => {
      dot.addEventListener("click", () => renderSlide(Number(dot.dataset.i)));
    });
    slidePrev.disabled = slideIndex === 0;
    slideNext.textContent = slideIndex === slides.length - 1 ? "再看一遍 ↻" : "下一页 ›";
  }

  box.addEventListener("click", (e) => {
    if (e.target.closest("#review-replay")) renderSlide(0);
  });
  slidePrev.addEventListener("click", () => renderSlide(slideIndex - 1));
  slideNext.addEventListener("click", () => {
    renderSlide(slideIndex === slides.length - 1 ? 0 : slideIndex + 1);
  });

  function onKey(e) {
    if (!overlay.isConnected) return;
    if (e.key === "Escape") return close();
    if (!slides.length) return;
    if (e.key === "ArrowRight") renderSlide(slideIndex + 1);
    if (e.key === "ArrowLeft") renderSlide(slideIndex - 1);
  }
  document.addEventListener("keydown", onKey);

  let touchX = 0, touchY = 0;
  box.addEventListener("touchstart", (e) => {
    if (!e.touches.length) return;
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
  }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (!slides.length || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchX;
    const dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      renderSlide(dx < 0 ? slideIndex + 1 : slideIndex - 1);
    }
  }, { passive: true });
  try {
    const { data, error } = await client.from("letters")
      .select("id, content, created_at")
      .eq("sender_id", currentUserId)
      .eq("is_deleted", false)
      .gte("created_at", new Date(targetYear, 0, 1).toISOString())
      .lt("created_at", new Date(targetYear + 1, 0, 1).toISOString())
      .order("created_at", { ascending: true });
    if (error) throw error;
    if (!overlay.isConnected) return;

    const rows = data || [];
    if (!rows.length) {
      stage.innerHTML = `<div class="review-empty">📭<p>${targetYear} 年还没有写下信</p><span>点「上一年」翻翻别的年份</span></div>`;
      return;
    }

    const dates = rows.map(r => {
      const d = r.created_at ? new Date(r.created_at) : null;
      return d && !isNaN(d.getTime()) ? d : null;
    });
    const dayKeys = dates.map(d => d
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
      : "");
    const monthCounts = Array(12).fill(0);
    rows.forEach((r, i) => {
      const d = dates[i];
      if (d) monthCounts[d.getMonth()]++;
    });
    const longest = rows.reduce((best, r) => {
      const len = letterPlainText(r.content).length;
      return !best || len > best.len ? { len, letter: r } : best;
    }, null);
    const maxMonth = Math.max(...monthCounts);
    const busiestMonths = monthCounts.map((c, i) => c === maxMonth ? i + 1 : null).filter(Boolean);
    const validDates = dates.filter(Boolean);
    const firstDate = validDates[0], lastDate = validDates[validDates.length - 1];
    const fmt = d => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
    const hm = d => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const hourNum = d => d.getHours() + d.getMinutes() / 60;
    const lateSort = d => hourNum(d) < 5 ? hourNum(d) + 24 : hourNum(d);
    const latest = validDates.slice().sort((a, b) => lateSort(b) - lateSort(a))[0];
    const earliest = validDates.slice().sort((a, b) => hourNum(a) - hourNum(b))[0];
    const lateDesc = latest ? (latest.getHours() < 5 ? `凌晨 ${hm(latest)}` : hm(latest)) : "—";
    const earlyDesc = earliest ? hm(earliest) : "—";
    const nightCount = validDates.filter(d => d.getHours() >= 23 || d.getHours() < 5).length;

    const dayCountMap = new Map();
    dayKeys.forEach(k => { if (k) dayCountMap.set(k, (dayCountMap.get(k) || 0) + 1); });
    const busiestDay = [...dayCountMap.entries()].sort((a, b) => b[1] - a[1])[0];
    const busyDayLabel = busiestDay
      ? `${Number(busiestDay[0].slice(5, 7))} 月 ${Number(busiestDay[0].slice(8, 10))} 日 · ${busiestDay[1]} 封`
      : "—";
    const uniqueDays = [...dayCountMap.keys()].sort().map(k =>
      Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10))));
    let maxGap = 0;
    for (let i = 1; i < uniqueDays.length; i++) {
      maxGap = Math.max(maxGap, Math.round((uniqueDays[i] - uniqueDays[i - 1]) / 86400000));
    }
    let maxStreak = 0, curStreak = 0;
    for (let i = 0; i < uniqueDays.length; i++) {
      curStreak = (i > 0 && uniqueDays[i] - uniqueDays[i - 1] === 86400000) ? curStreak + 1 : 1;
      maxStreak = Math.max(maxStreak, curStreak);
    }
    const allText = rows.map(r => letterPlainText(r.content)).join(" ");
    const topWords = REVIEW_KEYWORDS
      .map(k => ({ k, n: allText.split(k).length - 1 }))
      .filter(x => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map(x => x.k)
      .join(" · ");
    const writeDays = new Set(dayKeys.filter(Boolean)).size;
    let badge = "🌿 慢慢写的人";
    if (nightCount >= 5) badge = "🌙 深夜写信人";
    if (writeDays >= 100) badge = "✍️ 日日不落";
    if (rows.length >= 100) badge = "✉️ 纸短情长";
    const excerpt = letterPlainText(longest.letter.content).slice(0, 80);

    const bars = monthCounts.map((c, i) => `
      <div class="review-bar-col" title="${i + 1} 月 · ${c} 封">
        <div class="review-bar-track"><div class="review-bar" style="height:${maxMonth ? Math.max(6, Math.round(c / maxMonth * 100)) : 0}%"></div></div>
        <span>${i + 1}</span>
      </div>`).join("");

    slides = [
      `<div class="review-page review-page-cover">
        <div class="review-hero">
          <span class="review-hero-kicker">${targetYear} 我的年度</span>
          <div class="review-hero-main">这一年，我写下了 <strong>${rows.length}</strong> 封信</div>
          <span class="review-badge">${badge}</span>
        </div>
        <p class="review-next-hint">点「下一页」，慢慢翻一翻这一年 →</p>
      </div>`,
      `<div class="review-page">
        <div class="review-page-label">01 / 关于数量</div>
        <div class="review-page-title">一纸一纸，攒成了这一年</div>
        <div class="review-stats">
          <div class="review-stat"><strong>${rows.length}</strong><span>写下的信</span></div>
          <div class="review-stat"><strong>${writeDays}</strong><span>写信天数</span></div>
          <div class="review-stat"><strong>${nightCount}</strong><span>深夜写信</span></div>
          <div class="review-stat"><strong>${maxStreak}</strong><span>最长连写</span></div>
        </div>
        <p class="review-page-note">${maxStreak ? `最长曾连续 ${maxStreak} 天提笔，把想说的话慢慢写下来。` : "每一封信，都各自被认真收好。"}</p>
      </div>`,
      `<div class="review-page">
        <div class="review-page-label">02 / 关于时间</div>
        <div class="review-page-title">那些不着急的时刻</div>
        <div class="review-fun-grid">
          <div class="review-fun-card"><span>🌙</span><strong>${lateDesc}</strong><small>最晚的一次提笔</small></div>
          <div class="review-fun-card"><span>⏰</span><strong>${earlyDesc}</strong><small>最早的一次提笔</small></div>
          <div class="review-fun-card"><span>📅</span><strong>${busyDayLabel}</strong><small>写得最多的一天</small></div>
          <div class="review-fun-card"><span>⏳</span><strong>${maxGap ? maxGap + " 天" : "—"}</strong><small>最长的一段沉默</small></div>
        </div>
      </div>`,
      `<div class="review-page">
        <div class="review-page-label">03 / 关于字句</div>
        <div class="review-page-title">信里最常出现的</div>
        <div class="review-fun-grid">
          <div class="review-fun-card review-fun-wide"><span>💬</span><strong>${topWords || "每一句都独一份"}</strong><small>这一年写得最多</small></div>
        </div>
        <div class="review-section review-highlights">
          <div class="review-highlight">
            <span class="review-highlight-label">最长的一封信</span>
            <strong>${longest.len} 字</strong>
            <p class="review-excerpt">${excerpt ? "「" + escapeHtml(excerpt) + (letterPlainText(longest.letter.content).length > 80 ? "…" : "") + "」" : "一封只装着图片的信"}</p>
          </div>
        </div>
      </div>`,
      `<div class="review-page">
        <div class="review-page-label">04 / 关于月份</div>
        <div class="review-page-title">这一年的起起伏伏</div>
        <div class="review-chart">${bars}</div>
        <div class="review-section review-highlights">
          <div class="review-highlight">
            <span class="review-highlight-label">写得最忙的月份</span>
            <strong>${maxMonth ? busiestMonths.join("、") + " 月 · " + maxMonth + " 封" : "—"}</strong>
          </div>
          <div class="review-highlight">
            <span class="review-highlight-label">从第一封到最后一封</span>
            <strong>${firstDate ? fmt(firstDate) + " — " + fmt(lastDate) : "—"}</strong>
          </div>
        </div>
      </div>`,
      `<div class="review-page review-page-end">
        <div class="review-end-icon">✉️</div>
        <div class="review-page-title">${targetYear}，谢谢你一直认真写下来</div>
        <p class="review-foot">愿往后的每一年，都还有话想说。</p>
        <button type="button" class="review-replay" id="review-replay">从第一页再看一遍</button>
      </div>`
    ];
    nav.hidden = false;
    renderSlide(0);
  } catch (e) {
    if (overlay.isConnected) stage.innerHTML = `<p class="review-empty">读取失败：${escapeHtml(e.message || "请稍后重试")}</p>`;
  }
}

// ======================
// 一起养的小盆栽
// ======================
const PLANTS = [
  { id: "pothos", name: "小绿萝", icon: "🌿", desc: "好养活，像慢慢长出来的日子", stages: ["🌱", "🌿", "🌳", "🌸"] },
  { id: "cactus", name: "仙人掌", icon: "🌵", desc: "不用太勤快，也一直都在", stages: ["🌱", "🌵", "🌵", "🌸"] },
  { id: "clover", name: "四叶草", icon: "🍀", desc: "运气会一点点攒起来", stages: ["🌱", "☘️", "🍀", "🌼"] },
  { id: "sunflower", name: "向日葵", icon: "🌻", desc: "朝着有光的方向", stages: ["🌱", "🌿", "🌻", "🌻"] },
  { id: "sakura", name: "小樱花", icon: "🌸", desc: "等到了季节就会开", stages: ["🌱", "🌿", "🪴", "🌸"] }
];

function gardenPlantInfo(id) {
  return PLANTS.find(p => p.id === id) || PLANTS[0];
}

function gardenLocalKey() { return "garden_local_" + currentRoom; }
function gardenTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function gardenReadLocal() {
  try {
    const raw = localStorage.getItem(gardenLocalKey());
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function gardenWriteLocal(state) {
  try { localStorage.setItem(gardenLocalKey(), JSON.stringify(state)); } catch (_) {}
}

async function gardenLoad() {
  try {
    const { data, error } = await client.from("garden")
      .select("*").eq("room_code", currentRoom).maybeSingle();
    if (error) throw error;
    return { state: data || null, cloud: true };
  } catch (_) {
    return { state: gardenReadLocal(), cloud: false };
  }
}

async function gardenSave(state, cloud) {
  if (!cloud) { gardenWriteLocal(state); return false; }
  try {
    const { error } = await client.from("garden").upsert({
      room_code: currentRoom,
      plant_type: state.plant_type,
      planted_at: state.planted_at,
      water_log: state.water_log,
      updated_at: new Date().toISOString()
    });
    if (error) throw error;
    return true;
  } catch (_) {
    gardenWriteLocal(state);
    return false;
  }
}

function gardenStats(state) {
  const log = Array.isArray(state?.water_log) ? state.water_log : [];
  const waterDays = new Set(log.map(x => x.date).filter(Boolean)).size;
  const stageIdx = waterDays >= 25 ? 3 : waterDays >= 10 ? 2 : waterDays >= 3 ? 1 : 0;
  const nextAt = [3, 10, 25, null][stageIdx];
  const today = gardenTodayKey();
  const myToday = log.some(x => x.date === today && x.uid === currentUserId);
  const taToday = log.some(x => x.date === today && x.uid !== currentUserId);
  const mine = log.filter(x => x.uid === currentUserId).length;
  const ta = log.length - mine;
  let status = "今天还没浇水，来陪陪它吧";
  if (myToday && taToday) status = "今天你们一起浇过水啦";
  else if (myToday) status = "今天浇过水了，等 TA 也来一次";
  else if (taToday) status = "TA 今天浇过水了，轮到你啦";
  if (!myToday && !taToday && log.length) {
    const last = log.map(x => x.at || x.date).filter(Boolean).sort().pop();
    if (last) {
      const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
      if (days >= 7) status = "有点渴了，好久没浇水了";
    }
  }
  return { log, waterDays, stageIdx, nextAt, myToday, taToday, mine, ta, status };
}

async function showGardenDialog() {
  if (!currentRoom) return showToast("请先选聊天室，再一起养盆栽", "error");
  if (document.querySelector(".garden-overlay")) return;
  let { state, cloud } = await gardenLoad();

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay garden-overlay";
  const box = document.createElement("div");
  box.className = "profile-box garden-box";
  box.innerHTML = `
    <button type="button" class="profile-close garden-close" aria-label="关闭">×</button>
    <div class="garden-head">
      <h3>🌱 我们的小盆栽</h3>
      <p class="garden-sub">选一盆一起养，每天来浇一次水</p>
    </div>
    <div class="garden-cloud-tip" id="garden-cloud-tip"></div>
    <div id="garden-main"></div>
  `;
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  box.querySelector(".garden-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });

  const main = box.querySelector("#garden-main");
  const tip = box.querySelector("#garden-cloud-tip");

  function render() {
    if (!overlay.isConnected) return;
    tip.textContent = cloud ? "" : "当前仅保存在本机；在 Supabase 执行建表 SQL 后可与 TA 同步";
    tip.style.display = cloud ? "none" : "block";

    if (!state) {
      main.innerHTML = `
        <div class="garden-empty">🪴<p>还没有一起种下小植物</p><span>挑一盆喜欢的吧</span></div>
        <div class="garden-picker" id="garden-picker"></div>`;
      bindPicker();
      return;
    }

    const plant = gardenPlantInfo(state.plant_type);
    const s = gardenStats(state);
    const planted = state.planted_at ? new Date(state.planted_at) : new Date();
    const plantedStr = `${planted.getFullYear()}.${String(planted.getMonth() + 1).padStart(2, "0")}.${String(planted.getDate()).padStart(2, "0")}`;
    const progress = s.nextAt ? Math.min(100, Math.round(s.waterDays / s.nextAt * 100)) : 100;
    const stageNames = ["刚发芽", "慢慢长叶", "长得很茂盛", "开花啦"];
    const recent = s.log.slice(-5).reverse().map(x => {
      const who = x.uid === currentUserId ? "我" : "TA";
      const d = x.date || (x.at ? x.at.slice(0, 10) : "");
      return `<span class="garden-log-item">${who} · ${d}</span>`;
    }).join("");

    main.innerHTML = `
      <div class="garden-scene">
        <div class="garden-pot">🪴</div>
        <div class="garden-plant" id="garden-plant-icon">${plant.stages[s.stageIdx]}</div>
      </div>
      <div class="garden-name">${plant.name}<span>${stageNames[s.stageIdx]}</span></div>
      <p class="garden-status">${s.status}</p>
      <div class="garden-progress"><div class="garden-progress-fill" style="width:${progress}%"></div></div>
      <p class="garden-progress-tip">${s.nextAt ? `再浇 ${Math.max(0, s.nextAt - s.waterDays)} 天就进入下一阶段` : "已经长成啦，继续一起照顾它"}</p>
      <div class="garden-stats">
        <div><strong>${s.waterDays}</strong><span>一起浇了几天</span></div>
        <div><strong>${s.mine}</strong><span>我浇了</span></div>
        <div><strong>${s.ta}</strong><span>TA 浇了</span></div>
      </div>
      <p class="garden-planted">种下于 ${plantedStr} · ${plant.desc}</p>
      <div class="garden-actions">
        <button type="button" class="garden-water" id="garden-water" ${s.myToday ? "disabled" : ""}>${s.myToday ? "💧 今天已浇过" : "💧 浇一次水"}</button>
        <button type="button" class="garden-change" id="garden-change">换一盆</button>
      </div>
      ${recent ? `<div class="garden-logs"><span>最近浇水</span>${recent}</div>` : ""}
      <div class="garden-picker" id="garden-picker" style="display:none;"></div>
    `;
    main.querySelector("#garden-water")?.addEventListener("click", async () => {
      const fresh = await gardenLoad();
      state = fresh.state; cloud = fresh.cloud;
      if (!state) return render();
      const log = Array.isArray(state.water_log) ? state.water_log.slice() : [];
      const today = gardenTodayKey();
      if (log.some(x => x.date === today && x.uid === currentUserId)) {
        showToast("今天已经浇过水啦，明天再来", "error");
        return render();
      }
      log.push({ uid: currentUserId, date: today, at: new Date().toISOString() });
      const next = { ...state, water_log: log };
      const synced = await gardenSave(next, cloud);
      state = next; cloud = synced;
      showToast("浇水成功 💧", "success");
      render();
    });
    main.querySelector("#garden-change")?.addEventListener("click", () => {
      const picker = main.querySelector("#garden-picker");
      picker.style.display = picker.style.display === "none" ? "flex" : "none";
      bindPicker();
    });
    bindPicker();
  }

  function bindPicker() {
    const picker = box.querySelector("#garden-picker");
    if (!picker) return;
    picker.innerHTML = PLANTS.map(p => `
      <button type="button" class="garden-choice" data-plant="${p.id}">
        <span>${p.icon}</span><strong>${p.name}</strong>
      </button>`).join("");
    picker.querySelectorAll(".garden-choice").forEach(btn => {
      btn.addEventListener("click", async () => {
        const plant = gardenPlantInfo(btn.dataset.plant);
        if (state && state.plant_type === plant.id) return;
        if (state) {
          const ok = await showConfirm(`换种「${plant.name}」？换盆后浇水记录会重新开始。`);
          if (!ok) return;
        }
        const next = {
          room_code: currentRoom,
          plant_type: plant.id,
          planted_at: new Date().toISOString(),
          water_log: []
        };
        const synced = await gardenSave(next, cloud);
        state = next; cloud = synced;
        showToast(`种下了 ${plant.name} ${plant.icon}`, "success");
        render();
      });
    });
  }

  render();
}

// ======================
// 感受此刻 · 心情卡片手账
// ======================
const NOTE_STYLES = [
  { id: "zao",  mood: "躁", name: "躁动", en: "RESTLESS", tag: "有点烦躁", box: "躁的箱子", color: "#944fcc" },
  { id: "qing", mood: "轻", name: "轻盈", en: "LIGHT",    tag: "轻轻松松", box: "轻的箱子", color: "#ed77d8" },
  { id: "tong", mood: "痛", name: "疼痛", en: "ACHING",   tag: "有点难过", box: "痛的箱子", color: "#5874f1" },
  { id: "ran",  mood: "燃", name: "燃起", en: "BURNING",  tag: "热血上头", box: "燃的箱子", color: "#e90101" },
  { id: "kong", mood: "空", name: "放空", en: "EMPTY",    tag: "放空一下", box: "空的箱子", color: "#00ba73" },
  { id: "mo",   mood: "漠", name: "漠然", en: "NUMB",     tag: "淡淡的",   box: "漠的箱子", color: "#28b4c3" },
  { id: "nuan", mood: "暖", name: "温暖", en: "WARM",     tag: "暖暖的",   box: "暖的箱子", color: "#ff4e00" }
];
const NOTE_LEGACY_STYLE = { tsuki: "kong", louis: "nuan", miles: "qing", momo: "nuan", owl: "mo", whale: "tong" };
// 从用户提供的 7 张截图直接抠出并矢量化（透明眼睛镂空，fill-rule: evenodd）
const MOOD_MONSTER_PATHS = {
  zao: { vb: "0 0 375 392", d: "M117.21,8.98C130.12,14.74,139.71,23.75,148,35c.33,1.32,.66,2.64,1,4c5.26-2.63,7.46-6.34,11-11c7.4-8.16,16.72-15.16,27.88-16.45c16.89-.46,28.09,6.26,40.21,17.58c3.85,3.79,7.36,7.8,10.91,11.87c.66,.33,1.32,.66,2,1c.66-1.65,1.32-3.3,2-5c1.36-2.2,2.78-4.37,4.25-6.5c.75-1.1,1.5-2.21,2.27-3.34c6.28-7.99,13.77-11.37,23.73-13.03c7.81-.21,12.41,2.38,18.75,6.87c12.62,13.06,21.24,30.12,27.1,47.2c3.09,8.4,3.09,8.4,6.96,10.3c1.3,.17,2.6,.33,3.94,.5c14.5,4.07,27.02,10.44,35.19,23.5c3.93,7.6,3.87,16.55,1.69,24.69c-7.17,14.57-17.45,22.88-32.54,28.07c-3.1,.96-6.22,1.86-9.34,2.74c10.21,5.64,10.21,5.64,13.98,7.35c9.81,4.44,17.55,11.03,24.02,19.65c1.8,8.98,.62,13.97-3.56,22c-8.42,10.36-22.71,15.4-35.44,18c0,.66,0,1.32,0,2c.87,.39,1.74,.78,2.64,1.18C342,235.39,353.75,244.79,360,261c2.02,9.61,2.39,20.07-2,29c-.56,1.15-1.11,2.31-1.69,3.5c-.43,.83-.86,1.65-1.31,2.5c-.66,0-1.32,0-2,0c-.33,1.32-.66,2.64-1,4c-2.5,2.31-2.5,2.31-6,5c-1.4,1.15-2.8,2.31-4.25,3.5c-5.79,4.27-11.64,7.34-18.39,9.86c-9.86,3.77-9.86,3.77-12.42,8.2c-.31,1.47-.62,2.93-.94,4.44c-.78,2.24-1.59,4.47-2.44,6.69c-.39,1.07-.78,2.15-1.18,3.26c-1.44,3.18-3.15,5.39-5.38,8.05c-.99,1.65-1.98,3.3-3,5c-5.03,7.3-12.72,12.37-20.94,15.5c-11.79,1.45-21.61,.77-32.06-5.5c-8.88-10.73-14-21.93-14-36c-.66,0-1.32,0-2,0c-.66,1.65-1.32,3.3-2,5c-1.11,1.88-2.25,3.73-3.44,5.56c-.59,.93-1.19,1.86-1.81,2.82c-1.51,2.26-3.12,4.45-4.75,6.62c-.66,0-1.32,0-2,0c-.66,1.32-1.32,2.64-2,4c-8.27,8.89-17.35,14.63-29.69,15.31c-9.61-.1-16.72-4.7-24.31-10.31c-.66-1.32-1.32-2.64-2-4c-.99-.33-1.98-.66-3-1c-2.06-2.96-4.05-5.96-6-9c-.85-1.07-1.69-2.14-2.56-3.25c-2.91-4.48-4.52-9.01-6.23-14.05c-.4-.89-.8-1.78-1.21-2.7c-.99-.33-1.98-.66-3-1c-.56,.89-1.11,1.77-1.69,2.69c-2.23,3.2-4.49,5.62-7.31,8.31c-1.22,1.26-2.43,2.52-3.69,3.81c-13.79,13.77-30.7,24.63-48.13,33.14c-2.77,1.36-5.53,2.74-8.27,4.16C41.83,386.51,41.83,386.51,32,385c-2.82-4.23-2.38-6.95-2-12c1.23-3.37,2.58-6.7,4-10c2.24-6.43,4.32-12.92,6.43-19.4c2.1-6.15,4.53-12.16,6.95-18.2c1.51-4.1,2.65-8.14,3.62-12.4c-.56-.11-.56-.11-3.37-.69c-9.31-2.64-17-7.53-24.63-13.31c0-.66,0-1.32,0-2c-1.32-.66-2.64-1.32-4-2c-7.81-8.65-11.5-17.97-12.17-29.71c.8-15.67,7.65-26.38,18.9-36.83c3.72-2.8,7.36-4.48,11.65-6.27c1.43-.61,2.86-1.21,4.33-1.83c1.09-.45,2.17-.9,3.29-1.36c-1.15-.42-2.31-.84-3.5-1.27C29.18,213,18.68,208.46,12.06,196.5C9.82,187,9.4,175.79,14,167c7.4-8.58,16.93-13.61,28-16c1.98,0,3.96,0,6,0c0-.66,0-1.32,0-2c-1.26-.35-2.52-.7-3.81-1.06c-11.64-4.35-23.88-12.2-29.25-23.75c-3.56-9.54-3.96-18.81-.85-28.63C19.23,84.4,27.2,78.63,38.36,74.19C45.89,71.73,53.11,71,61,71c.3-1.78,.61-3.55,.92-5.38c6.82-39,6.82-39,23.08-51.62c4.69-2.31,4.69-2.31,9-4c7.46-2.99,15.45-3.39,23.21-1.02ZM259.75,142.63c-4.1,6.79-5.22,14.69-6.75,22.37c-.43,1.77-.87,3.55-1.31,5.38c-1.19,7.99-1.22,13.47,3.56,20.18c4.38,4.02,7.26,5.34,13.19,5.75c5.79-.39,8.74-1.75,13.1-5.49c7.89-9.06,8.92-28.29,9.46-39.82c-1.73-5.29-4.16-8.97-8-13c-8.49-4.24-16.97-2.38-23.25,4.63ZM174,141c-5.21,5.86-6.43,9.94-6.26,17.71c.43,5.49,1.66,10.71,3.01,16.04c.25,1.07,.51,2.14,.77,3.25c1.86,7.56,3.84,14.41,9.54,20c5.27,2.67,9.11,2.54,14.94,2c5.57-3.34,7.22-5.21,10-11c.45-8.79-.57-16.78-2.31-25.37c-.22-1.14-.43-2.28-.65-3.45c-1.62-8.24-3.38-14.6-10.04-20.18c-6.83-2.99-12.41-2.34-19,1Z" },
  qing: { vb: "0 0 374 396", d: "M53,11c1.33,.23,2.67,.45,4.04,.68C79.78,15.98,101.98,26.62,120,41c.97,.77,1.95,1.54,2.95,2.33c5.34,4.28,10.3,8.73,15.05,13.67c.8,.76,1.61,1.53,2.44,2.31C145.63,64.75,150.19,69.98,153,77c.99,.33,1.98,.66,3,1c12.98,17.52,21.6,39.66,28.09,60.29C185,141,185,141,186,142c2.22-7.75,3.93-15.45,5.38-23.37C195.64,95.99,201.43,74.42,210,53c.41-1.42,.83-2.85,1.25-4.31C215.01,38.62,220.41,30.55,229,24c1.07-.87,2.15-1.73,3.25-2.62c16.16-10.24,34.36-11.73,53-11.82c1.41-.01,2.82-.02,4.27-.03C302.93,9.64,315.74,11.35,328,17c.96,.43,1.93,.86,2.92,1.31c15.69,7.34,25.45,18.5,32,34.64c5.63,15.88,4.46,32.9,4.33,49.49c-.01,3.03-.02,6.06-.04,9.09c-.04,9.82-.12,19.65-.21,29.47c-.02,1.69-.03,3.38-.05,5.12c-.22,23.77-.53,47.53-.88,71.29c-.09,5.76-.16,11.52-.24,17.28c-.06,5.02-.14,10.04-.22,15.06c-.03,2.25-.06,4.5-.09,6.75c-.38,29.69-.38,29.69-5.52,41.5c-.36,.92-.72,1.85-1.09,2.8c-2.72,6.87-6.02,12.93-9.91,19.2c-.33,.99-.66,1.98-1,3c-.66,.33-1.32,.66-2,1c-.99,1.65-1.98,3.3-3,5c-1.42,1.7-2.88,3.37-4.37,5c-.38,.41-.38,.41-2.28,2.5c-24.67,26.23-58.99,40.41-94.66,42.31c-26.69,.72-54.32-.87-79.69-9.81c-1.4-.48-2.79-.95-4.23-1.44c-7.9-2.81-14.76-5.98-21.77-10.56c-.45-.27-.45-.27-2.7-1.65c-6.51-4.01-12.48-8.38-18.3-13.35c0-.66,0-1.32,0-2c-1.32-.66-2.64-1.32-4-2c-2.36-1.97-4.7-3.96-7-6c-.16,1.34-.33,2.68-.5,4.06c-1.53,7.71-5.67,14.17-9.5,20.94c-1,1.87-2,3.75-3,5.63c-3.43,6.26-7.17,12.34-11,18.37c-.66,1.08-1.31,2.15-1.99,3.26C76,387,76,387,72,389c-5.46-.07-8.95-.32-13.56-3.31C56,383,56,383,55,379c-.99-.33-1.98-.66-3-1c-10.25-16.94-17.43-35.08-23-54c-.22-.73-.22-.73-1.34-4.43c-4.95-16.89-7.56-34.1-9.85-51.51c-.16-1.26-.33-2.53-.5-3.84c-.97-7.63-1.63-15.24-2.09-22.93c-.25-3.72-.66-7.4-1.16-11.1c-2.63-21.52-3.61-43.24-4.62-64.88c-.07-1.36-.13-2.73-.2-4.14C7.8,130.12,7.24,99.08,7,68c-.01-1.3-.02-2.6-.03-3.94c-.07-7.66-.12-15.32-.14-22.98c-.01-2.36-.02-4.72-.04-7.08c-.02-3.24-.02-6.48-.02-9.72c0-1.82-.01-3.65-.01-5.53C6.98,14.44,7.47,11.02,9,7c10.54-5.27,32.59,1.99,44,4ZM222,251c-4.27,7.21-3.74,15.87-3,24c1.6,4.69,3.05,7.05,6.5,10.5c5.16,2.21,10.04,2.46,15.5,1.5c5.45-3.44,8.37-6.77,10-13c.66-8.2,1.04-16.64-3-24c-10.04-6.56-17.09-7.45-26,1Zm60.72,.31c-3.09,4.83-2.33,10.11-2.28,15.69c-.03,1.18-.05,2.35-.07,3.56c.01,8.57,.01,8.57,2.85,12.57c7.24,4.88,7.24,4.88,12.22,4.81c4.72-.97,7.08-1.63,10.56-4.94c4.36-8.87,4.2-19.25,1.81-28.69c-2.48-4.54-4.92-6.68-9.81-8.31c-6.67-.43-10.39,.35-15.28,5.31Z" },
  tong: { vb: "0 0 402 396", d: "M241,25c5.13,4.67,9.84,9.45,14,15c5.87-.55,11.15-2.23,16.72-4.06c7.29-2.09,14.55-2.15,22.09-2.19c.52-.01,.52-.01,3.12-.06C307.74,33.63,315.86,35.8,324,43c14.88,16.71,20.78,38.42,19.81,60.5c.03,.74,.03,.74,.19,4.5c5,3,5,3,9.25,4.81c18.44,8.49,30.22,23.39,38.13,41.69c1.74,5.91,2.44,11.39,2.62,17.5c.06,1.23,.13,2.45,.19,3.72C394.87,197.96,386.97,214,372,230c-3.24,2.84-5.76,4.34-9.79,6.13C358,240,358,240,357.33,243.71c-.11,4.77,.04,9.46,.3,14.23c.93,22.91-2.16,40.21-16.38,58.62c-.37,.4-.37,.4-2.25,2.44c-.66,0-1.32,0-2,0c0,.66,0,1.32,0,2c-15.57,11.33-31.99,16.19-51,16.13c-1.05,0-2.11,0-3.2,.01c-4.35-.01-8.5-.09-12.8-.84c-3-.3-3-.3-7,2.7c-.66,0-1.32,0-2,0c-.33,.99-.66,1.98-1,3c-2.07,1.87-2.07,1.87-4.69,3.88c-2.83,2.19-5.61,4.38-8.31,6.75c-12.96,10.25-24.84,14.29-41,13.37c-19.67-2.48-38.95-7.92-57.04-16.03C146,349,146,349,141,350c-1.71,1.62-3.37,3.3-5,5c-2.33,1.67-4.67,3.33-7,5c-1.69,1.64-3.35,3.31-5,5c-2.65,2.35-5.32,4.68-8,7c-1.28,1.13-2.56,2.27-3.87,3.44c-14.6,12.6-14.6,12.6-20.5,12.44C87,387,87,387,84.86,384.79c-1.83-2.75-3.09-5.29-4.3-8.36c-.42-1.06-.84-2.12-1.27-3.22c-.43-1.1-.85-2.2-1.29-3.33c-.43-1.08-.85-2.16-1.29-3.27c-1.25-3.2-2.49-6.4-3.71-9.61c-.69-1.79-1.38-3.58-2.09-5.42c-2.23-6.52-3.92-13.06-5.47-19.77c-.31-1.3-.61-2.61-.92-3.95c-3.02-13.38-5.28-27.03-5.65-40.77C58,283,58,283,54.94,280.62c-1.3-.58-2.6-1.15-3.94-1.74c-18.25-8.72-31.55-23.98-38.94-42.77c-7.92-23.15-7.41-48.77,2.75-71.05C23.92,146.96,35.84,131.7,54,122c2.68-1.65,5.35-3.31,8-5c-.39-4.26-1-8-2.37-12.06c-5.81-17.64-9.53-40.07-.88-57.25C61.22,43.02,63.51,39.93,68,37c.97-.68,1.94-1.36,2.94-2.06c14.47-6.91,31.86-8.52,47.43-4.58C123,32,123,32,128.31,34.75C133,37,133,37,138,36c2.21-2.07,2.21-2.07,4.38-4.69C168.08,1.54,210.59,1.56,241,25ZM167,141c-1.56,4.67-1.22,6.54,.94,11c3.29,4.29,6.94,7.51,11.06,11c0,.66,0,1.32,0,2c-1.65,.99-3.3,1.98-5,3c-4.03,2.5-6.1,4.13-9,8c-1.09,5.45-.77,6.48,2,11c3.88,1.94,6.67,1.45,11,1c12.28-4.93,25.07-12.16,35-21c.94-3.06,.94-3.06,1-6c-.66-.99-1.32-1.98-2-3c-.99,0-1.98,0-3,0c0-.66,0-1.32,0-2c-.82-.33-.82-.33-5-2c-.66-1.32-1.32-2.64-2-4c-3.48-2.25-3.48-2.25-7.75-4.56c-1.4-.77-2.79-1.53-4.23-2.32c-.67-.35-.67-.35-4.02-2.12c-1.06-.58-2.13-1.16-3.23-1.75c-6-2.7-10.63-2.1-15.77,1.75Zm111,8c0,.66,0,1.32,0,2c-1.65,.33-3.3,.66-5,1c0,.66,0,1.32,0,2c-1.65,.66-3.3,1.32-5,2c-3.81,2.75-3.81,2.75-7,6c0,1.98,0,3.96,0,6c.66,.33,.66,.33,4,2c0,.66,0,1.32,0,2c1.98,.66,3.96,1.32,6,2c0,.66,0,1.32,0,2c9.27,6.53,20.49,14.34,32.19,13.81C307,189,307,189,311,186c1-5,1-5-.62-8.56c-2.29-3.31-4.11-5.18-7.38-7.44c-1.05-.74-2.1-1.48-3.19-2.25C297,166,297,166,295,166c2.82-3.35,5.62-6.63,8.75-9.69c4.06-4.17,4.25-6.4,4.25-12.31c-1.69-2.87-1.69-2.87-4-5c-9.81,0-18.02,4.68-26,10Z" },
  ran: { vb: "0 0 378 395", d: "M201.98,31.58c13.52,8.14,25.92,17.54,37.55,28.17c2.5,2.27,5.04,4.48,7.6,6.69c1.27,1.17,2.55,2.35,3.87,3.56c0,.66,0,1.32,0,2c.66,0,1.32,0,2,0c6.35,7.3,11.34,15.55,16,24c4.25-6.15,7.82-12.31,11.19-19C298.36,41.67,298.36,41.67,312,35c4.47-1.12,6.84-1.62,10.95,.57c31.49,25.14,42.06,94.83,46.68,131.38c4.84,45.15,2.11,98.03-27.22,135.12c-.8,.96-1.59,1.93-2.41,2.93c-.87,1.08-1.74,2.16-2.63,3.28C308.31,343.7,265.91,356.12,222,361c-21.92,2.07-43.58,1.3-65.4-1.25c-1.1-.12-2.2-.25-3.33-.38c-2.21-.25-4.41-.51-6.62-.79c-7.03-.78-10.35-.31-15.98,4.2c-.88,.73-1.76,1.46-2.67,2.22c-29.97,22.47-29.97,22.47-46,23c-5-3-5-3-6-4c-.46-8.08,.02-15.66,1.55-23.61c1.19-8.97,1.22-18.53-.55-27.39c-2.22-1.99-2.22-1.99-5.06-3.87C66.95,325.69,62.41,322.16,58,318c0-.66,0-1.32,0-2c-.66,0-1.32,0-2,0c-2.42-2.62-4.72-5.27-7-8c-.71-.81-1.42-1.62-2.14-2.45C36.22,293.1,29.22,279.06,23,264c-.55-1.31-1.09-2.61-1.66-3.96c-6.01-15.13-9.17-30.87-11.59-46.91c-.08-.54-.08-.54-.49-3.28c-2.29-16.06-2.5-32.15-2.51-48.35c0-1.09,0-2.18-.01-3.3c0-71.23,0-71.23,11.76-87.7c3.92-3.92,7.13-4.83,12.5-4.94c24.41,.57,42.77,24.74,58.41,40.79c2.18,2.23,4.38,4.44,6.59,6.65c.1-.87,.2-1.74,.3-2.63c9.47-81.48,9.47-81.48,26.39-99.58c20.41-15.78,61.38,10.59,79.29,20.79ZM166,154c-3,3-3,3-3.75,6.56c.97,5.77,3.56,8.17,7.59,12.24C172,175,172,175,174,178c-1.55,1.03-3.09,2.06-4.69,3.13c-4.12,2.9-7.56,5.56-10.31,9.87c0,6,0,6,2.5,8.94c4.62,2.72,6.32,2.39,11.5,1.06c12.03-4.01,22.12-11.17,32-19c1.55-3.1,1.29-5.58,1-9c-6.51-9.96-21.3-16.72-32-21c-3,0-3,0-8,2Zm92.81,9.13c-4.38,6.03-6.01,10.51-5.37,18c2.21,6.9,5.25,10.34,11.25,14.31c5.48,1.98,9.51,2.15,15.31,1.56c5.67-2.72,8.99-5.47,12-11c1.82-5.46,1.34-10.59,0-16.12c-3.42-6.64-8.16-10.14-15-12.88c-8.18-.58-12.34,.39-18.19,6.13Z" },
  kong: { vb: "0 0 393 388", d: "M210.16,16.02c2.21,.44,4.41,.88,6.62,1.33c1.27,.25,2.54,.51,3.85,.77c14.55,2.93,29.11,5.84,43.67,8.75c5.54,1.11,11.09,2.22,16.63,3.33c70.01,14.03,70.01,14.03,95.69,18.68c4,1.32,5.81,2.8,8.38,6.12c.56,4.51,.93,7.56-1.58,11.46c-2.95,3.1-6.11,5.29-9.67,7.67c-1.43,.96-2.87,1.93-4.35,2.92c-.72,.49-.72,.49-4.4,2.95c-2.56,1.77-5.13,3.54-7.69,5.31c-6.27,4.32-12.59,8.55-18.93,12.75c-7.26,4.82-14.42,9.74-21.47,14.85c-2.93,2.1-5.91,4.1-8.91,6.09c-8.7,5.95-17.37,11.95-26,18c-6.23,4.35-12.48,8.67-18.81,12.88c-9.04,6-18.08,12.03-26.75,18.56C233,171,233,171,229.73,172.85c-3.8,2.19-7.3,4.59-10.85,7.15c-1.18,.85-2.36,1.69-3.58,2.56c-.54,.4-.54,.4-3.3,2.44c-.95,.68-1.89,1.36-2.87,2.06C207,189,207,189,206,193c1.9,5.18,3.01,6.01,8,9c3.12,.82,3.12,.82,6.72,1.47c.69,.13,.69,.13,4.18,.77c1.52,.27,3.04,.54,4.6,.82c3.35,.62,6.69,1.23,10.04,1.85c.91,.16,.91,.16,5.54,1c9.79,1.79,19.56,3.65,29.34,5.5c3.46,.65,6.91,1.3,10.36,1.96c31.71,5.98,31.71,5.98,46.91,8.98c3.45,.68,6.91,1.33,10.36,1.98c2.22,.43,4.43,.86,6.64,1.3c1.9,.36,3.8,.72,5.76,1.1C359,230,359,230,363,234c2.19,4.38,1.08,8.72-.25,13.24c-5.88,15.58-12.47,30.05-21.25,44.2c-.62,.99-1.23,1.99-1.87,3.01C335.48,301.01,330.92,307,326,313c-1.11,1.53-2.23,3.05-3.37,4.63c-.87,1.11-1.74,2.22-2.63,3.37c-.66,0-1.32,0-2,0c-.66,1.32-1.32,2.64-2,4c-1.86,2.03-3.79,4-5.75,5.94c-1.03,1.02-2.05,2.04-3.11,3.09c-2.96,2.8-5.98,5.41-9.14,7.97c-.96,.78-1.92,1.56-2.9,2.36c-7.99,6.29-16.24,11.67-25.1,16.64c-1.06,.61-2.12,1.21-3.22,1.84c-16.27,8.72-34.5,14.02-52.78,16.16c-1.92,.23-3.84,.45-5.81,.69C168.43,382.33,126.8,374.7,96,348c-5.68-5.14-9.75-10.67-14-17c-3,3-3,3-5.94,8.13C57.25,371.87,57.25,371.87,45,378c-5.08-.27-6.82-.86-11-4c-1.43-3.68-2.61-7.22-3.69-11c-.34-1.17-.67-2.34-1.02-3.55C9.89,289.9,.35,210.7,13.2,139.13c.8-5.13,.8-5.13,.79-9.47c.01-3.71,.6-6.01,2.01-9.41C18,115,18,115,18,111c.66,0,1.32,0,2,0c.1-.76,.21-1.53,.31-2.31c.93-4.98,2.34-9.81,3.69-14.69c.33-1.65,.66-3.3,1-5c1.32-1.32,2.64-2.64,4-4c1.61-2.92,3.14-5.89,4.63-8.87C39.69,64.38,46.82,53.56,56,44c.66,0,1.32,0,2,0c0-.66,0-1.32,0-2c.66,0,1.32,0,2,0c.33-.99,.66-1.98,1-3C101.27,.04,159.88,5.9,210.16,16.02ZM244,57c-2.16,4.33-2.49,6.25-2,11c1.88,3.44,1.88,3.44,4,6c.66,0,1.32,0,2,0c1.58,4.33,2.66,8.4,3,13c-2,4-2,4-4.81,5.31C243,93,243,93,238,92c-1.95-2.43-1.95-2.43-3.69-5.44C231.1,81.1,231.1,81.1,229,79c-5,0-5,0-10,2c-3.39,5.53-3.32,9.74-2,16c3.62,7.54,11.03,11.82,18,16c7.41,1.85,12.99,1.09,20-2c8.51-6.01,13.46-12.82,16-23c.74-12.06-2.63-20.76-10-30c-3.12-3.12-3.12-3.12-6-5c-5.49,0-6.85,.68-11,4Zm-54.81,49.06c-2.73,3.66-3.34,5.37-3.19,9.94c1.6,3.37,3.27,6.7,5,10c1,3.81,1,3.81,1,7c-3,5-3,5-6.19,5.81c-.93,.06-1.85,.13-2.81,.19c-5.69-9.36-5.69-9.36-7.69-13.5C174,123,174,123,171,121c-7.98-.79-7.98-.79-11.5,1.94c-2.56,5.22-3.13,9.51-1.72,15.22C161.53,149,167.57,156.7,178,162c6.08,1.77,10.24,.45,16-2c7.68-4.93,12.6-10.51,16-19c.21-2.93,.31-5.87,.31-8.81c.02-1.54,.04-3.07,.05-4.65c-.63-7.97-3.84-14.03-8.36-20.54c-4.7-3.53-7.8-4.62-12.81-.94Z" },
  mo: { vb: "0 0 404 393", d: "M253,12c10.01,9.69,10.66,18.27,11.25,31.75c-.04,6.06-1.23,11.7-2.52,17.6c-.98,4.88-1.39,9.68-1.73,14.65c.99,0,1.98,0,3,0c.33-1.32,.66-2.64,1-4c.66,0,1.32,0,2,0c.66-1.32,1.32-2.64,2-4c5.56-8,11.25-15.96,18-23c.66,0,1.32,0,2,0c.66-1.32,1.32-2.64,2-4c10.75-10.34,23.71-18.89,38.75-20.69c12.4,1.63,21.84,3.28,31.06,12.5c6.96,10.15,7.3,19.43,5.79,31.36c-3.37,16.31-13.98,30.9-27.47,40.39c-.85,.6-1.69,1.2-2.56,1.82C333,108,333,108,328,110c-.33,.66-.66,1.32-1,2c1.69,.33,3.38,.65,5.12,.99c2.25,.44,4.5,.88,6.76,1.32c1.1,.22,2.21,.43,3.35,.65c10.03,1.97,19.34,3.95,27.77,10.04c0,.66,0,1.32,0,2c1.65,.66,3.3,1.32,5,2c5.12,3.63,7.85,7.62,11,13c.33,.46,.33,.46,1.98,2.79c2.2,3.5,3.44,6.78,4.71,10.71c.21,.63,.21,.63,1.26,3.84c3.89,13.53,2.12,25.61-4.39,37.93C384.11,206.8,375.42,212.82,365,216c-19.35,3.87-38.13-2.61-56.41-8.59c-7.43-2.29-14.97-3.89-22.59-5.41c-1.41-.29-2.82-.58-4.27-.87c-17.6-3.39-36.36-5.97-52.73,2.87c-3.48,3.48-5.31,5.5-7,10c.66,1.32,1.32,2.64,2,4c0,.99,0,1.98,0,3c.88,.14,1.76,.27,2.66,.41c2.95,.52,5.86,1.25,8.76,2c8.5,2.16,17.15,3.33,25.83,4.61c22.7,3.49,44.27,10.7,63.75,22.98c.51,.31,.51,.31,3.06,1.88c12.48,9.02,21.89,20.52,24.43,36.15c1.46,13.18-2.94,21.39-10.53,31.89C340,323,340,323,336,324c-.66,1.32-1.32,2.64-2,4c-.99,.33-1.98,.66-3,1c0,.66,0,1.32,0,2c-.99,0-1.98,0-3,0c0,.66,0,1.32,0,2c-2.39,.96-4.79,1.91-7.18,2.86c-2.45,.99-4.86,2.09-7.26,3.2c-40.58,14.14-90.1-.06-130.49-8.94c-20.17-4.38-40.35-7.25-61.01-7.49c-1.17-.04-2.34-.08-3.55-.12c-12.39-.12-22.02,3.32-31.01,11.87c-4.48,4.7-8.35,9.73-12.06,15.06C69.94,357.18,64.3,364.88,58,372c-.66,0-1.32,0-2,0c-.33,.99-.66,1.98-1,3c-9.83,7.6-19.53,11.42-32,10c-6.78-3.01-11.73-9.47-15-16c-1.2-9.37,2.1-16.24,7-24c2.49-2.67,2.49-2.67,5-5c.66-.66,.66-.66,4-4c0-1.65,0-3.3,0-5c-.99-.33-1.98-.66-3-1c-1-4-1-4,0-7c.99,0,1.98,0,3,0c0-.66,0-1.32,0-2c1.65,.66,3.3,1.32,5,2c.33-1.32,.66-2.64,1-4c1,5,1,5,0,7c.66,0,1.32,0,2,0c.33-1.32,.66-2.64,1-4c1.65,.66,3.3,1.32,5,2c3.12-1.82,3.12-1.82,6.44-4.56c1.09-.89,2.18-1.78,3.31-2.69c1.07-.91,2.14-1.82,3.25-2.75c.53-.43,.53-.43,3.19-2.61c10.18-8.67,17.19-20.35,20.56-33.26c2.21-27.64-10.93-48.11-25.23-70.57C34.3,183.64,20.43,158.05,15,130c-.24-1.23-.48-2.45-.72-3.72c-3.35-21.07-1.95-43.47,8.53-62.34c1.05-1.3,2.11-2.6,3.19-3.94c.66-.81,1.31-1.63,1.99-2.47C39.25,44.23,54.6,35.24,72,33c22.7-1.42,43.48,2.77,61,18c1.01,.74,2.02,1.49,3.06,2.25c12.63,11.82,21.22,29.36,22.08,46.61c.46,15.61-.23,29.95-4.14,45.14c-1.02,4.06-1.17,7.45-1.19,11.63c-.01,1.33-.03,2.66-.04,4.03C153,164,153,164,155,166c4-.12,4-.12,8-1c.66-1.32,1.32-2.64,2-4c.66,0,1.32,0,2,0c.66-1.32,1.32-2.64,2-4c.6-.97,1.19-1.93,1.8-2.93c8.33-13.62,11.21-27.16,11.48-43.01c.04-1.93,.07-3.87,.11-5.87c.02-1.01,.04-2.02,.05-3.07c.1-5.22,.21-10.44,.32-15.66c.22-10.49,.22-10.49,.32-15.61C183.43,53.14,185.06,36.59,196,22c.66,0,1.32,0,2,0c.66-1.32,1.32-2.64,2-4c13.61-11.11,37.35-15.2,53-6Zm-5,133c-.71,6.68,1.11,10.59,5,16c7.26,5.15,14.13,7.51,23,7c4.46-1.28,8.14-2.43,12-5c0-.66,0-1.32,0-2c.66,0,1.32,0,2,0c3.2-5,4-6.82,4-13c-6.39-4.26-15.53-3.44-23.06-4.06c-.53-.05-.53-.05-3.18-.28c-14.63-1.22-14.63-1.22-19.76,1.34Zm74,13c-3.33,5.56-3.51,7.69-3,14c1.66,5.23,3.83,8.44,8,12c4.6,2.3,7.87,2.79,13,3c8.77-2.92,12.84-6.8,17-15c-7.22-3.72-14.43-7.05-22-10c-1.61-.74-3.22-1.49-4.87-2.25C326,158,326,158,322,158ZM23,327c1,2,1,2,1,2Zm1,2c1,2,1,2,1,2Z" },
  nuan: { vb: "0 0 383 396", d: "M149,23c.52,.33,.52,.33,3.13,2c10.51,7.32,19.86,15.92,28.87,25c.9,.89,1.79,1.77,2.72,2.68c4.65,4.61,9.23,9.16,13.28,14.32c5.91-1.18,7.35-3.37,11.16-7.79C218.1,47.96,228.89,37.87,241,29c.9-.67,1.81-1.33,2.74-2.02c17.06-12.22,34.24-19.4,55.51-19.29c.55,0,.55,0,3.34,.01C320.44,7.96,335.07,12.75,349,24c.4,.32,.4,.32,2.44,1.94C365.35,37.59,373.59,55.2,376,73c1.12,25.05-5.51,43.17-21,63c-1.2,1.55-2.4,3.1-3.63,4.7c-4.74,5.9-9.96,11.27-15.31,16.61c-.5,.5-.5,.5-3.03,3.04C311.04,182,311.04,182,305,182c2.42,4.84,4.41,5.69,9.06,8.31c6.1,3.55,11.49,7.23,16.94,11.69c1.69,1.27,3.37,2.54,5.06,3.81c1.3,1.05,2.6,2.11,3.94,3.19c0,.66,0,1.32,0,2c1.32,.66,2.64,1.32,4,2c14.32,15.71,18.72,36.14,18,57c-1.65,20.59-6.02,41.02-20,57c-.66,0-1.32,0-2,0c-.66,1.32-1.32,2.64-2,4c-5.08,4.85-9.72,8.81-16,12c-.97,.53-1.95,1.07-2.95,1.62c-50.04,26.59-116.31,12.88-169.18,3.26c-21.85-3.87-21.85-3.87-30.31,.87c-.94,.51-1.89,1.02-2.87,1.55C102.51,359.27,95.1,376.35,88,391c-1.32,0-2.64,0-4,0c-2.33-2.93-2.33-2.93-4.81-6.87c-.45-.7-.45-.7-2.69-4.21c-.82-1.29-1.65-2.59-2.5-3.92c-1.11-1.53-2.23-3.05-3.37-4.62c-21.06-29.87-40.84-68.66-34.38-106.06C42.75,236.64,63.86,216.93,84,197c-2-5.01-2.79-6.05-6.81-9.19c-.99-.77-1.97-1.55-2.99-2.35c-.53-.41-.53-.41-3.2-2.46c-.53-.42-.53-.42-3.23-2.52c-5.02-3.9-10.07-7.7-15.27-11.35C45.82,164.31,39.94,158.68,34,153c-1.42-1.34-2.85-2.68-4.31-4.06C12.71,130.81,6.4,108.81,6.75,84.3C7.47,71.74,12.63,61.61,19,51c.66,0,1.32,0,2,0c.66-1.32,1.32-2.64,2-4C38.73,25.41,61.54,10.8,87.94,6.13C110.17,5.58,130.57,10.32,149,23Zm42.31,213.13c-3.53,4.13-5.36,7.82-7.31,12.87c-.33,.83-.33,.83-2,5c-.58,7.16-.58,14.22,2,21c.66,0,1.32,0,2,0c.66,1.32,1.32,2.64,2,4c3.96,1.14,6.32,1.22,10.25-.06c3.36-2.37,4.23-4.13,5.75-7.94c.22-3.54,.22-3.54,.06-7.19c-.27-6.5-.27-6.5,1.94-9.81c6,0,6,0,11,3c1.83,3.75,2.09,6.93,2.5,11.13C220,273,220,273,222,277c5,3,5,3,11,3c5.58-3.16,5.58-3.16,7-6c1.76-12.01,.44-22.45-6-33c-8.12-8.12-15.82-10.69-27-11.25c-6.98,.35-10.37,1.87-15.69,6.38ZM269,240c0,.66,0,1.32,0,2c-.66,0-1.32,0-2,0c-5.2,9.36-7.79,19.71-5.19,30.31C263,275,263,275,266,279c3.88,1.29,6.92,1.31,11,1c3.88-2.36,4.93-3.87,7-8c.29-3.57,.38-7.11,.46-10.69C285,258,285,258,289,254c3.63-.37,3.63-.37,7,0c3.08,3.08,2.67,6.49,3.19,10.75c1.37,8.7,1.37,8.7,5.06,13.38c4.21,2.1,6.13,2.86,10.75,1.87c3.68-2.44,3.68-2.44,7-6c2.32-12.85,.21-24.64-6.94-35.44c-4.29-4.99-7.47-8.29-14.21-8.8c-12.62-.25-22.17,1.68-31.85,10.24Z" },
};
function moodMonsterSvg(id, color) {
  const m = MOOD_MONSTER_PATHS[id] || MOOD_MONSTER_PATHS.zao;
  return `<svg viewBox="${m.vb}" aria-hidden="true"><path d="${m.d}" fill="${color}" fill-rule="evenodd"/></svg>`;
}
const NOTE_BOOK_COLORS = ["#e8d8c3", "#d6e4d4", "#d8e2ef", "#f0d8d6", "#e6dff0"];
const NOTE_BOOK_FULL = 8;

function noteStyle(id) { return NOTE_STYLES.find(s => s.id === id) || NOTE_STYLES.find(s => s.id === NOTE_LEGACY_STYLE[id]) || NOTE_STYLES[4]; }
function noteMeta(r) { return r && r.meta && typeof r.meta === "object" && !Array.isArray(r.meta) ? r.meta : {}; }
function noteLocalDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function noteDateOf(r) { return noteMeta(r).note_date || noteLocalDate(r.created_at); }
function noteMonthOf(r) { return noteDateOf(r).slice(0, 7); }
function noteBoxOf(r) { return noteMeta(r).box || noteStyle(noteMeta(r).style).box; }
function notePrettyDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || "");
  if (!m) return dateStr || "";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const week = "日一二三四五六"[d.getDay()];
  return `${Number(m[1])} 年 ${Number(m[2])} 月 ${Number(m[3])} 日 · 周${week}`;
}
function noteTimeHM(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function normalizeNoteRows(rows) {
  return (rows || []).map(r => ({ ...r, meta: noteMeta(r) }));
}

function notesLocalKey() { return `notes_local_${currentRoom}_${currentUserId}`; }
function notesReadLocal() {
  try {
    const raw = localStorage.getItem(notesLocalKey());
    const arr = raw ? JSON.parse(raw) : [];
    return normalizeNoteRows(Array.isArray(arr) ? arr : []);
  } catch (_) { return []; }
}
function notesWriteLocal(rows) {
  try { localStorage.setItem(notesLocalKey(), JSON.stringify(rows)); } catch (_) {}
}

let notesMetaOk = undefined;

async function notesLoad() {
  try {
    const { data, error } = await client.from("notes")
      .select("id, user_id, content, is_shared, created_at, updated_at, meta")
      .eq("room_code", currentRoom)
      .or(`user_id.eq.${currentUserId},is_shared.eq.true`)
      .order("created_at", { ascending: false });
    if (error) throw error;
    notesMetaOk = true;
    return { rows: normalizeNoteRows(data || []), cloud: true, metaOk: true };
  } catch (e) {
    const msg = e?.message || "";
    const noColumn = e?.code === "42703" || e?.code === "PGRST204" || /meta/i.test(msg);
    if (noColumn) {
      try {
        const { data, error } = await client.from("notes")
          .select("id, user_id, content, is_shared, created_at")
          .eq("room_code", currentRoom)
          .or(`user_id.eq.${currentUserId},is_shared.eq.true`)
          .order("created_at", { ascending: false });
        if (error) throw error;
        notesMetaOk = false;
        return { rows: normalizeNoteRows(data || []), cloud: true, metaOk: false };
      } catch (_) {}
    }
    return { rows: notesReadLocal(), cloud: false, metaOk: notesMetaOk !== false };
  }
}

async function notesAdd(payload, cloud, metaOk) {
  const row = {
    id: (window.crypto?.randomUUID ? crypto.randomUUID() : "n-" + Date.now()),
    room_code: currentRoom,
    user_id: currentUserId,
    content: payload.content,
    is_shared: !!payload.isShared,
    created_at: new Date().toISOString(),
    meta: payload.meta || {}
  };
  if (!cloud) { notesWriteLocal([row, ...notesReadLocal()]); return { cloud: false, metaOk }; }
  try {
    const insert = {
      room_code: currentRoom, user_id: currentUserId,
      content: payload.content, is_shared: !!payload.isShared
    };
    if (metaOk) insert.meta = row.meta;
    const { error } = await client.from("notes").insert(insert);
    if (error) throw error;
    return { cloud: true, metaOk };
  } catch (_) {
    notesWriteLocal([row, ...notesReadLocal()]);
    return { cloud: false, metaOk };
  }
}

async function notesUpdate(id, patch, cloud, metaOk) {
  if (!cloud) {
    notesWriteLocal(notesReadLocal().map(r => r.id === id ? { ...r, ...patch } : r));
    return { cloud: false, metaOk };
  }
  const upd = {};
  if ("content" in patch) upd.content = patch.content;
  if ("is_shared" in patch) upd.is_shared = patch.is_shared;
  if (metaOk && "meta" in patch) upd.meta = patch.meta;
  if (!Object.keys(upd).length) return { cloud: true, metaOk };
  try {
    const { error } = await client.from("notes").update(upd).eq("id", id).eq("user_id", currentUserId);
    if (error) throw error;
    return { cloud: true, metaOk };
  } catch (_) {
    notesWriteLocal(notesReadLocal().map(r => r.id === id ? { ...r, ...patch } : r));
    return { cloud: false, metaOk };
  }
}

async function notesDelete(id, cloud) {
  if (!cloud) {
    notesWriteLocal(notesReadLocal().filter(r => r.id !== id));
    return false;
  }
  try {
    const { error } = await client.from("notes").delete().eq("id", id).eq("user_id", currentUserId);
    if (error) throw error;
    return true;
  } catch (_) {
    notesWriteLocal(notesReadLocal().filter(r => r.id !== id));
    return false;
  }
}

function noteTimeLabel(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return sameDay ? `今天 ${hm}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`;
}

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some(s => s.src === src)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function notesExportPdfLibs() {
  if (!window.html2canvas) {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
  }
  if (!window.jspdf) {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  }
}

async function showNotesDialog() {
  if (!currentRoom) return showToast("请先选聊天室，再记录此刻", "error");
  if (document.querySelector(".notes-overlay")) return;
  let { rows, cloud, metaOk } = await notesLoad();

  const customBoxesKey = `notes_boxes_${currentRoom}_${currentUserId}`;
  let customBoxes = [];
  try { customBoxes = JSON.parse(localStorage.getItem(customBoxesKey) || "[]") || []; } catch (_) {}

  const overlay = document.createElement("div");
  overlay.className = "profile-overlay notes-overlay";
  const box = document.createElement("div");
  box.className = "profile-box notes-box";
  box.innerHTML = `
    <button type="button" class="profile-close notes-close" aria-label="关闭">×</button>
    <div id="notes-view"></div>
  `;
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  const view = box.querySelector("#notes-view");
  const state = {
    view: "home",
    box: "all",
    search: "",
    editId: null,
    selectedId: null,
    style: NOTE_STYLES[4].id,
    moodPicked: false,
    boxName: NOTE_STYLES[4].box,
    draft: { title: "", content: "", date: noteLocalDate(), imageUrl: "", isShared: false },
    bookMonth: "",
    bookPage: 0,
    bookColor: NOTE_BOOK_COLORS[0]
  };

  const close = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  };
  const onKey = (e) => {
    if (state.view === "book" && e.key === "ArrowRight") { turnBookPage(state.bookPage + 1, "next"); return; }
    if (state.view === "book" && e.key === "ArrowLeft") { turnBookPage(state.bookPage - 1, "prev"); return; }
    if (e.key !== "Escape") return;
    if (state.view !== "home") { state.view = "home"; render(); }
    else close();
  };
  document.addEventListener("keydown", onKey);
  box.querySelector(".notes-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });

  function allBoxes() {
    const set = new Set([...NOTE_STYLES.map(s => s.box), ...customBoxes]);
    rows.forEach(r => { const b = noteBoxOf(r); if (b) set.add(b); });
    return [...set];
  }
  function bookMonths() {
    return [...new Set(rows.map(noteMonthOf).filter(Boolean))].sort().reverse();
  }
  function findRow(id) { return rows.find(r => r.id === id); }

  function cardHtml(r, opts = {}) {
    const meta = noteMeta(r);
    const style = noteStyle(meta.style);
    const mine = opts.mine !== undefined ? opts.mine : r.user_id === currentUserId;
    const title = meta.title || "";
    const dateStr = notePrettyDate(opts.date || noteDateOf(r));
    const boxName = meta.box || style.box;
    const img = meta.image_url || "";
    const signature = opts.signature || (mine ? (currentProfile?.username || "我") : "TA");
    return `
      <div class="note-card note-card--${style.id} ${opts.large ? "note-card-large" : ""} ${opts.preview ? "note-card-preview" : ""}">
        <div class="note-card-top">
          <span class="note-card-en">${escapeHtml(style.en)} · ${escapeHtml(style.mood)}</span>
          <span class="note-card-animal">${moodMonsterSvg(style.id, style.color)}</span>
        </div>
        <div class="note-card-date">${escapeHtml(dateStr)}</div>
        ${title ? `<div class="note-card-title">${escapeHtml(title)}</div>` : ""}
        <div class="note-card-body">${escapeHtml(r.content || "")}</div>
        ${img ? `<img class="note-card-img" src="${escapeHtml(img)}" alt="" loading="lazy" decoding="async">` : ""}
        <div class="note-card-foot">
          <span>${escapeHtml(boxName)}</span>
          <span>— ${escapeHtml(signature)} ${r.is_shared ? "💌" : "🔒"}</span>
        </div>
      </div>`;
  }
  function bindCardImages(root) {
    root.querySelectorAll(".note-card-img").forEach(img => {
      if (img.dataset.bound) return;
      img.dataset.bound = "1";
      const src = img.getAttribute("src");
      if (src) bindLazyThumb(img, src);
    });
  }

  function tipHtml() {
    if (!cloud) return `<div class="notes-cloud-tip">当前仅保存在本机；在 Supabase 执行建表 SQL 后可与 TA 同步</div>`;
    if (!metaOk) return `<div class="notes-cloud-tip">在 Supabase 执行一行 ALTER TABLE（见 README）后，卡片风格、配图、箱子与留言才能云端同步</div>`;
    return "";
  }

  function filteredRows() {
    const kw = state.search.trim().toLowerCase();
    return rows.filter(r => {
      if (state.box !== "all" && noteBoxOf(r) !== state.box) return false;
      if (!kw) return true;
      const m = noteMeta(r);
      return [r.content, m.title, m.box].some(v => (v || "").toLowerCase().includes(kw));
    }).sort((a, b) => (noteDateOf(b) || "").localeCompare(noteDateOf(a) || "") || (b.created_at || "").localeCompare(a.created_at || ""));
  }
  function bindCardClicks(root) {
    root.querySelectorAll(".note-card-btn").forEach(btn => {
      btn.addEventListener("click", () => { state.selectedId = btn.dataset.id; state.fromBook = false; state.view = "detail"; render(); });
    });
  }
  function gridHtml() {
    const list = filteredRows();
    return list.length ? list.map(r => `<button type="button" class="note-card-btn" data-id="${escapeHtml(r.id)}">${cardHtml(r)}</button>`).join("")
      : `<div class="notes-empty">${rows.length ? "这个纸箱里还没有卡片" : "还没有卡片，点「感受此刻」开始吧"}</div>`;
  }

  function renderHome() {
    const boxes = allBoxes();
    view.innerHTML = `
      <div class="notes-head">
        <h3>✨ 感受此刻</h3>
        <p class="notes-sub">选一种今天的心情，把这一刻排成卡片</p>
      </div>
      ${tipHtml()}
      <div class="notes-toolbar">
        <input type="search" id="notes-search" class="notes-search" placeholder="搜一搜纸箱里的记录…" value="${escapeHtml(state.search)}">
        <button type="button" class="notes-tool-btn" id="notes-open-book">📖 我的本子</button>
        <button type="button" class="notes-tool-btn notes-tool-primary" id="notes-compose-btn">✨ 感受此刻</button>
      </div>
      <div class="notes-boxes">
        <button type="button" class="notes-box-chip ${state.box === "all" ? "active" : ""}" data-box="all">全部</button>
        ${boxes.map(b => `<button type="button" class="notes-box-chip ${state.box === b ? "active" : ""}" data-box="${escapeHtml(b)}">${escapeHtml(b)}</button>`).join("")}
        <button type="button" class="notes-box-chip notes-box-new" id="notes-new-box">＋ 新建纸箱</button>
      </div>
      <div class="notes-grid" id="notes-grid">${gridHtml()}</div>
    `;
    bindCardImages(view);
    bindCardClicks(view);
    view.querySelector("#notes-search").addEventListener("input", (e) => {
      state.search = e.target.value;
      const grid = view.querySelector("#notes-grid");
      if (!grid) return;
      grid.innerHTML = gridHtml();
      bindCardImages(grid);
      bindCardClicks(grid);
    });
    view.querySelector("#notes-open-book").addEventListener("click", () => {
      state.view = "book";
      state.bookMonth = bookMonths()[0] || "";
      state.bookPage = 0;
      render();
    });
    view.querySelector("#notes-compose-btn").addEventListener("click", () => openCompose());
    view.querySelector("#notes-new-box").addEventListener("click", () => {
      const name = prompt("给新纸箱起个名字（比如：读书笔记、旅行记录）");
      const cleaned = (name || "").trim().slice(0, 24);
      if (!cleaned) return;
      if (!customBoxes.includes(cleaned)) customBoxes.push(cleaned);
      try { localStorage.setItem(customBoxesKey, JSON.stringify(customBoxes)); } catch (_) {}
      state.box = cleaned;
      renderHome();
    });
    view.querySelectorAll(".notes-box-chip[data-box]").forEach(btn => {
      btn.addEventListener("click", () => { state.box = btn.dataset.box; renderHome(); });
    });
  }

  function openCompose(row) {
    state.editId = row ? row.id : null;
    if (row) {
      const m = noteMeta(row);
      state.style = noteStyle(m.style).id;
      state.moodPicked = true;
      state.boxName = m.box || noteStyle(m.style).box;
      state.draft = {
        title: m.title || "",
        content: row.content || "",
        date: noteDateOf(row) || noteLocalDate(),
        imageUrl: m.image_url || "",
        isShared: !!row.is_shared
      };
      state.view = "compose";
    } else {
      state.draft = { title: "", content: "", date: noteLocalDate(), imageUrl: "", isShared: false };
      state.style = NOTE_STYLES[4].id;
      state.moodPicked = false;
      state.boxName = (state.box !== "all" && !NOTE_STYLES.some(s => s.box === state.box)) ? state.box : NOTE_STYLES[4].box;
      state.view = "mood";
    }
    render();
  }

  function renderMood() {
    const chosen = state.moodPicked ? noteStyle(state.style) : null;
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.draft.date || noteLocalDate());
    const dd = dm ? new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3])) : new Date();
    const dateText = `今天是${dd.getFullYear()}年${dd.getMonth() + 1}月${dd.getDate()}日 周${"日一二三四五六"[dd.getDay()]}`;
    overlay.classList.toggle("mood-chosen-bg", !!chosen);
    box.classList.toggle("mood-chosen-bg", !!chosen);
    view.innerHTML = `
      <div class="mood-picker ${chosen ? "is-chosen" : ""}">
        <svg class="mood-petals" viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g fill="#efede8">
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(0 200 260)"/>
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(60 200 260)"/>
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(120 200 260)"/>
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(180 200 260)"/>
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(240 200 260)"/>
            <ellipse cx="200" cy="145" rx="58" ry="132" transform="rotate(300 200 260)"/>
          </g>
        </svg>
        <div class="mood-top">
          <button type="button" class="mood-back" id="mood-back" aria-label="返回">‹</button>
          <div class="mood-date">${escapeHtml(dateText)}</div>
          <div class="mood-headline">如果有感受想停留<br>就选下它吧</div>
        </div>
        <div class="mood-stage ${chosen ? "has-selection" : ""}" id="mood-stage">
          ${NOTE_STYLES.map((s, i) => `
            <button type="button" class="mood-monster mood-monster--${s.id} ${chosen && chosen.id === s.id ? "is-selected" : ""}" data-mood="${s.id}" style="--m-color:${s.color};--i:${i}" aria-label="${escapeHtml(s.mood)}" aria-pressed="${chosen ? chosen.id === s.id : false}">
              <span class="mood-monster-inner">${moodMonsterSvg(s.id, "currentColor")}</span>
            </button>`).join("")}
          <span class="mood-deco mood-deco-1">✳</span>
          <span class="mood-deco mood-deco-2">✳</span>
          <span class="mood-deco mood-deco-3">✳</span>
        </div>
        <div class="mood-bottom">
          <div class="mood-word ${chosen ? "is-visible" : ""}" id="mood-chosen">${chosen ? `…${escapeHtml(chosen.mood)}…` : "…呼…"}</div>
          <div class="mood-actions">
            <button type="button" class="mood-btn mood-btn-ghost" id="mood-reshuffle">重新感受</button>
            <button type="button" class="mood-btn mood-btn-next" id="mood-next">下一步</button>
          </div>
        </div>
      </div>
    `;
    const picker = view.querySelector(".mood-picker");
    const stage = view.querySelector("#mood-stage");
    const chosenEl = view.querySelector("#mood-chosen");
    const monsters = [...view.querySelectorAll(".mood-monster[data-mood]")];
    const pickMood = (id) => {
      state.style = noteStyle(id).id;
      state.moodPicked = true;
      const s = noteStyle(state.style);
      picker.classList.add("is-chosen");
      overlay.classList.add("mood-chosen-bg");
      box.classList.add("mood-chosen-bg");
      stage.classList.add("has-selection");
      monsters.forEach(btn => {
        const active = btn.dataset.mood === s.id;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      chosenEl.classList.remove("is-visible");
      chosenEl.textContent = `…${s.mood}…`;
      void chosenEl.offsetWidth;
      chosenEl.classList.add("is-visible");
    };
    view.querySelector("#mood-back").addEventListener("click", () => { state.view = "home"; render(); });
    stage.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const btn = e.target.closest(".mood-monster[data-mood]");
      if (!btn) return;
      monsters.forEach(m => m.classList.toggle("is-hover", m === btn));
      stage.classList.add("is-hovering");
    });
    stage.addEventListener("pointerleave", () => {
      stage.classList.remove("is-hovering");
      monsters.forEach(m => m.classList.remove("is-hover"));
    });
    monsters.forEach(btn => btn.addEventListener("click", () => pickMood(btn.dataset.mood)));
    view.querySelector("#mood-reshuffle").addEventListener("click", () => {
      state.moodPicked = false;
      renderMood();
    });
    view.querySelector("#mood-next").addEventListener("click", () => {
      const s = noteStyle(state.style);
      if (NOTE_STYLES.some(x => x.box === state.boxName)) state.boxName = s.box;
      state.view = "compose";
      render();
    });
  }

  function renderCompose() {
    const d = state.draft;
    const style = noteStyle(state.style);
    const previewRow = {
      content: d.content || "在这里写下今天的一句话、一件小事…",
      is_shared: d.isShared,
      meta: { style: state.style, box: state.boxName, title: d.title, note_date: d.date, image_url: d.imageUrl }
    };
    const boxes = allBoxes();
    view.innerHTML = `
      <div class="notes-subhead">
        <button type="button" class="notes-back" id="notes-back">← 返回</button>
        <strong>${state.editId ? "改一张卡片" : "写一张卡片"}</strong>
      </div>
      ${tipHtml()}
      <div class="notes-compose">
        <div class="notes-preview">${cardHtml(previewRow, { mine: true, preview: true, date: d.date })}</div>
        <input type="text" id="notes-title" class="notes-title-input" placeholder="标题（可留空）" maxlength="40" value="${escapeHtml(d.title)}">
        <textarea id="notes-input" placeholder="今天的一句话、一件小事、一点心情…" maxlength="1000">${escapeHtml(d.content)}</textarea>
        <div class="notes-field-row">
          <label class="notes-label" for="notes-date">补写日期</label>
          <input type="date" id="notes-date" class="notes-date-input" value="${escapeHtml(d.date)}">
        </div>
        <div class="notes-field-label">今天的心情 · 选信纸</div>
        <div class="notes-styles">
          ${NOTE_STYLES.map(s => `
            <button type="button" class="notes-style-chip ${state.style === s.id ? "active" : ""}" data-style="${s.id}" style="--m-color:${s.color}" title="${s.tag}">
              <span class="notes-style-monster">${moodMonsterSvg(s.id, s.color)}</span><small>${s.mood}</small>
            </button>`).join("")}
        </div>
        <div class="notes-field-row notes-mood-reopen-row">
          <button type="button" class="notes-mini-btn" id="notes-mood-full">🎨 重新感受今天的心情</button>
        </div>
        <div class="notes-field-row">
          <label class="notes-label" for="notes-box-select">收进纸箱</label>
          <select id="notes-box-select" class="notes-select">
            ${[...new Set([...boxes, state.boxName])].map(b => `<option value="${escapeHtml(b)}" ${b === state.boxName ? "selected" : ""}>${escapeHtml(b)}</option>`).join("")}
          </select>
          <button type="button" class="notes-mini-btn" id="notes-add-box">＋ 新纸箱</button>
        </div>
        <div class="notes-field-row">
          <span class="notes-label">配一张图</span>
          <label class="notes-mini-btn notes-upload-btn">🖼️ 选图片<input type="file" id="notes-image-file" accept="image/*" hidden></label>
          ${d.imageUrl ? `<button type="button" class="notes-mini-btn" id="notes-remove-img">移除</button>` : ""}
        </div>
        ${d.imageUrl ? `<div class="notes-img-preview"><img src="${escapeHtml(d.imageUrl)}" alt=""><button type="button" id="notes-img-del">×</button></div>` : ""}
        <div class="notes-compose-foot">
          <button type="button" class="notes-share-toggle ${d.isShared ? "is-shared" : ""}" id="notes-share-toggle">${d.isShared ? "💌 也给 TA 看" : "🔒 只给自己看"}</button>
          <button type="button" class="notes-add" id="notes-add">${state.editId ? "改好了" : "排好了"}</button>
        </div>
      </div>
    `;
    bindCardImages(view);
    view.querySelector("#notes-back").addEventListener("click", () => { state.view = "home"; render(); });
    view.querySelector("#notes-mood-full").addEventListener("click", () => { state.view = "mood"; render(); });

    const syncPreview = () => {
      const p = view.querySelector(".notes-preview");
      if (!p) return;
      p.innerHTML = cardHtml({
        content: d.content || "在这里写下今天的一句话、一件小事…",
        is_shared: d.isShared,
        meta: { style: state.style, box: state.boxName, title: d.title, note_date: d.date, image_url: d.imageUrl }
      }, { mine: true, preview: true, date: d.date });
      bindCardImages(p);
    };
    view.querySelector("#notes-title").addEventListener("input", (e) => { d.title = e.target.value; syncPreview(); });
    view.querySelector("#notes-input").addEventListener("input", (e) => { d.content = e.target.value; syncPreview(); });
    view.querySelector("#notes-date").addEventListener("change", (e) => { d.date = e.target.value || noteLocalDate(); syncPreview(); });
    view.querySelectorAll(".notes-style-chip").forEach(btn => {
      btn.addEventListener("click", () => {
        const prevStyle = noteStyle(state.style);
        if (state.boxName === prevStyle.box) state.boxName = noteStyle(btn.dataset.style).box;
        state.style = btn.dataset.style;
        renderCompose();
      });
    });
    view.querySelector("#notes-box-select").addEventListener("change", (e) => { state.boxName = e.target.value; syncPreview(); });
    view.querySelector("#notes-add-box").addEventListener("click", () => {
      const name = prompt("给新纸箱起个名字（比如：读书笔记、旅行记录）");
      const cleaned = (name || "").trim().slice(0, 24);
      if (!cleaned) return;
      if (!customBoxes.includes(cleaned)) customBoxes.push(cleaned);
      try { localStorage.setItem(customBoxesKey, JSON.stringify(customBoxes)); } catch (_) {}
      state.boxName = cleaned;
      renderCompose();
    });
    view.querySelector("#notes-image-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      showToast("正在上传图片…");
      const url = await uploadImage(file);
      if (url) { d.imageUrl = url; renderCompose(); }
    });
    view.querySelector("#notes-remove-img")?.addEventListener("click", () => { d.imageUrl = ""; renderCompose(); });
    view.querySelector("#notes-img-del")?.addEventListener("click", () => { d.imageUrl = ""; renderCompose(); });
    view.querySelector("#notes-share-toggle").addEventListener("click", () => {
      d.isShared = !d.isShared;
      renderCompose();
    });
    view.querySelector("#notes-add").addEventListener("click", async () => {
      const text = d.content.trim();
      if (!text) return showToast("先写点什么吧", "error");
      const meta = {
        style: state.style, box: state.boxName, title: d.title.trim(),
        note_date: d.date || noteLocalDate(), image_url: d.imageUrl
      };
      if (state.editId) {
        const row = findRow(state.editId);
        if (row) meta.messages = noteMeta(row).messages || [];
        const res = await notesUpdate(state.editId, { content: text, is_shared: !!d.isShared, meta }, cloud, metaOk);
        cloud = res.cloud; metaOk = res.metaOk;
        rows = rows.map(r => r.id === state.editId ? { ...r, content: text, is_shared: !!d.isShared, meta } : r);
      } else {
        const res = await notesAdd({ content: text, isShared: d.isShared, meta }, cloud, metaOk);
        cloud = res.cloud; metaOk = res.metaOk;
        const fresh = await notesLoad();
        rows = fresh.rows; cloud = fresh.cloud; metaOk = fresh.metaOk;
      }
      showToast(state.editId ? "卡片已改好" : "卡片排好了 ✨", "success");
      state.view = "home";
      state.box = state.boxName;
      render();
      if (!metaOk && cloud) showToast("云端尚未启用卡片元数据，请在 Supabase 执行 README 中的 ALTER 语句", "error");
    });
  }

  function renderDetail() {
    const r = findRow(state.selectedId);
    if (!r) { state.view = "home"; return renderHome(); }
    const mine = r.user_id === currentUserId;
    const messages = mine ? (noteMeta(r).messages || []) : [];
    view.innerHTML = `
      <div class="notes-subhead">
        <button type="button" class="notes-back" id="notes-back">← 返回</button>
        <strong>卡片详情</strong>
      </div>
      <div class="notes-detail">
        ${cardHtml(r, { large: true, mine })}
        <div class="notes-detail-actions">
          <span class="note-visibility ${r.is_shared ? "is-shared" : ""}">${r.is_shared ? "💌 也给 TA 看" : "🔒 只给自己看"}</span>
          ${mine ? `
            <button type="button" class="notes-mini-btn" id="notes-detail-edit">编辑</button>
            <button type="button" class="notes-mini-btn" id="notes-detail-share">${r.is_shared ? "改为隐藏" : "分享给 TA"}</button>
            <button type="button" class="notes-mini-btn notes-mini-danger" id="notes-detail-del">删除</button>` : ""}
        </div>
        ${mine ? `
          <div class="notes-messages">
            <div class="notes-field-label">💬 给过去的自己留言（只给自己看）</div>
            ${messages.length ? messages.map(m => `
              <div class="notes-msg">
                <span>${escapeHtml(noteTimeLabel(m.at))}</span>
                <p>${escapeHtml(m.text)}</p>
              </div>`).join("") : `<p class="notes-msg-empty">过段时间回头看，想对当时的自己说点什么？</p>`}
            <div class="notes-msg-form">
              <input type="text" id="notes-msg-input" placeholder="写一句留给以后的自己…" maxlength="200">
              <button type="button" class="notes-mini-btn" id="notes-msg-add">留言</button>
            </div>
          </div>` : ""}
      </div>
    `;
    bindCardImages(view);
    view.querySelector("#notes-back").addEventListener("click", () => {
      state.view = state.fromBook ? "book" : "home";
      state.fromBook = false;
      render();
    });
    view.querySelector("#notes-detail-edit")?.addEventListener("click", () => openCompose(r));
    view.querySelector("#notes-detail-share")?.addEventListener("click", async () => {
      const next = !r.is_shared;
      const res = await notesUpdate(r.id, { is_shared: next }, cloud, metaOk);
      cloud = res.cloud; metaOk = res.metaOk;
      rows = rows.map(x => x.id === r.id ? { ...x, is_shared: next } : x);
      renderDetail();
    });
    view.querySelector("#notes-detail-del")?.addEventListener("click", async () => {
      const ok = await showConfirm("删掉这张卡片？");
      if (!ok) return;
      cloud = await notesDelete(r.id, cloud);
      rows = rows.filter(x => x.id !== r.id);
      state.view = state.fromBook ? "book" : "home";
      state.fromBook = false;
      render();
    });
    view.querySelector("#notes-msg-add")?.addEventListener("click", async () => {
      const input = view.querySelector("#notes-msg-input");
      const text = (input.value || "").trim();
      if (!text) return showToast("先写一句吧", "error");
      if (cloud && !metaOk) return showToast("请先在 Supabase 执行 README 中的 ALTER 语句，解锁留言功能", "error");
      const meta = { ...noteMeta(r), messages: [...messages, { text, at: new Date().toISOString() }] };
      const res = await notesUpdate(r.id, { meta }, cloud, metaOk);
      cloud = res.cloud; metaOk = res.metaOk;
      rows = rows.map(x => x.id === r.id ? { ...x, meta } : x);
      renderDetail();
      showToast("留给以后的自己啦", "success");
    });
  }

  let bookAnimating = false;
  let bookCtx = null;

  function bookInnerHtml(idx) {
    const c = bookCtx;
    const day = c.days[idx - 1];
    const items = day.rows.map((r, i) => {
      const st = noteStyle(noteMeta(r).style);
      return `<div class="notes-tl-item ${i % 2 === 0 ? "notes-tl-left" : "notes-tl-right"}">
        <div class="notes-tl-time">${escapeHtml(noteTimeHM(r.created_at))}</div>
        <div class="notes-tl-dot" title="${escapeHtml(st.mood)}">${moodMonsterSvg(st.id, st.color)}</div>
        <div class="notes-tl-body">
          <button type="button" class="notes-tl-card" data-id="${escapeHtml(r.id)}">${cardHtml(r, { date: day.date })}</button>
        </div>
      </div>`;
    }).join("");
    return `<div class="notes-book-page notes-book-inner-page">
      <div class="notes-book-ruled">
        <div class="notes-book-page-head">
          <span>${Number(c.by)} 年 ${Number(c.bm)} 月 · 感受此刻</span>
          <span>${idx} / ${c.total}</span>
        </div>
        <div class="notes-book-day-head">
          <strong>${escapeHtml(notePrettyDate(day.date))}</strong>
          <span>${day.rows.length > 1 ? `这一天记了 ${day.rows.length} 张` : "1 张"}</span>
        </div>
        <div class="notes-timeline">${items}</div>
      </div>
    </div>`;
  }

  function bookPageHtml(idx) {
    const c = bookCtx;
    if (idx === 0) {
      return `<div class="notes-book-page notes-book-cover-page">
        <div class="notes-book-cover" style="background:${state.bookColor}">
          <div class="notes-book-cover-top"><span>MY LITTLE BOOK</span><span>${c.month}</span></div>
          <div class="notes-book-cover-mid">
            <span class="notes-book-cover-icon">${c.full ? "✨" : "🌱"}</span>
            <h4>${Number(c.by)} 年 ${Number(c.bm)} 月</h4>
            <p>感受此刻 · 我的本子</p>
          </div>
          <div class="notes-book-cover-foot">
            <span>收了 ${c.cardTotal} 张卡片 · ${c.total} 天${c.full ? " · 已装订成册" : ` · 再写 ${NOTE_BOOK_FULL - c.cardTotal} 张就成册`}</span>
          </div>
        </div>
      </div>`;
    }
    return bookInnerHtml(idx);
  }

  function bindTimelineCards(root) {
    root.querySelectorAll(".notes-tl-card[data-id]").forEach(btn => {
      btn.addEventListener("click", () => { state.selectedId = btn.dataset.id; state.fromBook = true; state.view = "detail"; render(); });
    });
  }

  function turnBookPage(next, dir) {
    if (bookAnimating || !bookCtx) return;
    if (next < 0 || next > bookCtx.total) return;
    if (next === state.bookPage) return;
    const stage = view.querySelector("#notes-book-stage");
    if (!stage) return;
    bookAnimating = true;
    const fromPage = state.bookPage;
    const h = stage.offsetHeight || 430;
    stage.style.height = h + "px";
    stage.classList.add("is-turning");
    stage.innerHTML = `
      <div class="notes-book-under">${bookPageHtml(dir === "next" ? next : fromPage)}</div>
      <div class="notes-book-turn ${dir === "next" ? "to-left" : "from-left"}">
        <div class="notes-book-face">${bookPageHtml(dir === "next" ? fromPage : next)}</div>
        <div class="notes-book-backside"></div>
      </div>
    `;
    bindCardImages(stage);
    bindTimelineCards(stage);
    const underH = stage.querySelector(".notes-book-under")?.scrollHeight || 0;
    const turnH = stage.querySelector(".notes-book-face")?.scrollHeight || 0;
    stage.style.height = Math.max(h, underH, turnH) + "px";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      stage.querySelector(".notes-book-turn")?.classList.add("run");
    }));
    setTimeout(() => {
      state.bookPage = next;
      bookAnimating = false;
      if (overlay.isConnected && state.view === "book") renderBook();
    }, 640);
  }

  function renderBook() {
    state.fromBook = false;
    const months = bookMonths();
    if (!months.length) {
      view.innerHTML = `
        <div class="notes-subhead">
          <button type="button" class="notes-back" id="notes-back">← 返回</button>
          <strong>📖 我的本子</strong>
        </div>
        <div class="notes-empty">还没有卡片，先写一张再装订成册吧</div>`;
      view.querySelector("#notes-back").addEventListener("click", () => { state.view = "home"; render(); });
      return;
    }
    if (!months.includes(state.bookMonth)) state.bookMonth = months[0];
    const monthRows = rows.filter(r => noteMonthOf(r) === state.bookMonth)
      .sort((a, b) => (noteDateOf(a) || "").localeCompare(noteDateOf(b) || "") || (a.created_at || "").localeCompare(b.created_at || ""));
    const dayMap = new Map();
    monthRows.forEach(r => {
      const key = noteDateOf(r) || noteLocalDate(r.created_at) || "未知日期";
      if (!dayMap.has(key)) dayMap.set(key, []);
      dayMap.get(key).push(r);
    });
    const days = Array.from(dayMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, list]) => ({ date, rows: list.sort((a, b) => (a.created_at || "").localeCompare(b.created_at || "")) }));
    const [by, bm] = state.bookMonth.split("-");
    const full = monthRows.length >= NOTE_BOOK_FULL;
    const total = days.length;
    const page = Math.max(0, Math.min(state.bookPage || 0, total));
    state.bookPage = page;
    bookCtx = { month: state.bookMonth, by, bm, full, cardTotal: monthRows.length, total, days, monthRows };

    view.innerHTML = `
      <div class="notes-subhead">
        <button type="button" class="notes-back" id="notes-back">← 返回</button>
        <strong>📖 我的本子</strong>
      </div>
      <div class="notes-book-months">
        ${months.map(m => `<button type="button" class="notes-box-chip ${m === state.bookMonth ? "active" : ""}" data-month="${m}">${Number(m.split("-")[0])} 年 ${Number(m.split("-")[1])} 月</button>`).join("")}
      </div>
      <div class="notes-book" style="--book-cover:${state.bookColor}">
        <div class="notes-book-spine"><span>MY LITTLE BOOK</span></div>
        <div class="notes-book-rings"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="notes-book-stage" id="notes-book-stage">${bookPageHtml(page)}</div>
        <div class="notes-book-gutter"></div>
        <button type="button" class="notes-book-tap notes-book-tap-prev" id="notes-book-tap-prev" aria-label="上一页" ${page <= 0 ? "disabled" : ""}>‹</button>
        <button type="button" class="notes-book-tap notes-book-tap-next" id="notes-book-tap-next" aria-label="下一页" ${page >= total ? "disabled" : ""}>›</button>
      </div>
      ${page === 0 ? `
        <div class="notes-book-colors">
          ${NOTE_BOOK_COLORS.map(c => `<button type="button" class="notes-color-dot ${c === state.bookColor ? "active" : ""}" style="background:${c}" data-color="${c}" aria-label="换封面颜色"></button>`).join("")}
        </div>
        <div class="notes-book-nav">
          <button type="button" class="notes-mini-btn" id="notes-book-pdf">⬇️ 存成 PDF</button>
          <button type="button" class="notes-add" id="notes-book-open">翻开本子 →</button>
        </div>
      ` : `
        <div class="notes-book-nav">
          <button type="button" class="notes-mini-btn" id="notes-book-prev" ${page <= 0 ? "disabled" : ""}>‹ 上一页</button>
          <span class="notes-book-pageno">${page} / ${total}</span>
          <button type="button" class="notes-mini-btn" id="notes-book-next" ${page >= total ? "disabled" : ""}>下一页 ›</button>
        </div>
        <div class="notes-book-nav notes-book-nav-sub">
          <button type="button" class="notes-mini-btn" id="notes-book-cover">回到封面</button>
          <button type="button" class="notes-mini-btn" id="notes-book-pdf">⬇️ 存成 PDF</button>
        </div>
      `}
    `;
    bindCardImages(view);
    bindTimelineCards(view);
    view.querySelector("#notes-back").addEventListener("click", () => { state.view = "home"; render(); });
    view.querySelectorAll(".notes-book-months [data-month]").forEach(btn => {
      btn.addEventListener("click", () => { state.bookMonth = btn.dataset.month; state.bookPage = 0; renderBook(); });
    });
    view.querySelectorAll("[data-color]").forEach(btn => {
      btn.addEventListener("click", () => { state.bookColor = btn.dataset.color; renderBook(); });
    });
    view.querySelector("#notes-book-open")?.addEventListener("click", () => turnBookPage(1, "next"));
    view.querySelector("#notes-book-cover")?.addEventListener("click", () => turnBookPage(0, "prev"));
    view.querySelector("#notes-book-prev")?.addEventListener("click", () => turnBookPage(state.bookPage - 1, "prev"));
    view.querySelector("#notes-book-next")?.addEventListener("click", () => turnBookPage(state.bookPage + 1, "next"));
    view.querySelector("#notes-book-tap-prev")?.addEventListener("click", () => turnBookPage(state.bookPage - 1, "prev"));
    view.querySelector("#notes-book-tap-next")?.addEventListener("click", () => turnBookPage(state.bookPage + 1, "next"));
    view.querySelector("#notes-book-pdf")?.addEventListener("click", async () => {
      const btn = view.querySelector("#notes-book-pdf");
      btn.disabled = true;
      btn.textContent = "正在生成 PDF…";
      try {
        await notesExportPdfLibs();
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ unit: "mm", format: "a4" });
        const stage = document.createElement("div");
        stage.style.cssText = "position:fixed;left:-9999px;top:0;width:420px;background:#fff;padding:30px;";
        document.body.appendChild(stage);
        const pages = [`
          <div style="height:520px;border-radius:14px;background:${state.bookColor};display:flex;flex-direction:column;justify-content:space-between;padding:32px;color:#4a3f36;font-family:serif;">
            <div style="font-size:11px;letter-spacing:2px;opacity:.7;">MY LITTLE BOOK · ${state.bookMonth}</div>
            <div style="text-align:center;"><div style="font-size:40px;">${full ? "✨" : "🌱"}</div><h2 style="margin:12px 0 4px;">${Number(by)} 年 ${Number(bm)} 月</h2><p style="margin:0;font-size:14px;">感受此刻 · 我的本子</p></div>
            <div style="font-size:12px;opacity:.75;">收了 ${bookCtx.cardTotal} 张卡片 · ${total} 天</div>
          </div>`,
          ...days.map((_, i) => bookPageHtml(i + 1))];
        for (let i = 0; i < pages.length; i++) {
          stage.innerHTML = pages[i];
          stage.querySelectorAll("img").forEach(img => { img.loading = "eager"; img.src = img.getAttribute("src"); });
          await Promise.all([...stage.querySelectorAll("img")].map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; })));
          const canvas = await html2canvas(stage.firstElementChild, { scale: 2, useCORS: true, backgroundColor: "#ffffff", logging: false });
          const imgData = canvas.toDataURL("image/jpeg", 0.9);
          const w = 150, h = canvas.height * w / canvas.width;
          if (i > 0) pdf.addPage();
          pdf.addImage(imgData, "JPEG", (210 - w) / 2, Math.max(10, (297 - Math.min(h, 270)) / 2), w, Math.min(h, 270));
        }
        stage.remove();
        pdf.save(`${state.bookMonth} 感受此刻.pdf`);
        showToast("本子已存成 PDF", "success");
      } catch (e) {
        showToast("导出失败：" + (e?.message || "请稍后重试"), "error");
      } finally {
        if (btn.isConnected) { btn.disabled = false; btn.textContent = "⬇️ 存成 PDF"; }
      }
    });
  }

  function render() {
    if (!overlay.isConnected) return;
    const isMood = state.view === "mood";
    overlay.classList.toggle("mood-mode", isMood);
    box.classList.toggle("mood-mode", isMood);
    overlay.classList.toggle("mood-chosen-bg", isMood && state.moodPicked);
    box.classList.toggle("mood-chosen-bg", isMood && state.moodPicked);
    if (isMood) renderMood();
    else if (state.view === "compose") renderCompose();
    else if (state.view === "detail") renderDetail();
    else if (state.view === "book") renderBook();
    else renderHome();
  }

  render();
}



