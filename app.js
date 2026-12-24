const categories = [
  { title: "محركات", icon: "⚙️", description: "محركات سيارات أوروبية مستعملة بموديلاتها المختلفة." },
  { title: "كمبيوترات سيارات", icon: "🖥️", description: "كمبيوتر محرك أو قير، مع بيانات السيارة ورقم القطعة." },
  { title: "سكاتلات", icon: "🛠️", description: "قطع نظام التعليق الأمامي والخلفي." },
  { title: "رادياتيرات", icon: "🌡️", description: "رادياتير ومراوح وقطع نظام التبريد." },
  { title: "قطع أخرى", icon: "🔩", description: "اكتب اسم القطعة التي تبحث عنها وسنراجع طلبك." }
];

const config = window.APP_CONFIG || {};
const isConfigured = Boolean(
  typeof config.supabaseUrl === "string" &&
  config.supabaseUrl.startsWith("https://") &&
  !config.supabaseUrl.includes("YOUR_") &&
  typeof config.supabaseKey === "string" &&
  config.supabaseKey.length > 20 &&
  !config.supabaseKey.includes("YOUR_")
);
const client = isConfigured && window.supabase && typeof window.supabase.createClient === "function"
  ? window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false
    }
  })
  : null;

const $ = (selector, root = document) => root.querySelector(selector);
const productsGrid = $("#products-grid");
const requestDialog = $("#request-dialog");
const ownerDialog = $("#owner-dialog");
const requestForm = $("#request-form");
const ownerLoginForm = $("#owner-login-form");
const ownerInbox = $("#owner-inbox");
const requestStatus = $("#request-status");
const loginStatus = $("#login-status");
const inboxStatus = $("#inbox-status");
let toastTimer;

function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function requireBackend() {
  if (!client) {
    throw new Error("إعداد Supabase غير مكتمل. راجع ملف SETUP.md.");
  }
  return client;
}

function renderCategories() {
  productsGrid.replaceChildren();
  categories.forEach((category) => {
    const card = makeElement("article", "product-card");
    const art = makeElement("div", "product-art");
    const icon = makeElement("span", "product-emoji", category.icon);
    icon.setAttribute("aria-hidden", "true");
    art.append(icon);

    const body = makeElement("div", "product-body");
    body.append(
      makeElement("span", "product-category", "أرسل طلبك"),
      makeElement("h3", "", category.title),
      makeElement("p", "product-fit", category.description)
    );
    const button = makeElement("button", "product-add request-part", "اطلب هذه القطعة ←");
    button.type = "button";
    button.dataset.part = category.title;
    body.append(button);
    card.append(art, body);
    productsGrid.append(card);
  });
}

function openRequest(partName = "") {
  requestForm.reset();
  $("#requested-part").value = partName;
  setStatus(requestStatus, "");
  if (!requestDialog.open) requestDialog.showModal();
  $("#request-form [name='customer_name']").focus();
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "وقت غير متاح";
  return new Intl.DateTimeFormat("ar-LY", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function renderRequests(requests) {
  const list = $("#request-list");
  list.replaceChildren();
  if (requests.length === 0) {
    list.append(makeElement("p", "admin-empty", "لا توجد طلبات حتى الآن."));
    return;
  }

  requests.forEach((request) => {
    const card = makeElement("article", "request-card");
    const heading = makeElement("div", "request-card-heading");
    const title = makeElement("h3", "", request.requested_part);
    const createdAt = makeElement("time", "request-date", formatDate(request.created_at));
    createdAt.dateTime = request.created_at;
    heading.append(title, createdAt);

    const details = makeElement("div", "request-details");
    details.append(
      makeElement("p", "", `الزبون: ${request.customer_name}`),
      makeElement("p", "", `الهاتف: ${request.phone}`),
      makeElement("p", "", `السيارة: ${request.vehicle} — ${request.vehicle_year}`),
      makeElement("p", "", `المدينة: ${request.city}`)
    );
    if (request.chassis_number) details.append(makeElement("p", "", `رقم الشاصي: ${request.chassis_number}`));
    if (request.notes) details.append(makeElement("p", "request-notes", `ملاحظات: ${request.notes}`));

    const footer = makeElement("div", "request-card-footer");
    const statusLabel = makeElement("label", "status-label", "حالة الطلب");
    const statusSelect = document.createElement("select");
    statusSelect.className = "request-status";
    statusSelect.dataset.id = String(request.id);
    statusSelect.dataset.previousStatus = request.status;
    statusSelect.setAttribute("aria-label", `حالة طلب ${request.customer_name}`);
    ["جديد", "جارٍ التواصل", "تم الرد", "مكتمل", "ملغي"].forEach((status) => {
      const option = makeElement("option", "", status);
      option.value = status;
      option.selected = status === request.status;
      statusSelect.append(option);
    });
    statusLabel.append(statusSelect);
    footer.append(statusLabel);

    card.append(heading, details, footer);
    list.append(card);
  });
}

async function loadRequests() {
  const supabase = requireBackend();
  setStatus(inboxStatus, "جارٍ تحميل الطلبات...");
  const { data, error } = await supabase
    .from("part_requests")
    .select("id, customer_name, phone, vehicle, vehicle_year, city, requested_part, chassis_number, notes, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;
  renderRequests(data || []);
  setStatus(inboxStatus, `${(data || []).length} طلب`);
}

async function resetOwnerSession() {
  ownerInbox.hidden = true;
  ownerLoginForm.hidden = false;
  ownerLoginForm.reset();
  $("#request-list").replaceChildren();
  $("#owner-email").textContent = "";
  setStatus(loginStatus, "");
  setStatus(inboxStatus, "");
  if (client) {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) showToast(`تعذر إنهاء جلسة الدخول: ${error.message}`);
  }
}

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

productsGrid.addEventListener("click", (event) => {
  const button = event.target.closest(".request-part");
  if (button) openRequest(button.dataset.part || "");
});
document.querySelectorAll(".request-part").forEach((button) => {
  button.addEventListener("click", () => openRequest(button.dataset.part || ""));
});

requestForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = requestForm.querySelector("button[type='submit']");
  const values = new FormData(requestForm);
  if (String(values.get("website") || "").trim()) {
    setStatus(requestStatus, "تعذر التحقق من الطلب. حاول مرة أخرى.", true);
    return;
  }

  const request = {
    customer_name: String(values.get("customer_name")).trim(),
    phone: String(values.get("phone")).trim(),
    vehicle: String(values.get("vehicle")).trim(),
    vehicle_year: Number(values.get("vehicle_year")),
    requested_part: String(values.get("requested_part")).trim(),
    city: String(values.get("city")).trim(),
    chassis_number: String(values.get("chassis_number") || "").trim() || null,
    notes: String(values.get("notes") || "").trim() || null
  };

  submitButton.disabled = true;
  setStatus(requestStatus, "جارٍ إرسال طلبك...");
  try {
    const supabase = requireBackend();
    const { error } = await supabase.from("part_requests").insert(request);
    if (error) throw error;
    requestForm.reset();
    setStatus(requestStatus, "وصل طلبك بنجاح. سنتواصل معك بعد مراجعته.");
  } catch (error) {
    setStatus(requestStatus, `تعذر إرسال الطلب: ${error.message}`, true);
  } finally {
    submitButton.disabled = false;
  }
});

