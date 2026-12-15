(() => {
  "use strict";

  // GRAVITY game foundation: retain the standalone profile and avatar paths.
  const action = "AgentSDK.user.getMyUserInfo";
  const timeoutMs = 5000;
  const query = new URLSearchParams(window.location.search);
  const isEmbedded = window.parent !== window;
  const isNative = Boolean(window.ReactNativeWebView);
  const isGravity = Boolean(window.AgentSDK?.user) || isEmbedded || isNative ||
    query.has("username") || query.has("userName");
  const hostTopInsetPx = window.KAGAMI_LAYOUT_CONFIG?.hostTopInsetPx ?? (isGravity ? 74 : 0);
  const configuredInset = Number(hostTopInsetPx);
  if (Number.isFinite(configuredInset) && configuredInset >= 0) {
    document.documentElement.style.setProperty("--default-host-top-inset", `${configuredInset}px`);
  }

  function firstValue(object, keys) {
    return keys.map((key) => object[key]).find((value) => typeof value === "string" && value.trim());
  }

  function normalizeProfile(response) {
    const root = response && (response.data || response.payload || response.result || response);
    const user = root && (root.user || root.userInfo || root.user_info || root.profile || root);
    if (!user || typeof user !== "object") return null;
    const name = firstValue(user, ["name", "nickname", "username", "user_name", "userName", "nick_name", "nickName", "player_name"]);
    const icon = firstValue(user, ["portrait", "avatar", "icon", "avatar_url", "avatarUrl", "head_img", "headimgurl", "profile_image", "profileImage"]);
    return name ? { name: name.trim(), icon } : null;
  }

  function legacyUserInfo() {
    return new Promise((resolve) => {
      const requestId = `profile_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const request = { type: "API", action, requestId, params: {} };
      const timer = window.setTimeout(() => finish(null), timeoutMs);

      function finish(response) {
        window.clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve(response);
      }

      function onMessage(event) {
        const fromParent = isEmbedded && (event.source === window.parent || event.source === window.top);
        if (!fromParent && !(isNative && event.source === null)) return;
        const data = event.data;
        if (!data || typeof data !== "object") return;
        if (data.type === "API_CALLBACK" && (data.requestId || data.id) === requestId) {
          finish(data.error || data.success === false ? null : data.result || data.payload || data.data || data);
        } else if (data.type === "USER_INFO" || data.type === "user_info") {
          const profile = data.payload || data.result || data.data || data;
          if (normalizeProfile(profile)) finish(profile);
        }
      }

      window.addEventListener("message", onMessage);
      if (isEmbedded) {
        window.parent.postMessage(request, "*");
        if (window.top !== window.parent) window.top.postMessage(request, "*");
      }
      if (isNative) window.ReactNativeWebView.postMessage?.(JSON.stringify(request));
    });
  }

  async function getProfile() {
    if (!isGravity) return null;
    const userApi = window.AgentSDK?.user;
    try {
      if (typeof userApi?.getMyUserInfo !== "function") {
        return normalizeProfile(await legacyUserInfo());
      }
      let timer;
      try {
        const timeout = new Promise((resolve) => { timer = window.setTimeout(() => resolve(null), timeoutMs); });
        return normalizeProfile(await Promise.race([userApi.getMyUserInfo(), timeout]));
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }

  function renderAvatar(target, profile) {
    const fallback = document.createElement("span");
    const firstCharacter = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(profile.name)[Symbol.iterator]().next().value?.segment
      : Array.from(profile.name)[0];
    fallback.textContent = firstCharacter || "名";
    if (profile.icon && /^https?:\/\//i.test(profile.icon)) {
      const image = document.createElement("img");
      image.alt = profile.name;
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => target.replaceChildren(fallback), { once: true });
      image.src = profile.icon;
      target.replaceChildren(image);
      return;
    }
    target.replaceChildren(fallback);
  }

  function reportScore(score) {
    if (!isEmbedded || !Number.isSafeInteger(score) || score < 0) return;
    try {
      window.parent.postMessage({ action: "report_score", score }, "*");
    } catch { /* Score delivery must not interrupt the result. */ }
  }

  window.KagamiGravity = { getProfile, renderAvatar, reportScore };
})();
