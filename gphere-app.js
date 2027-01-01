(() => {
  "use strict";
  const SUPABASE_URL = "https://amlhteyomifpshdlides.supabase.co";
  const SUPABASE_KEY = "sb_publishable_nRSqB8FtMG7N8pFWt45vMw_ApZpZUJE";
  const TURNSTILE_SITE_KEY = "0x4AAAAAAHMiHSZf2Hcskbta";
  const supabase = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  if (!supabase) { console.error("GPhere: Supabase SDK did not load."); return; }
  window.gphereSupabase = supabase;
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch]));
  let session = null, user = null, captchaWidget = null, captchaToken = "", communityCache = [];
  const toast = (message) => {
    let node = $("#gphere-live-toast");
    if (!node) { node = document.createElement("div"); node.id = "gphere-live-toast"; node.className = "gphere-live-toast"; document.body.appendChild(node); }
    node.textContent = message; node.classList.add("show"); setTimeout(() => node.classList.remove("show"), 3500);
  };
  const callFunction = async (name, body) => {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error) throw new Error(data?.error || error.message || "Request failed.");
    if (data?.ok === false) throw new Error(data.error || "Request failed.");
    return data;
  };
  const refreshSession = async () => {
    const { data } = await supabase.auth.getSession();
    session = data.session; user = session?.user ?? null;
    updateHeader();
  };
  const updateHeader = () => {
    const cta = document.querySelector("[data-auth-open]");
    if (cta) {
      cta.textContent = user ? "My GPhere ↗" : "Start publishing ↗";
      cta.removeAttribute("data-auth-open");
      cta.dataset.gphereAccount = "true";
    }
    let account = $("#gphere-account-chip");
    if (!account) {
      account = document.createElement("button"); account.id = "gphere-account-chip"; account.className = "btn gphere-account-chip";
      const nav = $(".nav-links");
      (nav?.parentElement || document.querySelector("header .container") || document.querySelector("header"))?.appendChild(account);
    }
    account.textContent = user ? "Dashboard ↗" : "Log in ↗";
    account.hidden = !user;
    account.onclick = () => user ? openDashboard() : openAuth();
    if (!user && cta) { cta.textContent = "Start publishing ↗"; cta.dataset.authOpen = ""; delete cta.dataset.gphereAccount; }
  };
  const getCaptcha = () => new Promise((resolve, reject) => {
    if (!window.turnstile) {
      const started = Date.now();
      const wait = setInterval(() => {
        if (window.turnstile) { clearInterval(wait); getCaptcha().then(resolve,reject); }
        else if (Date.now() - started > 12000) { clearInterval(wait); reject(new Error("Security check could not load. Check your connection and refresh.")); }
      }, 150);
      return;
    }
    const host = $("#gphere-captcha");
    if (!host) return reject(new Error("Security check is unavailable."));
    host.innerHTML = "";
    captchaToken = "";
    captchaWidget = window.turnstile.render(host, {
      sitekey: TURNSTILE_SITE_KEY,
      callback: token => { captchaToken = token; resolve(token); },
      "expired-callback": () => { captchaToken = ""; },
      "error-callback": () => reject(new Error("Security check failed. Please reload it."))
    });
  });
  const resetCaptcha = () => { if (window.turnstile && captchaWidget !== null) window.turnstile.reset(captchaWidget); captchaToken = ""; };
  const showAuthMessage = (message, error = false) => {
    const el = $("#auth-message"); if (el) { el.textContent = message; el.style.color = error ? "#b42318" : ""; }
  };
  const addAuthFields = () => {
    const nameWrap = $("#auth-name-wrap");
    if (!nameWrap || $("#auth-username-wrap")) return;
    const wrap = document.createElement("div");
    wrap.id = "auth-username-wrap"; wrap.hidden = true;
    wrap.innerHTML = '<label class="auth-field" for="auth-username">Username</label><input class="auth-input" id="auth-username" name="username" type="text" placeholder="Choose a username" autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" required><p class="auth-message" id="auth-username-status" aria-live="polite"></p>';
    nameWrap.after(wrap);
    const confirmWrap = document.createElement("div");
    confirmWrap.id = "auth-confirm-password-wrap"; confirmWrap.hidden = true;
    confirmWrap.innerHTML = '<label class="auth-field" for="auth-confirm-password">Confirm password</label><input class="auth-input" id="auth-confirm-password" name="confirmPassword" type="password" placeholder="Enter your password again" autocomplete="new-password" minlength="8">';
    $("#auth-password")?.parentElement?.insertBefore(confirmWrap, $("#auth-submit"));
    const captcha = document.createElement("div"); captcha.id = "gphere-captcha"; captcha.className = "gphere-captcha";
    $("#auth-submit")?.before(captcha);
    const note = $(".auth-note"); if (note) note.textContent = "Use a valid email address. Verify your email if GPhere asks you to.";
  };
  addAuthFields();
  const openAuthSafe = () => {
    if (typeof window.openAuth === "function") window.openAuth();
    else { $("#auth-overlay")?.classList.add("open"); $("#auth-overlay")?.setAttribute("aria-hidden","false"); }
    addAuthFields();
    setTimeout(() => { if (window.turnstile && $("#gphere-captcha") && !$("#gphere-captcha").children.length) { try { captchaWidget = window.turnstile.render("#gphere-captcha",{sitekey:TURNSTILE_SITE_KEY,callback:t=>captchaToken=t,"expired-callback":()=>captchaToken=""}); } catch {} } }, 150);
  };
  const setAuthMode = isRegister => {
    const usernameWrap=$("#auth-username-wrap"), confirmWrap=$("#auth-confirm-password-wrap");
    if(usernameWrap) usernameWrap.hidden=!isRegister;
    if(confirmWrap) confirmWrap.hidden=!isRegister;
    const password=$("#auth-password");
    if(password) password.autocomplete=isRegister?"new-password":"current-password";
    const confirm=$("#auth-confirm-password");
    if(confirm) confirm.required=isRegister;
    const username=$("#auth-username");
    if(username) username.required=isRegister;
    showAuthMessage("");
  };
  ["auth-login-tab","auth-register-tab"].forEach(id => $("#"+id)?.addEventListener("click", () => setAuthMode(id==="auth-register-tab")));
  let usernameCheckTimer=null, usernameCheckValue="";
  const usernameInput=$("#auth-username");
  usernameInput?.addEventListener("input", () => {
    const value=usernameInput.value.trim();
    const status=$("#auth-username-status");
    usernameCheckValue="";
    if(status){status.textContent="";status.style.color="";}
    clearTimeout(usernameCheckTimer);
    if(!/^[A-Za-z0-9_]{3,24}$/.test(value)) {
      if(value && status){status.textContent="Use 3–24 letters, numbers or underscores.";status.style.color="#b42318";}
      return;
    }
    if(status) status.textContent="Checking username…";
    usernameCheckTimer=setTimeout(async()=>{
      try {
        const result=await callFunction("gphere-auth",{action:"check_username",username:value});
        if(usernameInput.value.trim()!==value) return;
        usernameCheckValue=value;
        if(status){status.textContent=result.available?"Username is available.":"That username is already taken.";status.style.color=result.available?"#18794e":"#b42318";}
      } catch(error) {
        if(usernameInput.value.trim()===value && status){status.textContent="Could not check right now. We’ll verify when you register.";status.style.color="#8a5b00";}
      }
    },350);
  });
  document.addEventListener("click", event => {
    const trigger=event.target.closest("[data-auth-open]");
    if(trigger && user){event.preventDefault();event.stopImmediatePropagation();openDashboard();}
  }, true);
  const oldAuthOpen = document.querySelectorAll("[data-auth-open]");
  oldAuthOpen.forEach(button => button.addEventListener("click", () => setTimeout(() => {
    addAuthFields();
    if (window.turnstile && $("#gphere-captcha") && !$("#gphere-captcha").children.length) {
      try { captchaWidget = window.turnstile.render("#gphere-captcha",{sitekey:TURNSTILE_SITE_KEY,callback:t=>captchaToken=t,"expired-callback":()=>captchaToken=""}); } catch {}
    }
  }, 100)));
  $("#auth-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = $("#auth-submit"); submit.disabled = true;
    showAuthMessage("Completing security check…");
    try {
      const token = await getCaptcha();
      const isRegister = $("#auth-register-tab")?.classList.contains("active");
      const identity = $("#auth-identity").value.trim();
      const password = $("#auth-password").value;
      let payload;
      if (isRegister) {
        const fullName = $("#auth-display-name").value.trim();
        const username = $("#auth-username")?.value.trim() || "";
        const confirmPassword = $("#auth-confirm-password")?.value || "";
        if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) throw new Error("Username must be 3–24 letters, numbers or underscores.");
        if (password !== confirmPassword) throw new Error("The passwords do not match. Please enter them again.");
        if (usernameCheckValue !== username) {
          const availability=await callFunction("gphere-auth",{action:"check_username",username});
          if(!availability.available) throw new Error("That username is already taken. Choose another.");
        }
        payload = { action:"signup", email:identity, password, fullName, username, captchaToken:token };
      } else payload = { action:"login", identity, password, captchaToken:token };
      const result = await callFunction("gphere-auth", payload);
      if (result.session) {
        const { error } = await supabase.auth.setSession({ access_token:result.session.access_token, refresh_token:result.session.refresh_token });
        if (error) throw error;
        await refreshSession();
        if (typeof window.closeAuth === "function") window.closeAuth();
        toast(isRegister ? "Welcome to GPhere. Your account is ready." : "Welcome back.");
        openDashboard();
      } else {
        showAuthMessage("Account created. Check your inbox for the verification email, then log in.");
        resetCaptcha();
      }
    } catch (error) {
      showAuthMessage(error.message || "Could not complete your request.", true);
      resetCaptcha();
    } finally { submit.disabled = false; }
  });
  const modal = (id, title, content) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("div"); el.id = id; el.className = "gphere-modal";
      el.innerHTML = '<section class="gphere-modal-card" role="dialog" aria-modal="true"><button type="button" class="gphere-modal-close" aria-label="Close">×</button><div class="eyebrow">GPhere member space</div><h2></h2><div class="gphere-modal-content"></div></section>';
      document.body.appendChild(el);
      $(".gphere-modal-close", el).onclick = () => el.classList.remove("open");
      el.addEventListener("click", e => { if (e.target === el) el.classList.remove("open"); });
    }
    $("h2", el).textContent = title; $(".gphere-modal-content", el).innerHTML = content; el.classList.add("open"); return el;
  };
  const openDashboard = async () => {
    if (!user) return openAuthSafe();
    const el = modal("gphere-dashboard", "Your publishing dashboard", '<p>Loading your account…</p>');
    try {
      const { data: profile } = await supabase.from("public_profiles").select("full_name,username").eq("id",user.id).maybeSingle();
      const { data: own, error } = await supabase.from("articles").select("id,title,slug,status,created_at").eq("author_id",user.id).order("created_at",{ascending:false}).limit(50);
      if (error) throw error;
      const rows = (own || []).map(a => '<div class="gphere-list-row"><div><strong>'+esc(a.title)+'</strong><small>'+esc(a.status)+' · '+new Date(a.created_at).toLocaleDateString()+'</small></div>'+(a.status==="published" ? '<button class="gphere-small-button" data-share="'+esc(a.slug)+'">Share</button>' : '')+'</div>').join("") || '<p>You have not submitted any articles yet.</p>';
      $(".gphere-modal-content",el).innerHTML = '<p class="gphere-muted">Signed in as '+esc(profile?.full_name || user.email)+' · @'+esc(profile?.username || "")+'</p><div class="gphere-dashboard-actions"><button class="btn" id="gphere-write">Write an article ↗</button><button class="btn-outline" id="gphere-review">Moderation queue</button><button class="gphere-small-button" id="gphere-logout">Log out</button></div><h3>Your articles ('+(own?.length || 0)+'/50)</h3><div class="gphere-list">'+rows+'</div><p class="gphere-muted">Submitted articles are reviewed before they appear publicly.</p>';
      $("#gphere-write",el).onclick = openEditor;
      $("#gphere-review",el).onclick = openModeration;
      $("#gphere-logout",el).onclick = async () => { await supabase.auth.signOut(); await refreshSession(); el.classList.remove("open"); toast("You are logged out."); };
      el.querySelectorAll("[data-share]").forEach(b => b.onclick = () => { const link = location.origin + location.pathname + "?community=" + encodeURIComponent(b.dataset.share); navigator.clipboard?.writeText(link).then(()=>toast("Article link copied."),()=>prompt("Copy this article link",link)); });
    } catch (error) { $(".gphere-modal-content",el).innerHTML = '<p class="gphere-error">'+esc(error.message)+'</p>'; }
  };
  const openEditor = () => {
    if (!user) return openAuthSafe();
    const el = modal("gphere-editor", "Publish an article", '<form id="gphere-publish-form" class="gphere-editor-form"><label>Article title<input name="title" required minlength="5" maxlength="120"></label><label>Short description<textarea name="description" required minlength="20" maxlength="240" rows="3"></textarea></label><label>Tags <span class="gphere-muted">(up to 5, comma separated)</span><input name="tags" placeholder="Technology, Business"></label><label>Cover image<input name="cover" type="file" accept="image/png,image/jpeg,image/webp" required></label><label>Article content<textarea name="body" required minlength="100" maxlength="60000" rows="12" placeholder="Write your article here…"></textarea></label><div id="gphere-publish-captcha"></div><p class="gphere-muted">Maximum 50 articles per account · Maximum 2 external links per article · All submissions are reviewed.</p><button class="btn" type="submit">Submit for review ↗</button><p class="gphere-form-message" aria-live="polite"></p></form>');
    const host = $("#gphere-publish-captcha",el);
    if (window.turnstile) captchaWidget = window.turnstile.render(host,{sitekey:TURNSTILE_SITE_KEY,callback:t=>captchaToken=t,"expired-callback":()=>captchaToken=""});
    $("#gphere-publish-form",el).onsubmit = async e => {
      e.preventDefault(); const form=e.currentTarget; const button=$("button[type=submit]",form); button.disabled=true;
      const message=$(".gphere-form-message",form); message.textContent="Uploading your cover and submitting…";
      try {
        if (!captchaToken) throw new Error("Complete the security check first.");
        const file=form.elements.cover.files[0];
        if (!file || file.size > 5*1024*1024) throw new Error("Choose a PNG, JPG or WebP cover image up to 5 MB.");
        const safeName=file.name.toLowerCase().replace(/[^a-z0-9.-]/g,"-").slice(-80);
        const path=user.id+"/"+crypto.randomUUID()+"-"+safeName;
        const {error:uploadError}=await supabase.storage.from("article-covers").upload(path,file,{contentType:file.type,upsert:false});
        if(uploadError) throw uploadError;
        const tags=form.elements.tags.value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,5);
        const result=await callFunction("publish-article",{title:form.elements.title.value,description:form.elements.description.value,body:form.elements.body.value,tags,coverImagePath:path,captchaToken});
        message.textContent="Submitted for review. It will appear publicly after approval.";
        toast("Article submitted for moderation.");
        setTimeout(()=>el.classList.remove("open"),1600);
        resetCaptcha();
      } catch(error) { message.textContent=error.message || "Submission failed."; message.classList.add("gphere-error"); resetCaptcha(); }
      finally { button.disabled=false; }
    };
  };
  const openModeration = async () => {
    const el=modal("gphere-moderation","Moderation queue",'<p>Checking your permissions…</p>');
    try {
      const result=await callFunction("moderate-article",{action:"list"});
      const rows=(result.articles||[]).map(a=>'<article class="gphere-review-card"><h3>'+esc(a.title)+'</h3><p>'+esc(a.description)+'</p><small>By '+esc(a.author_name)+' (@'+esc(a.author_username)+')</small><div><button class="btn" data-approve="'+esc(a.id)+'">Approve</button> <button class="gphere-small-button" data-reject="'+esc(a.id)+'">Reject</button></div></article>').join("") || "<p>No articles are waiting for review.</p>";
      $(".gphere-modal-content",el).innerHTML=rows;
      el.querySelectorAll("[data-approve],[data-reject]").forEach(btn=>btn.onclick=async()=>{
        btn.disabled=true;
        try { await callFunction("moderate-article",{action:"update",articleId:btn.dataset.approve||btn.dataset.reject,status:btn.dataset.approve?"published":"rejected"}); btn.closest(".gphere-review-card").remove(); toast("Moderation decision saved."); }
        catch(error){toast(error.message);btn.disabled=false;}
      });
    } catch(error) { $(".gphere-modal-content",el).innerHTML='<p class="gphere-error">'+esc(error.message)+'</p>'; }
  };
  const loadCommunity = async () => {
    const host=$("#community-articles-list"); if(!host) return;
    host.innerHTML='<p class="gphere-muted">Loading community stories…</p>';
    try {
      const result=await callFunction("public-articles",{});
      communityCache=result.articles||[];
      if(!communityCache.length){host.innerHTML='<div class="community-empty-mark">G</div><h2>Community stories are on their way.</h2><p>Be among the first to share an idea, a lesson or a story.</p><button class="btn" id="gphere-first-publish">Join the community ↗</button>';$("#gphere-first-publish",host)?.addEventListener("click",openAuthSafe);return;}
      host.className="gphere-community-grid";
      host.innerHTML=communityCache.map(a=>'<button class="gphere-community-card" type="button" data-community-slug="'+esc(a.slug)+'"><img src="'+esc(a.cover_url)+'" alt="" loading="lazy"><span class="gphere-community-card-body"><small>'+esc((a.tags||[]).join(" · ")||"Community story")+'</small><strong>'+esc(a.title)+'</strong><span>'+esc(a.description)+'</span><small>By '+esc(a.author?.full_name||"GPhere member")+' · '+new Date(a.published_at||a.created_at).toLocaleDateString()+'</small></span></button>').join("");
    } catch(error) { host.innerHTML='<p class="gphere-error">Community stories could not be loaded. Please refresh.</p>'; }
  };
  window.renderCommunityArticle = async (slug, options={}) => {
    try {
      const result=await callFunction("public-articles",{slug});
      const a=result.article, target=$("#article-detail-content");
      const cover=a.cover_url ? '<img class="article-detail-cover" src="'+esc(a.cover_url)+'" alt="'+esc(a.title)+'">' : "";
      const body=String(a.body||"").split(/\n{2,}/).map(p=>'<p>'+esc(p).replace(/\n/g,"<br>")+'</p>').join("");
      target.innerHTML=cover+'<div class="article-detail-category">Community article</div><h1 class="article-detail-title">'+esc(a.title)+'</h1><div class="article-detail-meta">By '+esc(a.author?.full_name||"GPhere member")+' · '+new Date(a.published_at||a.created_at).toLocaleDateString()+'</div><div class="article-detail-body"><p class="article-lead">'+esc(a.description)+'</p>'+body+'</div><button class="gphere-small-button" id="gphere-share-current">Copy article link</button>';
      $("#gphere-share-current").onclick=()=>{const link=location.href;navigator.clipboard?.writeText(link).then(()=>toast("Article link copied."),()=>prompt("Copy this link",link));};
      if(!options.fromHistory){const url=new URL(location.href);url.searchParams.delete("article");url.searchParams.set("community",slug);history.pushState({gphere:true,community:slug},"",url.pathname+url.search);}
      if(typeof window.showPage==="function")window.showPage("article",{fromHistory:true});
      window.scrollTo({top:0,behavior:"smooth"});
    } catch(error) { toast(error.message || "Article could not be opened."); }
  };
  document.addEventListener("click",event=>{
    const card=event.target.closest("[data-community-slug]");
    if(card){window.renderCommunityArticle(card.dataset.communitySlug);return;}
    if(event.target.closest("[data-gphere-account]")){openDashboard();}
  });
  const initial=new URL(location.href);
  if(initial.searchParams.get("community")) window.renderCommunityArticle(initial.searchParams.get("community"),{fromHistory:true});
  else if(initial.searchParams.get("page")==="community") loadCommunity();
  document.querySelectorAll('[data-page="community"]').forEach(b=>b.addEventListener("click",()=>setTimeout(loadCommunity,150)));
  supabase.auth.onAuthStateChange((_event,nextSession)=>{session=nextSession;user=nextSession?.user??null;updateHeader();});
  refreshSession();
  setTimeout(()=>{if($("#community-articles-list"))loadCommunity();},600);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".gphere-modal.open").forEach(x=>x.classList.remove("open"));});
})();
