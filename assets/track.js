// Đo lượt xem Ngôi Sao Thời Gian 2026. Phần server và cách lấy số: xem TRACKING.md (gửi riêng cho dev).
//
// Gắn vào trang: đặt dòng này SAU đoạn <script> chính, điền địa chỉ API vào data-url. Để trống thì không gửi gì.
//   <script src="assets/track.js" data-url="/duong-dan/recap-visit"></script>
//
// Mỗi lượt có một mã riêng (sid). Trang gửi lên lúc mở trang chủ, lúc bấm Bắt đầu và vào được hành trình,
// mỗi khi tới một trang xa hơn, và khi lưu thiệp. Lần nào cũng gửi trạng thái mới nhất của cả lượt,
// nên lỡ mất một lần thì lần sau tự bù. Server giữ 1 dòng cho mỗi sid.
// Không gửi UID: server tự lấy UID từ phiên đăng nhập. Mở bằng ?dev=1 thì không ghi.
(() => {
  const url = document.currentScript.dataset.url, q = new URLSearchParams(location.search);
  if (!url || q.has("dev")) return;
  if (typeof Nav === "undefined" || !window.startJourney) return console.warn("track.js: không thấy Nav / startJourney, kiểm tra lại vị trí thẻ <script>");

  // Số của từng trang, giống số trong bảng DEV: 2 = Ngày đầu tiên … trang kết, Thiệp Hành Trình. Lấy từ danh sách FLOW của trang
  // nên thêm, bớt hay đổi thứ tự trang thì số tự khớp. Ai không có trang nào thì nhảy qua số đó.
  // Người chơi từ 1 ngày trở xuống đi từ trang 2 thẳng tới "Hẹn năm sau" (frameIt), tính như trang kết của họ.
  const PAGE = {}, ids = FLOW.map(f => f[0]);
  ["frame2", "frame3", ...(ids.includes("frame4") ? [] : ["frame4", "frame5", "frame6"]), ...ids].forEach((name, i) => PAGE[name] = i + 2); // bản giữa tháng 12 để 3 trang này ngoài FLOW
  const END = PAGE.frameIt = PAGE.frameEnd;
  const label = name => name === "frameIt" ? "Hẹn năm sau" : typeof TOC_NAME === "object" && TOC_NAME[name] || name;

  const UA = navigator.userAgent;
  const os = /iP(hone|ad|od)/.test(UA) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1) ? "ios" : /Android/.test(UA) ? "android" : "other";
  const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, "0")).join("");
  // Nguồn vào: utm_source trên link, không có thì lấy tên miền của trang dẫn tới
  const source = () => {
    let s = q.get("utm_source") || "";
    if (!s) try { const h = new URL(document.referrer).hostname; if (h !== location.hostname) s = h } catch (e) {}
    return s.slice(0, 40);
  };
  const fresh = src => ({sid: newId(), role_id: "", frame: 0, page: "Trang chủ", short: 0, done: 0, card: "", src, os});

  // Đăng nhập xong trang có thể tải lại. Lượt chưa bấm Bắt đầu thì dùng tiếp mã và nguồn vào cũ, không tính thành lượt mới
  const KEY = "stg26_visit";
  const keep = () => { try { visit.frame ? sessionStorage.removeItem(KEY) : sessionStorage.setItem(KEY, JSON.stringify(visit)) } catch (e) {} };
  let visit = null;
  try { visit = JSON.parse(sessionStorage.getItem(KEY)) } catch (e) {}
  visit = visit || fresh(source());

  // ---------- Gửi ----------
  const RETRY = [3000, 10000, 30000]; // mạng lỗi thì thử lại 3 lần, giãn dần; vẫn lỗi thì đợi tới lần gửi kế tiếp
  let pending = false, sending = false;
  const body = () => new URLSearchParams(visit);
  async function flush() {
    if (sending) return;
    sending = true;
    for (let fail = 0; pending;) {
      pending = false;
      let status = 0;
      try {
        status = (await fetch(url, {method: "POST", body: body(), credentials: "include", keepalive: true,
          signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined})).status;
      } catch (e) {}
      if (status >= 200 && status < 300) { fail = 0; continue }
      if (status >= 400 && status < 500 && status !== 429) break; // server từ chối: gửi lại y như cũ cũng vậy thôi
      pending = true;
      if (fail === RETRY.length) break;
      await new Promise(r => setTimeout(r, RETRY[fail++]));
    }
    sending = false;
  }
  const push = () => { keep(); pending = true; flush() };
  // Rời trang mà còn dữ liệu chưa gửi được: gửi nốt lần cuối
  let sent = "";
  const last = () => {
    const now = body().toString();
    if (pending && now !== sent && navigator.sendBeacon && navigator.sendBeacon(url, body())) sent = now;
  };
  addEventListener("pagehide", last);
  document.addEventListener("visibilitychange", () => { if (document.hidden) last() });

  // ---------- Ghi nhận ----------
  const begin = () => {
    if (visit.frame) visit = fresh(visit.src); // bấm Bắt đầu lần nữa mà chưa tải lại trang: lượt mới
    Object.assign(visit, {role_id: String(player.id), short: isThin() ? 1 : 0, frame: 1, page: "Lời chào, clip mở đầu"});
    push();
  };
  const reach = name => {
    const n = PAGE[name], end = n === END && !visit.done;
    if (!n || !visit.frame || (n <= visit.frame && !end)) return; // chưa bấm Bắt đầu, hoặc xem lại trang đã qua
    if (n > visit.frame) Object.assign(visit, {frame: n, page: label(name)});
    if (end) visit.done = 1;
    push();
  };
  const cardSaved = () => {
    const t = Card.tpl, had = visit.card ? visit.card.split(",") : [];
    if (t && !had.includes(t)) { visit.card = [...had, t].join(","); push() }
  };

  // Bám vào trang từ bên ngoài, không sửa code của trang. Phần đo có lỗi gì thì trang vẫn chạy bình thường
  const safe = (fn, ...a) => { try { fn(...a) } catch (e) { console.warn("track.js:", e) } };
  const start = window.startJourney, at = Nav.at;
  window.startJourney = function (...a) { safe(begin); return start.apply(this, a) };
  Nav.at = function (...a) { const r = at.apply(this, a); safe(reach, a[0]); return r };
  document.addEventListener("load", e => { if (e.target.matches && e.target.matches("#cdsh img.pv")) safe(cardSaved) }, true); // ảnh thiệp vừa vẽ xong, đang hiện cho người chơi lưu

  push(); // mở trang chủ
})();
