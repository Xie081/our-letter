// ==============================================
// 配置
// ==============================================
const SUPABASE_URL = "https://jihygwuxpgvukruiqvqg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_IRdpgnmzz2W6AeEj9R-1ug_ZvAlJQLE";

const client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 从重置密码邮件跳回时 URL 里带 type=recovery。
// 必须在 SDK 异步清理 URL 之前同步取到，所以放在脚本顶层。
let isRecovering = /(?:^|[#&?])type=recovery(?:&|=|$)/.test(location.hash + "&" + location.search);

// Supabase 校验邮件链接失败时会在 hash 里带回 error_code（如 otp_expired）
const authLinkErrorParams = new URLSearchParams(location.hash.replace(/^#/, ""));
const authLinkErrorCode = authLinkErrorParams.get("error_code");
const hasAuthLinkError = !!authLinkErrorCode;

// 以 SDK 的 PASSWORD_RECOVERY 事件为准：恢复会话真正建立成功时才拉起重置表单
client.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    isRecovering = true;
    showResetPasswordUI();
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
  return "index";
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

async function uploadImage(file) {
  const fileName = Date.now() + "-" + file.name;
  const { data, error } = await client.storage
    .from("letter-images")
    .upload(fileName, file, { cacheControl: "3600" });

  if (error) {
    showToast("上传失败：" + error.message, "error");
    return null;
  }
  const { data: { publicUrl } } = client.storage.from("letter-images").getPublicUrl(fileName);
  return publicUrl;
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
window.addEventListener("load", () => {
  checkAuth();
  if (hasAuthLinkError) handleAuthLinkError();
  else checkRecoveryFlow();
});

async function checkAuth() {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return;
  currentUserId = user.id;
  await loadMyProfile();
  currentProfile = { ...(currentProfile || {}), id: user.id, email: user.email };
  applyRoom();
  initProfileEntry();
  // 首次登录还没设用户名时，引导设置一次
  if (!isRecovering && !currentProfile?.username) showProfileDialog(true);
}

// ======================
// 聊天室（暗号）
// ======================
// 根据是否已选房间，决定显示暗号输入区还是写信/信件区
function applyRoom() {
  const authSection = document.getElementById("auth-section");
  const roomSection = document.getElementById("room-section");
  const letterSection = document.getElementById("letter-section");
  const bottomNav = document.getElementById("bottom-nav");

  // 重置密码优先：不要让登录态把重置表单冲掉
  if (isRecovering) {
    showResetPasswordUI();
    return;
  }

  if (authSection) authSection.style.display = "none";
  if (bottomNav) bottomNav.classList.toggle("is-visible", !!currentRoom);
  if (!roomSection || !letterSection) return;

  if (!currentRoom) {
    roomSection.style.display = "block";
    letterSection.style.display = "none";
    hideSidebar();
    return;
  }

  roomSection.style.display = "none";
  letterSection.style.display = "block";
  showSidebar();
  loadDraft();

  const roomLabel = document.getElementById("room-label");
  if (roomLabel) {
    roomLabel.textContent = "";
    const codeEl = document.createElement("span");
    codeEl.className = "room-code";
    codeEl.textContent = currentRoom;
    roomLabel.append("聊天室 ", codeEl);
  }

  const page = getCurrentPage();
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
      <a href="index.html" data-page="index"><span>✍️</span>写信</a>
      <a href="letters.html" data-page="letters"><span>✉️</span>信件</a>
      <a href="recycle.html" data-page="recycle"><span>🗑️</span>回收站</a>
    </nav>
    <div class="sidebar-footer">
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
  const roomEl = sidebar.querySelector("#sidebar-room");
  if (roomEl) roomEl.textContent = "聊天室 " + currentRoom;
  const page = getCurrentPage();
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

// 显示重置密码界面：隐藏登录/注册相关元素，只留新密码输入
function showResetPasswordUI() {
  isRecovering = true;
  hideSidebar();
  document.getElementById("btn-profile")?.remove();

  const authSection = document.getElementById("auth-section");
  const roomSection = document.getElementById("room-section");
  const letterSection = document.getElementById("letter-section");
  const resetSection = document.getElementById("reset-pwd-section");

  // 三个页面都有重置表单；若落到缺少表单的页面则跳回首页并保留恢复标记
  if (!resetSection) {
    const marker = /type=recovery/.test(location.hash) ? location.hash : "#type=recovery";
    location.replace("index.html" + marker);
    return;
  }

  if (authSection) authSection.style.display = "block";
  if (roomSection) roomSection.style.display = "none";
  if (letterSection) letterSection.style.display = "none";
  const bottomNav = document.getElementById("bottom-nav");
  if (bottomNav) bottomNav.classList.remove("is-visible");

  document.querySelectorAll("#email, #password, #btn-login, #btn-register, #btn-forgot")
    .forEach(el => { el.style.display = "none"; });

  const title = document.querySelector("#auth-section h2");
  if (title) title.textContent = "重置密码";
  const sub = document.querySelector("#auth-section .subtitle");
  if (sub) sub.textContent = "请设置一个新密码";

  resetSection.style.display = "block";

  // 链接失效时给用户一个返回登录的入口
  if (!document.getElementById("btn-back-login")) {
    const backBtn = document.createElement("button");
    backBtn.id = "btn-back-login";
    backBtn.className = "btn-link";
    backBtn.textContent = "返回登录";
    backBtn.style.cssText = "display:block; margin:8px auto 0;";
    backBtn.addEventListener("click", () => location.replace(location.pathname));
    resetSection.appendChild(backBtn);
  }
}

// 邮件链接失效（一次性 token 被重复使用、被邮箱安全扫描提前访问、或已过期）
function handleAuthLinkError() {
  const desc = authLinkErrorParams.get("error_description") || "";
  const tip = authLinkErrorCode === "otp_expired"
    ? "重置链接已失效或已被邮箱安全扫描提前访问，请重新发送邮件并立即点击（仅点一次）"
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
    showToast("若该邮箱已注册，重置邮件已发出，请查收并立即点击（仅点一次）", "success");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function resetPassword() {
  const newPassword = document.getElementById("new-password").value;
  if (newPassword.length < 6) return showToast("新密码至少 6 位", "error");

  const { data: { session } } = await client.auth.getSession();
  if (!session) return showToast("重置会话已失效，请重新发送重置邮件", "error");

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) return showToast(error.message, "error");

  showToast("密码重置成功！", "success");
  isRecovering = false;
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
document.getElementById("btn-enter-room")?.addEventListener("click", enterRoom);
document.getElementById("btn-switch-room")?.addEventListener("click", switchRoom);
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

async function loadLetters() {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return showToast("登录已过期，请重新登录", "error");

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
    renderEmptyState(list, "✉️", filterType === "me" ? "你还没有寄出过信" : "还没有收到信");
  } else {
    data.forEach(letter => {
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
      thumb.src = src;
      thumb.alt = "";
      thumb.loading = "lazy";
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
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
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