$("#owner-open").addEventListener("click", () => {
  setStatus(loginStatus, "");
  if (!ownerDialog.open) ownerDialog.showModal();
  $("#owner-login-form [name='email']").focus();
});

ownerLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = ownerLoginForm.querySelector("button[type='submit']");
  const values = new FormData(ownerLoginForm);
  submitButton.disabled = true;
  setStatus(loginStatus, "جارٍ التحقق من حساب المالك...");
  try {
    const supabase = requireBackend();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(values.get("email")).trim(),
      password: String(values.get("password"))
    });
    if (error) throw error;
    if (!data.user) throw new Error("تعذر التحقق من حساب المالك.");

    const { data: owner, error: ownerError } = await supabase
      .from("store_owners")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (ownerError) throw ownerError;
    if (!owner) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("هذا الحساب غير مخوّل لدخول صندوق الطلبات.");
    }

    $("#owner-email").textContent = data.user.email || "";
    ownerLoginForm.hidden = true;
    ownerInbox.hidden = false;
    setStatus(loginStatus, "");
    await loadRequests();
  } catch (error) {
    setStatus(loginStatus, `تعذر الدخول: ${error.message}`, true);
  } finally {
    submitButton.disabled = false;
  }
});

$("#refresh-requests").addEventListener("click", async () => {
  try {
    await loadRequests();
  } catch (error) {
    setStatus(inboxStatus, `تعذر تحديث الطلبات: ${error.message}`, true);
  }
});

$("#request-list").addEventListener("change", async (event) => {
  const select = event.target.closest(".request-status");
  if (!select) return;
  const previousStatus = select.dataset.previousStatus || "جديد";
  const supabase = requireBackend();
  select.disabled = true;
  try {
    const { error } = await supabase
      .from("part_requests")
      .update({ status: select.value })
      .eq("id", select.dataset.id);
    if (error) throw error;
    select.dataset.previousStatus = select.value;
    setStatus(inboxStatus, "تم تحديث حالة الطلب.");
  } catch (error) {
    select.value = previousStatus;
    setStatus(inboxStatus, `تعذر تحديث الطلب: ${error.message}`, true);
  } finally {
    select.disabled = false;
  }
});

$("#owner-logout").addEventListener("click", async () => {
  try {
    const supabase = requireBackend();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    ownerInbox.hidden = true;
    ownerLoginForm.hidden = false;
    ownerLoginForm.reset();
    $("#owner-email").textContent = "";
    setStatus(loginStatus, "تم تسجيل الخروج.");
    setStatus(inboxStatus, "");
  } catch (error) {
    setStatus(inboxStatus, `تعذر تسجيل الخروج: ${error.message}`, true);
  }
});

ownerDialog.addEventListener("close", () => {
  resetOwnerSession().catch((error) => showToast(`تعذر إنهاء الجلسة: ${error.message}`));
});

renderCategories();
