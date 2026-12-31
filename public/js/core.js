"use strict";
window.RePay = (() => {
  const digits = value => String(value ?? "").replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) - (d >= "۰" ? 0x06F0 : 0x0660)));
  // Capture numeric input before local validators. Preserve selection, skip IME
  // composition and never normalize email/password/date/opaque text fields.
  const normalizeField = (input, transform=digits) => {
    const before=String(input.value??""),after=transform(before);if(before===after)return;
    const start=input.selectionStart,end=input.selectionEnd,direction=input.selectionDirection;
    input.value=after;
    if(typeof start==="number"&&typeof end==="number"&&typeof input.setSelectionRange==="function"){
      try{input.setSelectionRange(transform(before.slice(0,start)).length,transform(before.slice(0,end)).length,direction||"none")}catch{}
    }
  };
  const normalizeNumericInput = event => {
    const input=event.target;if(event.isComposing||String(input?.tagName||"").toLowerCase()!=="input"||input.readOnly)return;
    if(!["text","tel","number","search"].includes(input.type||"text"))return;
    const mode=input.inputMode;
    if(!["numeric","decimal","tel"].includes(mode)&&!["tel","number"].includes(input.type))return;
    normalizeField(input,mode==="decimal"?v=>digits(v).replace(/٫/g,"."):digits);
  };
  if(typeof document!=="undefined"){
    document.addEventListener?.("input",normalizeNumericInput,true);
    document.addEventListener?.("compositionend",normalizeNumericInput,true);
  }
  const phone = value => digits(value).replace(/\D/g, "").slice(0, 10);
  const validPhone = value => /^05\d{8}$/.test(value);
  const money = (minor, decimals = 2) => {
    if (!Number.isSafeInteger(minor) || minor < 0) throw new Error("Invalid amount");
    return new Intl.NumberFormat("en-SA", { minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(minor / 100);
  };
  const safeId = value => {
    if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,160}$/.test(value)) throw new Error("Invalid ID");
    return value;
  };
  const validateReceipt = (data, id) => {
    if (!data || data.id !== id || data.currency !== "SAR" || !Number.isSafeInteger(data.amountMinor) || data.amountMinor <= 0 || !["pending", "paid", "failed", "cancelled"].includes(data.status)) throw new Error("Invalid receipt");
    return data;
  };
  // GitHub Pages is a static origin, so no cross-site cookie can hold the
  // login. A verified session token is kept in localStorage for one month
  // (30 days) from login, matching the server-side session expiry, so the
  // user stays signed in across reloads until it expires or they sign out.
  const split = location.origin === "https://wallet.repay.sa";
  const splitOrigin = "https://mcp.repay.sa";
  const tokenPattern = /^[0-9a-f]{64}$/;
  const splitRoutes = /^\/api\/(?:session|profile(?:\/(?:(?:email|phone)\/(?:request|verify)|deletion))?|auth\/(?:logout|register|check|otp\/(?:request|resend|verify)|deletion\/restore)|subscriptions(?:\/search|\/[a-f0-9]{32})?|wallet\/(?:test-cards(?:\/(?:remove|primary|agent)|\/[a-f0-9]{32}\/name)?|transfer-reviews\/[0-9a-f]{32}(?:\/acknowledge)?|vault\/(?:status|cards(?:\/[a-f0-9]{32})?|agent-grant)|passkeys(?:\/register\/(?:options|verify)|\/[A-Za-z0-9_=-]{8,1024})?|approvals\/[a-f0-9]{32}(?:\/(?:decision|challenge|assertion-options))?|agents\/connections(?:\/[A-Za-z0-9_-]{1,160})?|oauth\/requests\/[A-Za-z0-9_-]{1,160}(?:\/decision)?|payments(?:\/[A-Za-z0-9_-]{1,160})?|handoff\/[a-f0-9]{32}(?:\/(?:stream|events|input|complete))?))$/;
  const splitDestination = path => {
    if (typeof path !== "string" || !path.startsWith("/api/") || path.includes("#") || path.includes("\\") || path.includes("..")) throw Error("Invalid wallet API destination");
    const url = new URL(path, splitOrigin);
    if (url.origin !== splitOrigin || path !== url.pathname + url.search || !splitRoutes.test(url.pathname)) throw Error("Invalid wallet API destination");
    if (url.search) {
      if (url.pathname !== "/api/wallet/payments") throw Error("Invalid wallet API destination");
      const keys = [...url.searchParams.keys()];
      if (!keys.length || keys.some(key => key !== "limit" && key !== "cursor") || new Set(keys).size !== keys.length) throw Error("Invalid wallet API destination");
      if (url.searchParams.has("limit") && !/^(?:[1-9]|[1-4]\d|50)$/.test(url.searchParams.get("limit") || "")) throw Error("Invalid wallet API destination");
      if (url.searchParams.has("cursor") && !/^[A-Za-z0-9_-]{1,160}$/.test(url.searchParams.get("cursor") || "")) throw Error("Invalid wallet API destination");
    }
    return url;
  };
  const vaultCardPath = "/api/wallet/vault/cards";
  const vaultCardBody = data => {
    if (!data || typeof data !== "object") return data;
    const payload = {};
    if (typeof data.cardholderName === "string") payload.cardholderName = data.cardholderName;
    if (typeof data.number === "string") payload.number = data.number;
    if (typeof data.expiry === "string") payload.expiry = data.expiry;
    if (Number.isInteger(data.expiryMonth)) payload.expiryMonth = data.expiryMonth;
    if (Number.isInteger(data.expiryYear)) payload.expiryYear = data.expiryYear;
    return payload;
  };
  const requestBody = (path, method, data) => path === vaultCardPath && method === "POST" ? vaultCardBody(data) : /^\/api\/wallet\/vault\/cards\/[a-f0-9]{32}$/.test(path) && method === "PATCH" ? {agentEnabled: data?.agentEnabled === true} : data;
  const sessionLifetimeMs = 30*24*60*60*1000;
  const storageKey = "repay-wallet-session";
  let access = null, csrf = null, bootstrap = null, verified = false, restricted = false, deadline = 0, sessionTimer = null;
  const storeSession = () => { try{localStorage.setItem(storageKey,JSON.stringify({token:access,expiresAt:deadline}))}catch{} };
  const clearStoredSession = () => { try{localStorage.removeItem(storageKey)}catch{} };
  const reset = () => { if(sessionTimer!==null)window.clearTimeout?.(sessionTimer);sessionTimer=null;access=null;csrf=null;bootstrap=null;verified=false;restricted=false;deadline=0;clearStoredSession(); };
  const expire = () => { reset();window.dispatchEvent?.(new Event("repay-session-expired")); };
  const checkExpiry = () => { if(verified && Date.now()>=deadline)expire(); };
  // Chunk the timer: a single 30-day setTimeout overflows the 32-bit delay.
  const scheduleExpiry = () => {
    if(sessionTimer!==null)window.clearTimeout?.(sessionTimer);
    const remaining = deadline-Date.now();
    if(remaining<=0){expire();return}
    sessionTimer=window.setTimeout?.(()=>{if(Date.now()>=deadline)expire();else scheduleExpiry()},Math.min(remaining,24*60*60*1000))??null;
  };
  if(split){
    window.addEventListener?.("focus",checkExpiry);window.addEventListener?.("pageshow",checkExpiry);
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey)||"null");
      if(saved&&tokenPattern.test(saved.token||"")&&Number.isFinite(saved.expiresAt)&&saved.expiresAt>Date.now()){
        access=saved.token;verified=true;deadline=saved.expiresAt;scheduleExpiry();
      }else if(saved)clearStoredSession();
    }catch{}
  }

  // Attach the server's explicit reason ({status,retryAfterSeconds,field})
  // so the UI can explain exactly what happened instead of a generic error.
  async function apiError(response){
    const error=new Error("API request failed");error.status=response.status;
    try{const body=await response.json();if(body&&typeof body.status==="string"){error.code=body.status;error.retryAfterSeconds=body.retryAfterSeconds;error.field=body.field}else if(body&&typeof body.error==="string"){error.code=body.error}}catch{}
    return error;
  }
  async function splitRequest(path, method, data) {
    const url = splitDestination(path);
    const headers = { Accept: "application/json", Origin: "https://wallet.repay.sa" };
    if (access) headers.Authorization = "Bearer " + access;
    if (method !== "GET") {
      if (!access || !csrf) throw Error("Missing session");
      headers["X-CSRF-Token"] = csrf;
      headers["Content-Type"] = "application/json";
    }
    const body = requestBody(path, method, data);
    const response = await fetch(url, { method, headers, credentials: "omit", mode: "cors",
      redirect: "error", cache: "no-store", ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(path==="/api/wallet/payments/prepare"?45000:15000) });
    if (!response.ok) {
      if (restricted && (response.status===401||response.status===410)){const error=await apiError(response);reset();throw error}
      if (verified && response.status === 401 && path !== "/api/auth/otp/verify" && path !== "/api/profile/email/verify" && path !== "/api/profile/phone/verify") {
        expire();
      }
      throw await apiError(response);
    }
    const result = response.status === 204 ? {} : await response.json();
    if (path === "/api/session") {
      if (!tokenPattern.test(result.csrfToken || "")) throw Error("Invalid CSRF");
      if (!access) {
        if (!tokenPattern.test(result.sessionToken || "")) throw Error("Invalid session");
        access = result.sessionToken;
      } else if (result.sessionToken) throw Error("Unexpected session");
      csrf = result.csrfToken;
      return { csrfToken: csrf };
    }
    if (path === "/api/auth/otp/verify" || path === "/api/auth/deletion/restore") {
      // A pending-deletion proof is a short-lived credential only for restoration.
      // Never persist it, never let it authorize normal account or wallet reads.
      if(path==="/api/auth/otp/verify"&&result.status==="deletion_pending"){
        if(!tokenPattern.test(result.sessionToken||"")||typeof result.deletionDeadline!=="string"||!Number.isFinite(Date.parse(result.deletionDeadline))||Date.parse(result.deletionDeadline)<=Date.now()){reset();throw Error("Invalid deletion response")}
        reset();access=result.sessionToken;restricted=true;
        return {status:"deletion_pending",deletionDeadline:result.deletionDeadline};
      }
      if (result.status !== "verified" || !tokenPattern.test(result.sessionToken || "")) throw Error("Invalid verification response");
      reset();access=result.sessionToken;verified=true;deadline=Date.now()+sessionLifetimeMs;storeSession();scheduleExpiry();
      return { status: "verified" };
    }
    if(path==="/api/profile/deletion"&&result.status==="deletion_pending")reset();
    if (path === "/api/auth/logout") reset();
    return result;
  }
  async function splitSession() {
    if (access && csrf) return { csrfToken: csrf };
    if (!bootstrap) bootstrap = splitRequest("/api/session", "GET").finally(() => { bootstrap = null; });
    return bootstrap;
  }
  async function api(path, { method = "GET", data } = {}) {
    if (split) {
      checkExpiry();
      const destination=splitDestination(path);
      const route=destination.pathname;
      if(restricted&&!["/api/session","/api/auth/deletion/restore","/api/auth/logout"].includes(route))throw Error("Restricted deletion session");
      if(route==="/api/auth/deletion/restore"&&!restricted)throw Error("Fresh deletion proof required");
      if(route==="/api/subscriptions"&&!["GET","POST"].includes(method)||route==="/api/subscriptions/search"&&method!=="POST"||/^\/api\/subscriptions\/[a-f0-9]{32}$/.test(route)&&!["PATCH","DELETE"].includes(method))throw Error("Invalid subscription method");
      if(["/api/profile/deletion","/api/auth/deletion/restore"].includes(route)&&method!=="POST")throw Error("Invalid account deletion method");
      if(/^\/api\/wallet\/test-cards\/[a-f0-9]{32}\/name$/.test(route)&&method!=="PATCH")throw Error("Invalid card name method");
      if(route==="/api/wallet/vault/status"&&method!=="GET")throw Error("Invalid vault status method");
      if(route==="/api/wallet/vault/cards"&&!["GET","POST"].includes(method))throw Error("Invalid vault cards method");
      if(/^\/api\/wallet\/vault\/cards\/[a-f0-9]{32}$/.test(route)&&!["DELETE","PATCH"].includes(method))throw Error("Invalid vault card method");
      if(route==="/api/wallet/vault/agent-grant"&&method!=="POST")throw Error("Invalid agent grant method");
      if(/^\/api\/wallet\/approvals\/[a-f0-9]{32}$/.test(route)&&method!=="GET")throw Error("Invalid approval method");
      if(/^\/api\/wallet\/approvals\/[a-f0-9]{32}\/decision$/.test(route)&&method!=="POST")throw Error("Invalid approval decision method");
      if(/^\/api\/wallet\/approvals\/[a-f0-9]{32}\/challenge$/.test(route)&&!["GET","POST"].includes(method))throw Error("Invalid approval challenge method");
      if(/^\/api\/wallet\/approvals\/[a-f0-9]{32}\/assertion-options$/.test(route)&&method!=="POST")throw Error("Invalid approval assertion method");
      if(["/api/wallet/passkeys/register/options","/api/wallet/passkeys/register/verify"].includes(route)&&method!=="POST")throw Error("Invalid passkey method");
      if(route==="/api/wallet/passkeys"&&method!=="GET")throw Error("Invalid passkey list method");
      if(/^\/api\/wallet\/passkeys\/[A-Za-z0-9_=-]{8,1024}$/.test(route)&&method!=="DELETE")throw Error("Invalid passkey delete method");
      if(route==="/api/wallet/agents/connections"&&method!=="GET")throw Error("Invalid agent connections method");
      if(/^\/api\/wallet\/agents\/connections\/[A-Za-z0-9_-]{1,160}$/.test(route)&&method!=="DELETE")throw Error("Invalid agent disconnect method");
      if(/^\/api\/wallet\/oauth\/requests\/[A-Za-z0-9_-]{1,160}$/.test(route)&&method!=="GET")throw Error("Invalid oauth request method");
      if(/^\/api\/wallet\/oauth\/requests\/[A-Za-z0-9_-]{1,160}\/decision$/.test(route)&&method!=="POST")throw Error("Invalid oauth decision method");
      if(route==="/api/wallet/payments/prepare"&&method!=="POST")throw Error("Invalid preparation method");
      if(route!=="/api/wallet/payments/prepare"&&(route==="/api/wallet/payments"||/^\/api\/wallet\/payments\/[A-Za-z0-9_-]{1,160}$/.test(route))&&method!=="GET")throw Error("Invalid payments method");
      if(/^\/api\/wallet\/handoff\/[a-f0-9]{32}$/.test(route)&&method!=="GET")throw Error("Invalid handoff method");
      if(/^\/api\/wallet\/handoff\/[a-f0-9]{32}\/(?:stream|events)$/.test(route)&&method!=="GET")throw Error("Invalid handoff stream method");
      if(/^\/api\/wallet\/handoff\/[a-f0-9]{32}\/(?:input|complete)$/.test(route)&&method!=="POST")throw Error("Invalid handoff write method");
      if (route === "/api/session") {
        if (method !== "GET") throw Error("Invalid session method");
        return splitSession();
      }
      await splitSession();
      return splitRequest(path, method, data);
    }
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) throw new Error("Invalid API destination");
    const headers = { Accept: "application/json" };
    if (method !== "GET") {
      const session = await api("/api/session");
      if (typeof session.csrfToken !== "string" || !session.csrfToken) throw new Error("Missing CSRF token");
      headers["X-CSRF-Token"] = session.csrfToken;
      if (!(data instanceof FormData)) headers["Content-Type"] = "application/json";
    }
    const sameOriginBody = data instanceof FormData ? data : requestBody(path, method, data);
    const response = await fetch(url, { method, credentials: "same-origin", cache: "no-store", headers, ...(sameOriginBody ? { body: sameOriginBody instanceof FormData ? sameOriginBody : JSON.stringify(sameOriginBody) } : {}), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw await apiError(response);
    if (response.status === 204) return {};
    return response.json();
  }
  function clearChallenge() { for (const key of ["repay-otp-challenge", "repay-otp-deadline", "repay-otp-demo"]) sessionStorage.removeItem(key); }
  // The one notification mechanism for the whole wallet: a full-width
  // glass banner at the top (css/toast.css), short message, no final
  // period. Nothing is ever shown inline below fields.
  let toastTimer = null;
  function toast(label) {
    if (typeof document === "undefined" || !document.body) return;
    const text = String(label).replace(/[.。]+$/, "");
    document.querySelector(".toast")?.remove();
    const node = document.createElement("div");
    node.className = "toast";
    node.textContent = text;
    node.setAttribute("role", "status");
    document.body.append(node);
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.remove(), Math.max(4000, Math.min(9000, text.length * 70)));
  }
  function handoffUrl(id, suffix) {
    const path = "/api/wallet/handoff/" + id + suffix;
    if (split) return splitDestination(path).href;
    return new URL(path, location.origin).href;
  }
  async function handoffHeaders(accept) {
    const headers = { Accept: accept, Origin: split ? "https://wallet.repay.sa" : location.origin };
    if (split) {
      checkExpiry();
      await splitSession();
      if (access) headers.Authorization = "Bearer " + access;
    }
    return headers;
  }
  function readSse(response, onMessage, signal) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const pump = () => reader.read().then(({ done, value }) => {
      if (done || signal.aborted) return;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        const line = part.split("\n").find(item => item.startsWith("data:"));
        if (!line) continue;
        try { onMessage(JSON.parse(line.slice(5).trim())); } catch {}
      }
      return pump();
    });
    return pump();
  }
  function openHandoff(id, onMessage) {
    if (!/^[a-f0-9]{32}$/.test(id || "")) throw Error("Invalid handoff");
    const abort = new AbortController();
    let socket = null, closed = false;
    const send = input => {
      if (closed || !input || typeof input !== "object") return Promise.resolve();
      if (socket && socket.readyState === 1) { socket.send(JSON.stringify(input)); return Promise.resolve(); }
      return api("/api/wallet/handoff/" + id + "/input", { method: "POST", data: input });
    };
    const close = () => { closed = true; abort.abort(); try { socket?.close(); } catch {} };
    const startEvents = async () => {
      const headers = await handoffHeaders("text/event-stream");
      const response = await fetch(handoffUrl(id, "/events"), { method: "GET", headers, credentials: split ? "omit" : "same-origin", cache: "no-store", signal: abort.signal });
      if (!response.ok) throw await apiError(response);
      await readSse(response, onMessage, abort.signal);
    };
    const start = async () => {
      try {
        if (typeof WebSocket === "function") {
          const url = handoffUrl(id, "/stream").replace(/^http/, "ws");
          socket = new WebSocket(url);
          await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error("handoff socket")), 2500);
            socket.addEventListener("open", () => { clearTimeout(timer); resolve(); });
            socket.addEventListener("error", () => { clearTimeout(timer); reject(Error("handoff socket")); });
          });
          socket.addEventListener("message", event => { try { onMessage(JSON.parse(event.data)); } catch {} });
          socket.addEventListener("close", () => { if (!closed) startEvents().catch(() => {}); });
          return;
        }
      } catch { try { socket?.close(); } catch {} socket = null; }
      await startEvents();
    };
    start().catch(error => { if (!closed) onMessage({ type: "error", error }); });
    return { send, close };
  }
  return { digits, normalizeField, normalizeNumericInput, phone, validPhone, money, safeId, validateReceipt, api, openHandoff, clearChallenge, clearSession:reset, toast };
})();
