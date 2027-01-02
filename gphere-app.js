(() => {
  "use strict";
  const SUPABASE_URL = "https://amlhteyomifpshdlides.supabase.co";
  const SUPABASE_KEY = "sb_publishable_nRSqB8FtMG7N8pFWt45vMw_ApZpZUJE";
  const API = SUPABASE_URL + "/functions/v1/";
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let currentSession = null;
  let currentProfile = null;
  let publishWidget = null;
  let publishCaptchaToken = "";
  let publishBusy = false;
  let pendingProtectedPage = null;
  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const dateText = (value) => value ? new Date(value).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}) : "";
  async function endpoint(name, body, token) {
    const headers = { "Content-Type":"application/json", "apikey":SUPABASE_KEY };
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(API + name, { method:"POST", headers, body:JSON.stringify(body || {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw new Error(data.error || "The request could not be completed.");
    return data;
  }
  function routeFor(page) {
    const map = { home:"/", blogs:"/blogs", community:"/community", about:"/about", terms:"/terms", ads:"/ads", write:"/write", workspace:"/workspace", profile:"/profile" };
    if (page === "article") return window.__gpCommunitySlug ? "/article/" + encodeURIComponent(window.__gpCommunitySlug) : "/?editorial=" + (window.__gpEditorialIndex ?? 0);
    return map[page] || "/";
  }
  function setPage(page, options = {}) {
    if (["write","workspace","profile"].includes(page) && !currentSession) {
      pendingProtectedPage = page;
      if (typeof window.openAuth === "function") window.openAuth();
      return;
    }
    if (["write","workspace","profile"].includes(page)) pendingProtectedPage = null;
    document.querySelectorAll(".page").forEach(node => node.classList.toggle("active", node.id === "page-" + page));
    document.querySelectorAll(".nav-link").forEach(node => node.classList.toggle("active", node.dataset.page === page));
    if (!options.noHistory) {
      const url = options.url || routeFor(page);
      history.pushState({ page, slug:window.__gpCommunitySlug || null }, "", url);
    }
    window.scrollTo({top:0,behavior:"smooth"});
    if (page === "community") loadCommunityArticles();
    if (page === "write") {
      refreshEditorWorkspace();
      mountPublishCaptcha();
    }
    if (page === "workspace") loadWorkspaceArticles();
    if (page === "profile") loadProfilePage();
  }
  window.showPage = setPage;
  window.openGpherePublisher = async function() {
    const { data, error } = await db.auth.getSession();
    if (error) { console.error("Session check failed", error); pendingProtectedPage = "write"; window.openAuth?.(); return; }
    currentSession = data.session;
    if (!currentSession) {
      pendingProtectedPage = "write";
      window.openAuth?.();
      return;
    }
    pendingProtectedPage = null;
    await loadProfile();
    setPage("write");
  };
  const originalRenderArticle = window.renderArticle;
  if (typeof originalRenderArticle === "function") {
    window.renderArticle = function(index) {
      window.__gpCommunitySlug = null;
      window.__gpEditorialIndex = Number(index) || 0;
      originalRenderArticle(index);
      const back = $("#page-article .article-back");
      if (back) { back.dataset.page = "blogs"; back.textContent = "← Back to all blogs"; }
    };
  }
  async function routeFromLocation() {
    let path = "/";
    try { path = decodeURIComponent(location.pathname).replace(/\/+$/,"") || "/"; }
    catch { path = location.pathname.replace(/\/+$/,"") || "/"; }
    if (path.startsWith("/article/")) {
      const slug = path.slice("/article/".length);
      if (slug) { renderCommunityArticle(slug, { noHistory:true }); return; }
    }
    const editorial = new URLSearchParams(location.search).get("editorial");
    if (editorial !== null && /^\d+$/.test(editorial) && originalRenderArticle) {
      window.__gpRouting = true;
      window.__gpEditorialIndex = Number(editorial);
      originalRenderArticle(Number(editorial));
      window.__gpRouting = false;
      return;
    }
    const page = ({"/":"home","/blogs":"blogs","/community":"community","/about":"about","/terms":"terms","/ads":"ads","/write":"write","/workspace":"workspace","/profile":"profile"})[path] || "home";
    if (["write","workspace","profile"].includes(page)) {
      const {data,error} = await db.auth.getSession();
      if (!error) {
        currentSession = data.session;
        await loadProfile();
      }
    }
    setPage(page,{noHistory:true});
  }
  window.addEventListener("popstate", routeFromLocation);

  function updateHeader() {
    const root = $("#header-account");
    if (!root) return;
    if (!currentSession) {
      root.innerHTML = '<button class="btn" id="header-start-publishing" data-auth-open>Start publishing ↗</button>';
      return;
    }
    const name = currentProfile?.full_name || currentProfile?.username || currentSession.user.email || "My account";
    root.innerHTML = '<button class="btn-outline" type="button" data-page="workspace">My Workspace</button><button class="account-profile-button" type="button" data-page="profile" aria-label="My profile" title="My profile"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.8 20c.8-3.4 3.2-5.2 7.2-5.2s6.4 1.8 7.2 5.2"></path></svg></button>';
    const title = $("#header-account");
    title.setAttribute("aria-label", "Signed in as " + name);
  }
  async function loadProfile() {
    if (!currentSession) { currentProfile = null; updateHeader(); return; }
    const { data, error } = await db.from("profiles").select("id,full_name,username,avatar_url,role,is_banned").eq("id",currentSession.user.id).maybeSingle();
    if (error) console.error("Profile load failed",error);
    currentProfile = data || null;
    updateHeader();
  }
  async function signOut() {
    const { error } = await db.auth.signOut();
    if (error) { alert(error.message); return; }
    currentSession = null;
    currentProfile = null;
    pendingProtectedPage = null;
    updateHeader();
    setPage("home");
  }
  db.auth.onAuthStateChange((_event, session) => {
    currentSession = session;
    queueMicrotask(async () => {
      await loadProfile();
      if (session && pendingProtectedPage) {
        const destination = pendingProtectedPage;
        pendingProtectedPage = null;
        setPage(destination);
      }
      if (session && document.querySelector("#page-write.active")) refreshEditorWorkspace();
    });
  });
  db.auth.getSession().then(async ({data}) => {
    currentSession = data.session;
    await loadProfile();
    if (currentSession && pendingProtectedPage) { const destination=pendingProtectedPage; pendingProtectedPage=null; setPage(destination); }
  });

  function statusText(message, isError = false) {
    const node = $("#publish-message");
    if (!node) return;
    node.textContent = message;
    node.style.color = isError ? "#a63e32" : "var(--green)";
  }
  function mountPublishCaptcha() {
    if (!$("#publish-turnstile") || !window.turnstile) return;
    if (publishWidget !== null) {
      try { window.turnstile.reset(publishWidget); } catch {}
      return;
    }
    publishWidget = window.turnstile.render("#publish-turnstile", {
      sitekey:"0x4AAAAAAHMiHSZf2Hcskbta",
      theme:"light",
      callback:(token) => { publishCaptchaToken = token; },
      "expired-callback":() => { publishCaptchaToken = ""; },
      "error-callback":() => { publishCaptchaToken = ""; statusText("Security verification failed to load. Refresh and try again.",true); }
    });
  }
  function resetPublishCaptcha() {
    publishCaptchaToken = "";
    if (window.turnstile && publishWidget !== null) window.turnstile.reset(publishWidget);
  }
  async function refreshEditorWorkspace() {
    if (!currentSession) return;
    const name = currentProfile?.full_name || "GPhere creator";
    $("#creator-name").textContent = name;
    $("#creator-handle").textContent = currentProfile?.username ? "@" + currentProfile.username : currentSession.user.email;
    if (currentProfile?.is_banned) {
      statusText("This account is currently restricted from publishing.",true);
      $("#publish-submit").disabled = true;
    } else {
      $("#publish-submit").disabled = false;
    }
    await loadMyArticles();
    if (currentProfile && ["admin","moderator"].includes(currentProfile.role)) {
      if (!$("#moderation-panel")) {
        const panel = document.createElement("section");
        panel.className = "my-submissions";
        panel.id = "moderation-panel";
        panel.innerHTML = '<div class="publish-form-heading"><h2>Review queue</h2><button class="btn-outline" id="refresh-moderation" type="button">Refresh queue</button></div><div id="moderation-list"><p class="form-note">Loading pending articles…</p></div>';
        $("#page-write .write-page").append(panel);
        $("#refresh-moderation").addEventListener("click",loadModerationQueue);
      }
      await loadModerationQueue();
    } else {
      $("#moderation-panel")?.remove();
    }
  }

  async function loadWorkspaceArticles() {
    const host = $("#workspace-published-list");
    if (!host || !currentSession) return;
    host.innerHTML = '<p class="form-note">Loading your published blogs…</p>';
    $("#workspace-published-count").textContent = "…";
    const {data,error} = await db.from("articles")
      .select("id,title,slug,description,tags,cover_image_path,published_at")
      .eq("author_id",currentSession.user.id).eq("status","published")
      .order("published_at",{ascending:false}).limit(50);
    if (error) {
      host.innerHTML = '<div class="community-empty"><h2>We could not load your blogs.</h2><p>Please check your connection and try again.</p><button class="btn-outline" id="retry-workspace" type="button">Try again</button></div>';
      $("#workspace-published-count").textContent = "—";
      $("#retry-workspace")?.addEventListener("click",loadWorkspaceArticles);
      console.error("Workspace articles failed",error);
      return;
    }
    const articles = data || [];
    $("#workspace-published-count").textContent = String(articles.length);
    if (!articles.length) {
      host.innerHTML = '<div class="community-empty"><div class="community-empty-mark">G</div><h2>Your publishing journey starts here.</h2><p>You have not published any blogs yet. Write your first story and submit it for review.</p><button class="btn" type="button" data-page="write">Add your first blog ↗</button></div>';
      return;
    }
    host.innerHTML = '<div class="workspace-article-grid">' + articles.map(article => {
      const cover = db.storage.from("article-covers").getPublicUrl(article.cover_image_path).data.publicUrl;
      return '<article class="workspace-article-card"><img loading="lazy" src="'+esc(cover)+'" alt="'+esc(article.title)+' cover"><div class="workspace-article-card-copy"><span class="member-category">Published · '+dateText(article.published_at)+'</span><h3>'+esc(article.title)+'</h3><p>'+esc(article.description)+'</p><button class="btn-outline" type="button" data-open-member="'+esc(article.slug)+'">View published blog ↗</button></div></article>';
    }).join("") + '</div>';
  }

  function profileMessage(id,message,isError=false) {
    const node=$(id);
    if (!node) return;
    node.textContent=message;
    node.style.color=isError?"#a63e32":"var(--green)";
  }
  function showProfileAvatar(url) {
    const host=$("#profile-avatar-preview");
    if (!host) return;
    if (url) host.innerHTML='<img src="'+esc(url)+'" alt="Your profile photo">';
    else host.innerHTML='<span id="profile-avatar-initials">'+esc((currentProfile?.full_name||"G").trim().charAt(0).toUpperCase())+'</span>';
  }
  function loadProfilePage() {
    if (!currentSession) return;
    $("#profile-full-name").value=currentProfile?.full_name||"";
    $("#profile-username").value=currentProfile?.username||"";
    $("#profile-email").value=currentSession.user.email||"";
    $("#profile-avatar-file").value="";
    const path=currentProfile?.avatar_url;
    const url=path?db.storage.from("profile-avatars").getPublicUrl(path).data.publicUrl:null;
    showProfileAvatar(url);
    profileMessage("#profile-message","");
    profileMessage("#profile-email-message","");
    profileMessage("#profile-password-message","");
  }
  async function saveProfile(event) {
    event.preventDefault();
    if (!currentSession) return;
    const fullName=$("#profile-full-name").value.trim();
    const username=$("#profile-username").value.trim();
    const file=$("#profile-avatar-file").files?.[0];
    if (fullName.length<2||fullName.length>100) return profileMessage("#profile-message","Name must be 2–100 characters.",true);
    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) return profileMessage("#profile-message","Username must contain 3–24 letters, numbers or underscores.",true);
    let avatarPath=null;
    let oldAvatar=currentProfile?.avatar_url||null;
    try {
      $("#profile-save").disabled=true;
      $("#profile-save").textContent="Saving…";
      if (file) {
        const extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
        if (!extensions[file.type]||file.size>2*1024*1024) throw new Error("Choose a JPG, PNG or WebP image no larger than 2 MB.");
        avatarPath=currentSession.user.id+"/"+crypto.randomUUID()+"."+extensions[file.type];
        const {error:uploadError}=await db.storage.from("profile-avatars").upload(avatarPath,file,{cacheControl:"3600",upsert:false,contentType:file.type});
        if (uploadError) throw uploadError;
      }
      const payload={fullName,username};
      if (avatarPath) payload.avatarPath=avatarPath;
      const result=await endpoint("update-profile",payload,currentSession.access_token);
      currentProfile={...currentProfile,...result.profile};
      updateHeader();
      if (oldAvatar&&avatarPath&&oldAvatar!==avatarPath) await db.storage.from("profile-avatars").remove([oldAvatar]).catch(()=>{});
      $("#profile-avatar-file").value="";
      const publicUrl=currentProfile.avatar_url?db.storage.from("profile-avatars").getPublicUrl(currentProfile.avatar_url).data.publicUrl:null;
      showProfileAvatar(publicUrl);
      profileMessage("#profile-message","Your profile has been updated successfully.");
    } catch(error) {
      if (avatarPath) await db.storage.from("profile-avatars").remove([avatarPath]).catch(()=>{});
      profileMessage("#profile-message",error.message||"Your profile could not be saved. Please try again.",true);
    } finally {
      $("#profile-save").disabled=false;
      $("#profile-save").textContent="Save profile changes ↗";
    }
  }
  async function saveEmail(event) {
    event.preventDefault();
    if (!currentSession) return;
    const email=$("#profile-email").value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return profileMessage("#profile-email-message","Enter a valid email address.",true);
    if (email===String(currentSession.user.email||"").toLowerCase()) return profileMessage("#profile-email-message","This is already your current email address.");
    const button=$("#profile-email-form button[type=submit]");
    button.disabled=true;
    try {
      const {data,error}=await db.auth.updateUser({email});
      if (error) throw error;
      if (data?.user?.email) currentSession.user.email=data.user.email;
      profileMessage("#profile-email-message","A confirmation link has been requested. Your sign-in email changes after confirmation.");
    } catch(error) {
      profileMessage("#profile-email-message",error.message||"Email could not be updated.",true);
    } finally { button.disabled=false; }
  }
  async function savePassword(event) {
    event.preventDefault();
    if (!currentSession) return;
    const currentPassword=$("#profile-current-password").value;
    const password=$("#profile-new-password").value;
    const confirm=$("#profile-confirm-password").value;
    if (!currentPassword) return profileMessage("#profile-password-message","Enter your current password.",true);
    if (password.length<8) return profileMessage("#profile-password-message","Password must contain at least 8 characters.",true);
    if (password!==confirm) return profileMessage("#profile-password-message","Your passwords do not match.",true);
    const button=$("#profile-password-form button[type=submit]");
    button.disabled=true;
    try {
      const {error}=await db.auth.updateUser({password,current_password:currentPassword});
      if (error) throw error;
      $("#profile-password-form").reset();
      profileMessage("#profile-password-message","Your password has been changed successfully.");
    } catch(error) {
      profileMessage("#profile-password-message",error.message||"Password could not be changed.",true);
    } finally { button.disabled=false; }
  }

  async function loadMyArticles() {
    const host = $("#my-articles-list");
    if (!host || !currentSession) return;
    host.innerHTML = '<p class="form-note">Loading your submissions…</p>';
    const {data,error} = await db.from("articles").select("id,title,slug,status,created_at,published_at").eq("author_id",currentSession.user.id).order("created_at",{ascending:false}).limit(50);
    if (error) { host.innerHTML = '<p class="form-note">Could not load your submissions. Please refresh.</p>'; console.error(error); return; }
    if (!data?.length) { host.innerHTML = '<p class="form-note">You have not submitted an article yet. Your first story can start above.</p>'; return; }
    host.innerHTML = '<div class="submission-list">' + data.map(a => '<div class="submission-row"><div><strong>'+esc(a.title)+'</strong><small>Submitted '+dateText(a.created_at)+'</small></div><div><span class="status-pill '+esc(a.status)+'">'+esc(a.status)+'</span> '+(a.status==="published" ? '<button class="btn-outline" type="button" data-open-member="'+esc(a.slug)+'">View article ↗</button>' : '')+'</div></div>').join("") + '</div>';
  }
  async function loadModerationQueue() {
    const host = $("#moderation-list");
    if (!host || !currentSession) return;
    host.innerHTML = '<p class="form-note">Loading pending submissions…</p>';
    try {
      const data = await endpoint("moderate-article",{action:"list"},currentSession.access_token);
      if (!data.articles?.length) { host.innerHTML = '<p class="form-note">No articles are waiting for review.</p>'; return; }
      host.innerHTML = '<div class="submission-list">' + data.articles.map(a => '<div class="submission-row"><div><strong>'+esc(a.title)+'</strong><small>By '+esc(a.author_name||"GPhere member")+' · @'+esc(a.author_username||"member")+'</small><small>'+esc(a.description)+'</small></div><div><button class="btn-outline" type="button" data-moderate="'+esc(a.id)+'" data-status="published">Approve</button> <button class="btn-outline" type="button" data-moderate="'+esc(a.id)+'" data-status="rejected">Reject</button></div></div>').join("") + '</div>';
    } catch(error) { host.innerHTML = '<p class="form-note">Could not load the review queue: '+esc(error.message)+'</p>'; }
  }
  async function submitArticle(event) {
    event.preventDefault();
    if (publishBusy) return;
    if (!currentSession) { window.openAuth?.(); return; }
    if (currentProfile?.is_banned) { statusText("This account is restricted from publishing.",true); return; }
    const title = $("#publish-title").value.trim();
    const description = $("#publish-description").value.trim();
    const body = $("#publish-body").value.trim();
    const file = $("#publish-cover").files?.[0];
    const tags = $("#publish-tags").value.split(",").map(s=>s.trim()).filter(Boolean).slice(0,5);
    if (title.length < 5 || title.length > 120) return statusText("Title must be 5–120 characters.",true);
    if (description.length < 20 || description.length > 240) return statusText("Description must be 20–240 characters.",true);
    if (body.length < 100 || body.length > 60000) return statusText("Article body must be 100–60,000 characters.",true);
    if (!file) return statusText("Choose a cover image before submitting.",true);
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5*1024*1024) return statusText("Cover image must be JPG, PNG or WebP and no larger than 5 MB.",true);
    if (!publishCaptchaToken) return statusText("Complete the publishing security check first.",true);
    const externalLinks = (body.match(/https?:\/\/[^\s"'<>)}\]]+/gi)||[]).filter(url => { try { return !["gphere.netlify.app","gphere.com","www.gphere.com"].includes(new URL(url).hostname.toLowerCase()); } catch { return true; } });
    if (externalLinks.length > 2) return statusText("Your article contains more than two external links.",true);
    publishBusy = true;
    const button = $("#publish-submit");
    button.disabled = true;
    button.textContent = "Submitting…";
    let uploadedPath = null;
    try {
      const extension = ({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp" })[file.type];
      uploadedPath = currentSession.user.id + "/" + crypto.randomUUID() + "." + extension;
      const {error:uploadError} = await db.storage.from("article-covers").upload(uploadedPath,file,{cacheControl:"3600",upsert:false,contentType:file.type});
      if (uploadError) throw uploadError;
      const result = await endpoint("publish-article",{
        title,description,body,tags,coverImagePath:uploadedPath,captchaToken:publishCaptchaToken
      },currentSession.access_token);
      statusText("Your article has been submitted for review. It will appear publicly after approval.");
      $("#publish-form").reset();
      resetPublishCaptcha();
      await loadMyArticles();
    } catch(error) {
      if (uploadedPath) await db.storage.from("article-covers").remove([uploadedPath]).catch(()=>{});
      statusText(error.message || "Your article could not be submitted. Please try again.",true);
      resetPublishCaptcha();
    } finally {
      publishBusy = false;
      button.disabled = !!currentProfile?.is_banned;
      button.textContent = "Submit for review ↗";
    }
  }
  let cachedCommunityArticles = null;
  let activeMemberFilter = "All";
  function memberCard(a) {
    const category = (a.tags || [])[0] || "Community";
    return '<button class="member-article-card" type="button" data-community-slug="'+esc(a.slug)+'"><img loading="lazy" src="'+esc(a.cover_url||"")+'" alt="'+esc(a.title)+' cover"><span class="member-article-card-copy"><span class="member-category">'+esc(category)+'</span><h3>'+esc(a.title)+'</h3><p>'+esc(a.description)+'</p><small>By '+esc(a.author?.full_name||a.author?.username||"GPhere member")+' · '+dateText(a.published_at)+'</small></span></button>';
  }
  function renderMemberGrids(articles) {
    const home = $("#article-grid");
    const blogs = $("#blog-grid");
    const matches = articles.filter(a => activeMemberFilter === "All" || (a.tags||[]).some(t => String(t).toLowerCase() === activeMemberFilter.toLowerCase()));
    if (home) {
      home.innerHTML = articles.length ? articles.slice(0,12).map(memberCard).join("") :
        '<div class="community-empty"><h2>New stories are coming.</h2><p>Member articles will appear here after they are approved.</p><button class="btn" type="button" data-auth-open>Be the first to publish ↗</button></div>';
      const count = document.querySelector("#page-home .section-head .form-note");
      if (count) count.textContent = articles.length + " published member articles";
    }
    if (blogs) {
      blogs.innerHTML = matches.length ? matches.map(memberCard).join("") :
        '<div class="community-empty"><h2>No articles in this topic yet.</h2><p>Try another topic or explore all community stories.</p></div>';
    }
  }
  async function loadCommunityArticles() {
    const host = $("#community-articles-list");
    if (!host) return;
    host.innerHTML = '<div class="community-empty"><div class="community-empty-mark">G</div><h2>Loading community stories…</h2><p>Fetching approved articles.</p></div>';
    try {
      const result = await endpoint("public-articles",{});
      const articles = result.articles || [];
      cachedCommunityArticles = articles;
      renderMemberGrids(articles);
      if (!articles.length) {
        host.innerHTML = '<div class="community-empty"><div class="community-empty-mark">G</div><h2>Be among the first to publish.</h2><p>No member articles have been approved yet. Share an original idea and it can appear here after review.</p><button class="btn" type="button" data-auth-open>Join the community ↗</button></div>';
        return;
      }
      host.innerHTML = articles.map(memberCard).join("");
    } catch(error) {
      cachedCommunityArticles = [];
      renderMemberGrids([]);
      host.innerHTML = '<div class="community-empty"><h2>We could not load articles.</h2><p>'+esc(error.message)+' Please refresh the page in a moment.</p><button class="btn" type="button" id="retry-community">Try again</button></div>';
      $("#retry-community")?.addEventListener("click",loadCommunityArticles);
    }
  }
  async function renderCommunityArticle(slug, options = {}) {
    window.__gpCommunitySlug = slug;
    try {
      const result = await endpoint("public-articles",{slug});
      const a = result.article;
      const host = $("#article-detail-content");
      const paragraphs = String(a.body||"").split(/\n{2,}/).map(p=>p.trim()).filter(Boolean);
      host.innerHTML = '<img class="article-detail-cover" src="'+esc(a.cover_url||"")+'" alt="'+esc(a.title)+' cover"><div class="article-detail-category">'+esc((a.tags||[])[0]||"Community")+'</div><h1 class="article-detail-title">'+esc(a.title)+'</h1><div class="article-detail-meta">By '+esc(a.author?.full_name||a.author?.username||"GPhere member")+' · '+dateText(a.published_at)+'</div><div class="article-share-row"><button type="button" id="copy-article-link">Copy article link ↗</button><button type="button" id="native-share-article">Share article ↗</button></div><div class="member-article-tags">'+(a.tags||[]).map(t=>'<span>'+esc(t)+'</span>').join("")+'</div><div class="article-detail-body">'+paragraphs.map(p=>'<p>'+esc(p).replace(/\n/g,"<br>")+'</p>').join("")+'</div>';
      $("#copy-article-link").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.origin+"/article/"+encodeURIComponent(a.slug));$("#copy-article-link").textContent="Link copied ✓";}catch{$("#copy-article-link").textContent=location.origin+"/article/"+a.slug;}});
      $("#native-share-article").addEventListener("click",async()=>{const share={title:a.title,text:a.description,url:location.origin+"/article/"+encodeURIComponent(a.slug)};if(navigator.share){try{await navigator.share(share)}catch{}}else{try{await navigator.clipboard.writeText(share.url);$("#native-share-article").textContent="Link copied ✓"}catch{}}});
      $("#related-article-grid").innerHTML = "";
      const back = $("#page-article .article-back");
      if (back) { back.dataset.page = "community"; back.textContent = "← Back to community articles"; }
      setPage("article",{noHistory:!!options.noHistory,url:"/article/"+encodeURIComponent(slug)});
    } catch(error) {
      $("#article-detail-content").innerHTML = '<div class="community-empty"><h2>Article not found</h2><p>This article may have been removed or is not publicly available.</p><button class="btn" type="button" data-page="community">Back to community articles</button></div>';
      setPage("article",{noHistory:!!options.noHistory,url:"/article/"+encodeURIComponent(slug)});
    }
  }
  document.addEventListener("click",event=>{
    const filterButton = event.target.closest("#blog-filters .filter");
    if (filterButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      document.querySelectorAll("#blog-filters .filter").forEach(b=>b.classList.toggle("active",b===filterButton));
      activeMemberFilter = filterButton.dataset.filter || "All";
      if (cachedCommunityArticles) renderMemberGrids(cachedCommunityArticles);
      else loadCommunityArticles();
      return;
    }
    const member = event.target.closest("[data-community-slug]");
    if (member) { event.preventDefault(); renderCommunityArticle(member.dataset.communitySlug); return; }
    const open = event.target.closest("[data-open-member]");
    if (open) { renderCommunityArticle(open.dataset.openMember); return; }
    const mod = event.target.closest("[data-moderate]");
    if (mod) {
      const articleId=mod.dataset.moderate,status=mod.dataset.status;
      mod.disabled=true;
      endpoint("moderate-article",{action:"update",articleId,status},currentSession?.access_token)
        .then(()=>loadModerationQueue()).catch(error=>{alert(error.message);mod.disabled=false;});
    }
  });
  $("#publish-form")?.addEventListener("submit",submitArticle);
  $("#profile-form")?.addEventListener("submit",saveProfile);
  $("#profile-email-form")?.addEventListener("submit",saveEmail);
  $("#profile-password-form")?.addEventListener("submit",savePassword);
  $("#profile-sign-out")?.addEventListener("click",signOut);
  $("#refresh-workspace")?.addEventListener("click",loadWorkspaceArticles);
  $("#profile-avatar-file")?.addEventListener("change",event=>{
    const file=event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>2*1024*1024) {
      profileMessage("#profile-message","Choose a JPG, PNG or WebP image no larger than 2 MB.",true);
      event.target.value="";
      return;
    }
    showProfileAvatar(URL.createObjectURL(file));
  });
  $("#sign-out-button")?.addEventListener("click",signOut);
  $("#refresh-submissions")?.addEventListener("click",loadMyArticles);
  renderMemberGrids([]);
  window.addEventListener("load",()=>{ routeFromLocation(); loadCommunityArticles(); });
  if (document.readyState === "complete") { routeFromLocation(); loadCommunityArticles(); }
})();