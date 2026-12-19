(() => {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const formatDate = value => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const formatRelative = value => {
    const ms = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(ms) || ms < 60000) return 'agora mesmo';
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `há ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `há ${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `há ${days}d`;
    return new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const CATEGORIES = [
    { name: 'Campeonatos', color: '#f59e0b', desc: 'Finais, brackets e resultados' },
    { name: 'CS2', color: '#10b981', desc: 'Mapas, táticas, configs e demos' },
    { name: 'Geral', color: '#38bdf8', desc: 'Assuntos gerais da comunidade' },
    { name: 'Resenha', color: '#a855f7', desc: 'Zoeira saudável pós-jogo' },
    { name: 'Highlights', color: '#f43f5e', desc: 'Clutches, aces e jogadas' },
    { name: 'Sugestões', color: '#2dd4bf', desc: 'Ideias para melhorar o HLTPC' }
  ];
  const CATEGORY_COLORS = Object.fromEntries(CATEGORIES.map(c => [c.name, c.color]));
  const ACCENT_PALETTE = [
    { value: '', label: 'Padrão', swatch: '#38bdf8' },
    { value: '#38bdf8', label: 'Ciano', swatch: '#38bdf8' },
    { value: '#818cf8', label: 'Índigo', swatch: '#818cf8' },
    { value: '#f59e0b', label: 'Ouro', swatch: '#f59e0b' },
    { value: '#10b981', label: 'Esmeralda', swatch: '#10b981' },
    { value: '#f43f5e', label: 'Carmim', swatch: '#f43f5e' },
    { value: '#a855f7', label: 'Roxo', swatch: '#a855f7' },
    { value: '#fb923c', label: 'Laranja', swatch: '#fb923c' },
    { value: '#2dd4bf', label: 'Turquesa', swatch: '#2dd4bf' }
  ];

  let user = null;
  let returnTo = sessionStorage.getItem('hltpc-login-return') || '#conta';
  let generation = 0;
  let cachedTeams = null;
  const forumState = {
    topics: [],
    category: 'all',
    sort: 'active',
    query: '',
    composerOpen: false
  };

  async function api(action, values, query = {}) {
    const response = await fetch(
      `/api/community?${new URLSearchParams({ action, ...query })}`,
      values
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...values }), credentials: 'same-origin' }
        : { credentials: 'same-origin' }
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Não foi possível concluir. Tente novamente.');
    return result;
  }

  async function loadTeams() {
    if (cachedTeams) return cachedTeams;
    try {
      const response = await fetch('/api/content');
      if (!response.ok) return [];
      const data = await response.json();
      const raw = data.teams || data.content?.teams || [];
      cachedTeams = raw.filter(t => t.status !== 'draft');
      return cachedTeams;
    } catch {
      return [];
    }
  }

  function findTeam(teams, name) {
    if (!name || !Array.isArray(teams)) return null;
    return teams.find(t => t.name === name) || null;
  }

  function avatarColor(username, accent) {
    if (accent) return accent;
    const colors = ['#38bdf8', '#818cf8', '#f59e0b', '#10b981', '#f43f5e', '#a855f7', '#fb923c', '#2dd4bf'];
    let hash = 0;
    const str = String(username || 'HL');
    for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    return colors[Math.abs(hash) % colors.length];
  }

  function renderAvatar(username, avatarUrl, accent, sizeClass = 'md') {
    const initials = escape(String(username || 'HL').slice(0, 2).toUpperCase());
    const bg = avatarColor(username, accent);
    if (avatarUrl) {
      return `<span class="cm-avatar cm-avatar-${sizeClass}" style="--cm-av-accent:${bg}"><img src="${escape(avatarUrl)}" alt="${escape(username)}" loading="lazy" /></span>`;
    }
    return `<span class="cm-avatar cm-avatar-${sizeClass} is-initials" style="--cm-av-accent:${bg}" aria-hidden="true">${initials}</span>`;
  }

  function categoryColor(name) {
    return CATEGORY_COLORS[name] || '#38bdf8';
  }

  function platformLabel(url) {
    if (!url) return '';
    if (url.includes('steamcommunity.com')) return 'Steam';
    if (url.includes('faceit.com')) return 'FACEIT';
    if (url.includes('gamersclub.com.br')) return 'Gamers Club';
    if (url.includes('leetify.com')) return 'Leetify';
    return 'Perfil CS2';
  }

  const accountIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1.5a7 7 0 0 1 14 0V20"/></svg>';
  const commentIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  const lockIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  const replyArrowIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/></svg>';
  const plusIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
  const cameraIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
  const externalIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';

  function header() {
    const link = document.querySelector('#communityAccount');
    if (!link) return;
    if (user) {
      link.innerHTML = `${renderAvatar(user.username, user.avatarUrl, user.accentColor, 'xs')}<span class="cm-header-nick">${escape(user.username)}</span>`;
      link.href = '#conta';
      link.setAttribute('aria-label', `Meu perfil HLTPC (${user.username})`);
      link.title = `Meu perfil HLTPC (${user.username})`;
    } else {
      link.innerHTML = accountIcon;
      link.href = '#entrar';
      link.setAttribute('aria-label', 'Entrar na sua conta HLTPC');
      link.title = 'Entrar na sua conta HLTPC';
    }
    link.classList.toggle('is-signed-in', Boolean(user));
  }

  const setMessage = (root, value, isError = false) => {
    const target = root?.querySelector('[data-message]');
    if (!target) return;
    target.textContent = value;
    target.classList.toggle('is-error', isError);
  };

  const loginPrompt = (verb = 'participar') =>
    `<div class="community-signin-card"><div><strong>Quer participar da conversa?</strong><p>Entre na sua conta HLTPC para ${verb}.</p></div><a class="community-primary" href="#entrar" data-community-return="${escape(location.hash)}">Entrar ou criar conta</a></div>`;

  const postForm = (kind, id) =>
    user
      ? `<form class="community-form forum-reply-form" data-community-form="post">
          <div class="forum-reply-head">${renderAvatar(user.username, user.avatarUrl, user.accentColor, 'sm')}<div><strong>Responder como ${escape(user.username)}</strong><span>Converse com respeito. Até 2.000 caracteres.</span></div></div>
          <input type="hidden" name="kind" value="${kind}"/>
          <input type="hidden" name="discussionId" value="${escape(id)}"/>
          <textarea name="body" maxlength="2000" rows="4" required placeholder="Escreva sua resposta..."></textarea>
          <div class="forum-form-actions"><button class="community-primary" type="submit">Publicar resposta</button><p data-message role="status" aria-live="polite"></p></div>
        </form>`
      : loginPrompt(kind === 'news' ? 'comentar nesta notícia' : 'responder neste tópico');

  async function compressAvatarFile(file) {
    if (!file || !file.type.startsWith('image/')) throw Error('Selecione um arquivo de imagem (PNG, JPG ou WebP).');
    if (file.size > 10 * 1024 * 1024) throw Error('Escolha uma imagem de até 10 MB.');
    const bitmap = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(Error('Imagem inválida ou corrompida.'));
        img.onload = () => resolve(img);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const minSide = Math.min(bitmap.width, bitmap.height);
    const sx = Math.floor((bitmap.width - minSide) / 2);
    const sy = Math.floor((bitmap.height - minSide) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
    let dataUrl = canvas.toDataURL('image/webp', 0.86);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    }
    if (dataUrl.length > 250000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }
    return dataUrl;
  }

  function auth(route) {
    const root = document.querySelector('#' + ({ entrar: 'loginPage', cadastro: 'signupPage', recuperar: 'recoveryPage' }[route]));
    if (!root) return;
    if (user) { location.hash = returnTo; return; }
    const signup = route === 'cadastro', recovery = route === 'recuperar';
    root.innerHTML = `<div class="hltpc-auth-shell"><section class="hltpc-auth-card"><a class="hltpc-auth-brand" href="#inicio">HLTPC<span>Sua conta. Sua comunidade.</span></a><h1>${signup ? 'Crie sua conta' : recovery ? 'Recupere sua conta' : 'Faça seu login'}</h1><form class="community-form" data-community-form="${signup ? 'signup' : recovery ? 'recover' : 'login'}"><label>Nickname<input name="username" autocomplete="username" minlength="3" maxlength="24" required/></label>${recovery ? '<label>Chave de recuperação<input name="recoveryCode" autocomplete="off" required/></label>' : ''}<label>${recovery ? 'Nova senha' : 'Senha'}<input name="password" type="password" autocomplete="${signup || recovery ? 'new-password' : 'current-password'}" ${signup || recovery ? 'minlength="12"' : ''} maxlength="128" required/></label>${signup || recovery ? '<label>Repita a senha<input name="confirmation" type="password" autocomplete="new-password" minlength="12" required/></label><p class="hltpc-auth-hint">Use uma senha de pelo menos 12 caracteres. Guarde a chave de recuperação que aparecerá ao concluir.</p>' : ''}<button class="community-primary" type="submit">${signup ? 'Criar conta' : recovery ? 'Recuperar conta' : 'Entrar'}</button><p data-message role="status" aria-live="polite"></p></form><nav class="hltpc-auth-links">${route === 'entrar' ? '<a href="#recuperar">Esqueci minha senha</a><span>Ainda não tem conta? <a href="#cadastro">Cadastre-se</a></span>' : '<a href="#entrar">Voltar ao login</a>'}</nav></section></div>`;
  }

  function renderProfilePreviewCard(member, teams, stats = null, isOwn = false) {
    const accent = member.accentColor || '#38bdf8';
    const teamObj = findTeam(teams, member.favoriteTeam);
    return `
      <div class="cm-profile-card" style="--cm-profile-accent:${escape(accent)}">
        <div class="cm-profile-banner"></div>
        <div class="cm-profile-body">
          <div class="cm-profile-avatar-row">
            ${renderAvatar(member.username, member.avatarUrl, member.accentColor, 'xl')}
            ${isOwn ? `<a class="cm-profile-ghost-link" href="#usuario/${encodeURIComponent(member.username)}">Ver público ↗</a>` : ''}
          </div>
          <div class="cm-profile-identity">
            <span class="cm-profile-kicker">MEMBRO HLTPC</span>
            <h2>${escape(member.username)}</h2>
            ${member.title ? `<p class="cm-profile-subtitle">${escape(member.title)}</p>` : ''}
          </div>
          ${member.favoriteTeam ? `
            <a class="cm-team-pill" href="#time/${encodeURIComponent(teamObj?.id || '')}">
              ${teamObj?.logo ? `<img src="${escape(teamObj.logo)}" alt="${escape(member.favoriteTeam)}" />` : ''}
              <span>Torce para <strong>${escape(member.favoriteTeam)}</strong></span>
            </a>` : ''}
          <p class="cm-profile-bio">${escape(member.bio || 'Sem apresentação ainda.')}</p>
          ${member.steamUrl ? `<a class="cm-ext-pill" href="${escape(member.steamUrl)}" target="_blank" rel="noopener noreferrer">${escape(platformLabel(member.steamUrl))} ${externalIcon}</a>` : ''}
          ${stats ? `
            <div class="cm-profile-stats">
              <div><strong>${stats.topicsCount || 0}</strong><span>Tópicos</span></div>
              <div><strong>${stats.repliesCount || 0}</strong><span>Respostas</span></div>
              <div><strong>${new Date(member.createdAt).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}</strong><span>Membro desde</span></div>
            </div>` : `<small class="cm-member-since">Membro desde ${new Date(member.createdAt).toLocaleDateString('pt-BR')}</small>`}
        </div>
      </div>`;
  }

  async function account(token) {
    if (!user) { location.hash = '#entrar'; return; }
    const root = document.querySelector('#accountPage');
    if (!root) return;
    const teams = await loadTeams();
    if (token !== generation) return;

    const currentAccent = user.accentColor || '';
    root.innerHTML = `
      <header class="page-heading">
        <span>MINHA CONTA HLTPC</span>
        <h1>Personalizar perfil</h1>
        <p>Sua foto, cor de destaque e apresentação aparecem no fórum, nos comentários e no seu perfil público.</p>
      </header>
      <div class="cm-account-layout">
        <div class="cm-account-main">
          <section class="cm-card cm-avatar-editor">
            <div class="cm-avatar-editor-left">
              <div id="accountAvatarPreview">${renderAvatar(user.username, user.avatarUrl, user.accentColor, 'lg')}</div>
              <div>
                <h2>Foto de perfil</h2>
                <p>JPG, PNG ou WebP. Recortada automaticamente em quadrado.</p>
              </div>
            </div>
            <div class="cm-avatar-editor-actions">
              <label class="community-primary cm-upload-btn">
                ${cameraIcon}<span>${user.avatarUrl ? 'Trocar foto' : 'Escolher foto'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" data-avatar-input hidden />
              </label>
              ${user.avatarUrl ? '<button type="button" class="cm-btn-ghost" data-avatar-remove>Remover</button>' : ''}
            </div>
            <p class="cm-avatar-status" data-avatar-message role="status" aria-live="polite"></p>
          </section>

          <form class="community-form cm-card" data-community-form="profile">
            <h2>Detalhes do perfil</h2>
            <div class="cm-form-row">
              <label>Nickname<input readonly value="${escape(user.username)}"/></label>
              <label>Subtítulo / Função<input name="title" maxlength="60" value="${escape(user.title || '')}" placeholder="Ex.: AWPer · IGL · Torcedor raiz"/></label>
            </div>

            <div class="cm-accent-field">
              <span class="cm-field-label">Cor de destaque do perfil</span>
              <div class="cm-swatch-row" role="radiogroup" aria-label="Cor de destaque">
                ${ACCENT_PALETTE.map(c => `
                  <label class="cm-swatch ${currentAccent === c.value ? 'is-selected' : ''}" title="${escape(c.label)}">
                    <input type="radio" name="accentColor" value="${escape(c.value)}" ${currentAccent === c.value ? 'checked' : ''} />
                    <span style="background:${c.swatch}"></span>
                  </label>`).join('')}
              </div>
            </div>

            <label>
              <span class="cm-label-split"><span>Sobre você</span><small data-bio-count>${(user.bio || '').length}/500</small></span>
              <textarea name="bio" maxlength="500" rows="4" placeholder="Conte um pouco sobre você, mapas favoritos ou história no Tampicounters...">${escape(user.bio || '')}</textarea>
            </label>

            <div class="cm-form-row">
              <label>Time que você torce
                <select name="favoriteTeam">
                  <option value="">Sem time favorito</option>
                  ${teams.map(t => `<option value="${escape(t.name)}" ${t.name === user.favoriteTeam ? 'selected' : ''}>${escape(t.name)}</option>`).join('')}
                </select>
              </label>
              <label>Link Steam, FACEIT, GC ou Leetify
                <input name="steamUrl" type="url" maxlength="220" value="${escape(user.steamUrl || '')}" placeholder="https://steamcommunity.com/id/..."/>
              </label>
            </div>

            <div class="forum-form-actions">
              <button class="community-primary" type="submit">Salvar alterações</button>
              <p data-message role="status" aria-live="polite"></p>
            </div>
          </form>

          <details class="community-recovery cm-card">
            <summary>Segurança · Alterar senha</summary>
            <form class="community-form hltpc-password-form" data-community-form="password">
              <label>Senha atual<input name="currentPassword" type="password" autocomplete="current-password" required/></label>
              <label>Nova senha<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required/></label>
              <label>Repita a nova senha<input name="confirmation" type="password" autocomplete="new-password" minlength="12" required/></label>
              <button class="community-primary" type="submit">Atualizar senha</button>
              <p data-message role="status" aria-live="polite"></p>
            </form>
          </details>
        </div>

        <aside class="cm-account-side">
          <div id="accountLivePreview">${renderProfilePreviewCard(user, teams, null, true)}</div>
          <div class="cm-card cm-account-quick-actions">
            <a class="cm-btn-ghost" href="#forum">Ir para o Fórum →</a>
            <button type="button" class="cm-btn-danger" data-community-logout>Sair da conta</button>
            <p data-message role="status"></p>
          </div>
        </aside>
      </div>`;

    const form = root.querySelector('[data-community-form="profile"]');
    const previewBox = root.querySelector('#accountLivePreview');
    const syncPreview = () => {
      if (!form || !previewBox) return;
      const fd = new FormData(form);
      const draft = {
        ...user,
        title: String(fd.get('title') || ''),
        bio: String(fd.get('bio') || ''),
        favoriteTeam: String(fd.get('favoriteTeam') || ''),
        accentColor: String(fd.get('accentColor') || ''),
        steamUrl: String(fd.get('steamUrl') || '')
      };
      const bioCounter = form.querySelector('[data-bio-count]');
      if (bioCounter) bioCounter.textContent = `${draft.bio.length}/500`;
      form.querySelectorAll('.cm-swatch').forEach(label => {
        const input = label.querySelector('input');
        label.classList.toggle('is-selected', Boolean(input?.checked));
      });
      previewBox.innerHTML = renderProfilePreviewCard(draft, teams, null, true);
    };
    form?.addEventListener('input', syncPreview);
    form?.addEventListener('change', syncPreview);
  }

  async function profile(name, token) {
    const root = document.querySelector('#userPage');
    if (!root) return;
    root.innerHTML = '<div class="cm-loading">Carregando perfil…</div>';
    try {
      const [result, teams] = await Promise.all([api('profile', null, { username: decodeURIComponent(name) }), loadTeams()]);
      if (token !== generation) return;
      const member = result.user;
      const stats = result.stats || { topicsCount: 0, repliesCount: 0, recentTopics: [] };
      const isOwn = user?.username === member.username;
      root.innerHTML = `
        <div class="cm-public-shell">
          <div class="cm-public-top-nav">
            <a class="profile-back" href="#forum">← Voltar ao Fórum</a>
            ${isOwn ? '<a class="community-primary" href="#conta">Editar meu perfil</a>' : ''}
          </div>
          ${renderProfilePreviewCard(member, teams, stats, false)}
          ${stats.recentTopics?.length ? `
            <section class="cm-public-topics">
              <h3>Tópicos criados por ${escape(member.username)}</h3>
              <div class="cm-mini-topic-list">
                ${stats.recentTopics.map(t => `
                  <a class="cm-mini-topic" href="#topico/${escape(t.id)}">
                    <div>
                      <span class="forum-cat-badge"><i style="background:${categoryColor(t.category)}"></i>${escape(t.category)}</span>
                      <strong>${escape(t.title)}</strong>
                    </div>
                    <span>${t.replies} resposta${t.replies === 1 ? '' : 's'} · ${formatRelative(t.createdAt)}</span>
                  </a>`).join('')}
              </div>
            </section>` : ''}
        </div>`;
    } catch (error) {
      if (token === generation) root.innerHTML = `<p role="alert">${escape(error.message)}</p><a href="#forum">Voltar ao fórum</a>`;
    }
  }

  function filteredTopics() {
    const q = forumState.query.trim().toLowerCase();
    let list = forumState.topics.slice();
    if (forumState.category !== 'all') {
      list = list.filter(t => t.category === forumState.category);
    }
    if (q) {
      list = list.filter(t =>
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.excerpt || '').toLowerCase().includes(q) ||
        String(t.username || '').toLowerCase().includes(q)
      );
    }
    if (forumState.sort === 'newest') {
      list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    } else if (forumState.sort === 'discussed') {
      list.sort((a, b) => (b.replies - a.replies) || String(b.lastReplyAt || b.createdAt).localeCompare(String(a.lastReplyAt || a.createdAt)));
    } else {
      list.sort((a, b) => String(b.lastReplyAt || b.createdAt).localeCompare(String(a.lastReplyAt || a.createdAt)));
    }
    return list;
  }

  function renderTopicCards() {
    const container = document.querySelector('#forumTopics');
    if (!container) return;
    const topics = filteredTopics();
    const countEl = document.querySelector('#forumResultCount');
    if (countEl) {
      countEl.textContent = topics.length === 1 ? '1 discussão' : `${topics.length} discussões`;
    }
    if (!topics.length) {
      container.innerHTML = `<div class="cm-card forum-empty"><h3>Nenhuma discussão por aqui ainda</h3><p>${forumState.query || forumState.category !== 'all' ? 'Tente outro filtro ou crie o primeiro tópico nesta categoria.' : 'Puxe o primeiro assunto da comunidade HLTPC.'}</p>${user ? '<button type="button" class="community-primary" data-forum-open-composer>Criar primeiro tópico</button>' : `<a class="community-primary" href="#entrar" data-community-return="#forum">Entrar para criar tópico</a>`}</div>`;
      return;
    }

    container.innerHTML = topics.map(t => {
      const color = categoryColor(t.category);
      const participants = (t.participants || []).slice(0, 4);
      const activityLine = t.lastReplyBy
        ? `${replyArrowIcon} <span>Última resposta de <b>@${escape(t.lastReplyBy)}</b> · ${formatRelative(t.lastReplyAt || t.createdAt)}</span>`
        : `<span>Iniciado por <b>@${escape(t.username)}</b> · ${formatRelative(t.createdAt)}</span>`;
      return `
        <a class="forum-card" href="#topico/${escape(t.id)}">
          <div class="forum-card-avatar">
            ${renderAvatar(t.username, t.authorAvatar, t.authorAccent, 'md')}
            ${t.locked ? `<span class="forum-avatar-badge" title="Tópico fechado">${lockIcon}</span>` : ''}
          </div>
          <div class="forum-card-main">
            <h2 class="forum-card-title">${escape(t.title)}</h2>
            <div class="forum-card-meta">${activityLine}</div>
            ${t.excerpt ? `<p class="forum-card-excerpt">${escape(t.excerpt)}</p>` : ''}
          </div>
          <div class="forum-card-aside">
            <span class="forum-cat-badge"><i style="background:${color}"></i>${escape(t.category)}</span>
            <div class="forum-card-foot">
              ${participants.length ? `<div class="forum-avatar-stack" aria-hidden="true">${participants.map(p => renderAvatar(p.username, p.avatarUrl, p.accentColor, 'stack')).join('')}</div>` : ''}
              <span class="forum-reply-count">${commentIcon}<span>${t.replies} resposta${t.replies === 1 ? '' : 's'}</span></span>
            </div>
          </div>
        </a>`;
    }).join('');
  }

  function renderForumSidebarCounts() {
    const counts = { all: forumState.topics.length };
    for (const c of CATEGORIES) counts[c.name] = 0;
    for (const t of forumState.topics) {
      counts[t.category] = (counts[t.category] || 0) + 1;
    }
    document.querySelectorAll('[data-forum-category]').forEach(btn => {
      const cat = btn.dataset.forumCategory;
      btn.classList.toggle('is-active', forumState.category === cat);
      const badge = btn.querySelector('.forum-cat-count');
      if (badge) badge.textContent = String(counts[cat] || 0);
    });
  }

  async function forum(token) {
    const root = document.querySelector('#forumPage');
    if (!root) return;
    forumState.composerOpen = false;
    root.innerHTML = `
      <header class="page-heading forum-page-head">
        <span>COMUNIDADE</span>
        <h1>Fórum HLTPC</h1>
        <p>CS2, campeonatos, táticas e a resenha entre os jogos.</p>
      </header>
      <div class="forum-layout">
        <div class="forum-main">
          <div class="forum-toolbar">
            <div class="forum-toolbar-left">
              <label class="forum-sort-wrap">
                <span class="sr-only">Ordenar discussões</span>
                <select id="forumSort" aria-label="Ordenar discussões">
                  <option value="active" ${forumState.sort === 'active' ? 'selected' : ''}>Mais recentes</option>
                  <option value="newest" ${forumState.sort === 'newest' ? 'selected' : ''}>Recém-criados</option>
                  <option value="discussed" ${forumState.sort === 'discussed' ? 'selected' : ''}>Mais comentados</option>
                </select>
              </label>
              <label class="forum-search-wrap">
                <span class="sr-only">Buscar tópicos</span>
                <input id="forumSearch" type="search" value="${escape(forumState.query)}" placeholder="Filtrar discussões..." />
              </label>
            </div>
            <span id="forumResultCount" class="forum-result-count">Carregando…</span>
          </div>

          <section id="forumComposer" class="cm-card forum-composer" hidden>
            <div class="forum-composer-head">
              <h2>Iniciar nova discussão</h2>
              <button type="button" class="cm-btn-ghost" data-forum-close-composer>Fechar</button>
            </div>
            <form class="community-form" data-community-form="topic">
              <div class="cm-form-row">
                <label>Título do tópico<input name="title" maxlength="120" required placeholder="Sobre o que você quer conversar?"/></label>
                <label>Categoria
                  <select name="category">
                    ${CATEGORIES.map(c => `<option value="${escape(c.name)}">${escape(c.name)}</option>`).join('')}
                  </select>
                </label>
              </div>
              <label>Mensagem<textarea name="body" rows="5" maxlength="2000" required placeholder="Escreva os detalhes, opinião ou link da jogada..."></textarea></label>
              <div class="forum-form-actions">
                <button class="community-primary" type="submit">Publicar tópico</button>
                <p data-message role="status" aria-live="polite"></p>
              </div>
            </form>
          </section>

          <div id="forumTopics" class="forum-card-list">
            <div class="cm-loading">Carregando discussões…</div>
          </div>
        </div>

        <aside class="forum-sidebar">
          ${user
            ? `<button type="button" class="forum-cta-btn" data-forum-open-composer>${plusIcon}<span>Novo tópico</span></button>`
            : `<a class="forum-cta-btn" href="#entrar" data-community-return="#forum">${plusIcon}<span>Entrar para postar</span></a>`}
          <nav class="forum-sidebar-nav" aria-label="Categorias do fórum">
            <button type="button" class="forum-cat-item is-all ${forumState.category === 'all' ? 'is-active' : ''}" data-forum-category="all">
              <span class="forum-cat-left">${commentIcon}<span>Todas as discussões</span></span>
              <span class="forum-cat-count">0</span>
            </button>
            <div class="forum-sidebar-divider"></div>
            <span class="forum-sidebar-label">Categorias</span>
            ${CATEGORIES.map(c => `
              <button type="button" class="forum-cat-item ${forumState.category === c.name ? 'is-active' : ''}" data-forum-category="${escape(c.name)}">
                <span class="forum-cat-left"><i class="forum-cat-dot" style="background:${c.color}"></i><span>${escape(c.name)}</span></span>
                <span class="forum-cat-count">0</span>
              </button>`).join('')}
          </nav>
          <div class="forum-rules-box">
            <strong>Diretrizes</strong>
            <p>Converse com respeito. Mensagens podem ser denunciadas e moderadas pela equipe HLTPC.</p>
          </div>
        </aside>
      </div>`;

    root.querySelector('#forumSort')?.addEventListener('change', e => {
      forumState.sort = e.target.value;
      renderTopicCards();
    });
    root.querySelector('#forumSearch')?.addEventListener('input', e => {
      forumState.query = e.target.value;
      renderTopicCards();
    });

    try {
      const { topics } = await api('topics');
      if (token !== generation) return;
      forumState.topics = topics || [];
      renderForumSidebarCounts();
      renderTopicCards();
    } catch (error) {
      if (token === generation) {
        const box = root.querySelector('#forumTopics');
        if (box) box.innerHTML = `<div class="cm-card"><p role="alert">${escape(error.message)}</p></div>`;
      }
    }
  }

  async function discussion(root, kind, id, page = 1) {
    const token = generation;
    if (!root) return;
    root.innerHTML = '<div class="cm-loading">Carregando conversa…</div>';
    try {
      const result = await api('discussion', null, { kind, id, page: String(page) });
      if (token !== generation || !root.isConnected) return;
      const color = categoryColor(result.category);
      const participants = (result.participants || []).slice(0, 6);
      root.innerHTML = `
        ${kind === 'forum'
          ? `<a class="profile-back" href="#forum">← Voltar ao Fórum</a>
             <header class="forum-thread-header cm-card">
               <div class="forum-thread-top">
                 <span class="forum-cat-badge"><i style="background:${color}"></i>${escape(result.category || 'Geral')}</span>
                 ${result.locked ? `<span class="forum-locked-pill">${lockIcon} Fechado</span>` : ''}
               </div>
               <h1>${escape(result.title)}</h1>
               <div class="forum-thread-meta">
                 <span>${result.total} mensage${result.total === 1 ? 'm' : 'ns'}</span>
                 ${result.createdAt ? `<span>· Criado ${formatRelative(result.createdAt)}</span>` : ''}
                 ${participants.length ? `<div class="forum-avatar-stack">${participants.map(p => renderAvatar(p.username, p.avatarUrl, p.accentColor, 'stack')).join('')}</div>` : ''}
               </div>
             </header>`
          : '<div class="forum-news-comments-head"><h2>Comentários</h2><span>' + result.total + '</span></div>'}
        <div class="forum-posts-list">
          ${result.posts.length
            ? result.posts.map((p, idx) => `
              <article class="forum-post-card ${idx === 0 && page === 1 && kind === 'forum' ? 'is-op' : ''}">
                <div class="forum-post-side">
                  <a href="#usuario/${encodeURIComponent(p.username)}" aria-label="Perfil de ${escape(p.username)}">
                    ${renderAvatar(p.username, p.avatarUrl, p.accentColor, 'md')}
                  </a>
                </div>
                <div class="forum-post-content">
                  <header class="forum-post-head">
                    <div class="forum-post-author">
                      <a href="#usuario/${encodeURIComponent(p.username)}"><strong>${escape(p.username)}</strong></a>
                      ${p.title ? `<span class="forum-author-title">${escape(p.title)}</span>` : ''}
                      ${p.favoriteTeam ? `<span class="forum-author-team">${escape(p.favoriteTeam)}</span>` : ''}
                    </div>
                    <time datetime="${escape(p.createdAt)}" title="${escape(formatDate(p.createdAt))}">${formatRelative(p.createdAt)}</time>
                  </header>
                  <p class="forum-post-body">${escape(p.body)}</p>
                  ${user ? `
                    <details class="community-report">
                      <summary>Denunciar</summary>
                      <form data-community-form="report" class="community-form">
                        <input type="hidden" name="kind" value="${kind}"/>
                        <input type="hidden" name="discussionId" value="${escape(id)}"/>
                        <input type="hidden" name="postId" value="${escape(p.id)}"/>
                        <label>Motivo<textarea name="reason" maxlength="300" rows="2" required></textarea></label>
                        <button type="submit">Enviar denúncia</button>
                        <p data-message role="status" aria-live="polite"></p>
                      </form>
                    </details>` : ''}
                </div>
              </article>`).join('')
            : '<div class="cm-card forum-empty"><p>Ainda não há comentários. Seja o primeiro a participar.</p></div>'}
        </div>
        ${result.total > 20 ? `<nav class="community-pagination" aria-label="Páginas da conversa">${page > 1 ? `<button data-discussion-page="${page - 1}">← Anterior</button>` : ''}<span>Página ${page} de ${Math.ceil(result.total / 20)}</span>${page * 20 < result.total ? `<button data-discussion-page="${page + 1}">Próxima →</button>` : ''}</nav>` : ''}
        ${result.locked ? '<p class="community-login-note">Este tópico está fechado para novas respostas.</p>' : postForm(kind, id)}`;
      root.dataset.kind = kind;
      root.dataset.discussion = id;
    } catch (error) {
      if (token === generation) root.innerHTML = `<p role="alert">${escape(error.message)}</p><a href="#forum">Voltar ao fórum</a>`;
    }
  }

  function render() {
    generation++;
    const [route, id] = location.hash.slice(1).split('/');
    if (route === 'conta') account(generation);
    if (['entrar', 'cadastro', 'recuperar'].includes(route)) auth(route);
    if (route === 'usuario' && id) profile(id, generation);
    if (route === 'forum') forum(generation);
    if (route === 'topico' && id) discussion(document.querySelector('#topicPage'), 'forum', decodeURIComponent(id));
    if (route === 'noticia' && id) {
      const article = document.querySelector('#newsPage .news-detail-page');
      if (!article) return;
      document.querySelector('#newsComments')?.remove();
      const root = document.createElement('section');
      root.id = 'newsComments';
      root.className = 'community-discussion';
      article.after(root);
      discussion(root, 'news', decodeURIComponent(id));
    }
  }

  document.addEventListener('change', async event => {
    const fileInput = event.target.closest('[data-avatar-input]');
    if (!fileInput || !fileInput.files?.[0]) return;
    const status = document.querySelector('[data-avatar-message]');
    if (status) { status.textContent = 'Processando foto…'; status.classList.remove('is-error'); }
    try {
      const dataUrl = await compressAvatarFile(fileInput.files[0]);
      if (status) status.textContent = 'Enviando foto…';
      const result = await api('avatar', { dataUrl });
      user = result.user;
      header();
      account(generation);
    } catch (error) {
      if (status) { status.textContent = error.message; status.classList.add('is-error'); }
    } finally {
      fileInput.value = '';
    }
  });

  document.addEventListener('click', async event => {
    const returning = event.target.closest('[data-community-return]');
    if (returning) {
      returnTo = returning.dataset.communityReturn;
      sessionStorage.setItem('hltpc-login-return', returnTo);
    } else if (event.target.closest('#communityAccount')) {
      returnTo = '#conta';
      sessionStorage.removeItem('hltpc-login-return');
    }

    const catBtn = event.target.closest('[data-forum-category]');
    if (catBtn) {
      forumState.category = catBtn.dataset.forumCategory;
      renderForumSidebarCounts();
      renderTopicCards();
      return;
    }

    if (event.target.closest('[data-forum-open-composer]')) {
      const box = document.querySelector('#forumComposer');
      if (box) {
        box.hidden = false;
        if (forumState.category !== 'all') {
          const sel = box.querySelector('select[name="category"]');
          if (sel) sel.value = forumState.category;
        }
        box.querySelector('input[name="title"]')?.focus();
      }
      return;
    }

    if (event.target.closest('[data-forum-close-composer]')) {
      const box = document.querySelector('#forumComposer');
      if (box) box.hidden = true;
      return;
    }

    if (event.target.closest('[data-avatar-remove]')) {
      const status = document.querySelector('[data-avatar-message]');
      if (status) { status.textContent = 'Removendo foto…'; status.classList.remove('is-error'); }
      try {
        const result = await api('avatar', { remove: true });
        user = result.user;
        header();
        account(generation);
      } catch (error) {
        if (status) { status.textContent = error.message; status.classList.add('is-error'); }
      }
      return;
    }

    const page = event.target.closest('[data-discussion-page]');
    if (page) {
      const root = page.closest('.community-discussion');
      await discussion(root, root.dataset.kind, root.dataset.discussion, Number(page.dataset.discussionPage));
      return;
    }

    const logout = event.target.closest('[data-community-logout]');
    if (logout) {
      try {
        await api('logout', {});
        user = null;
        header();
        render();
      } catch (error) {
        setMessage(logout.parentElement, error.message, true);
      }
    }
  });

  document.addEventListener('submit', async event => {
    const form = event.target.closest('[data-community-form]');
    if (!form) return;
    event.preventDefault();
    const action = form.dataset.communityForm;
    const values = Object.fromEntries(new FormData(form));
    if (values.confirmation !== undefined && values.password !== values.confirmation) {
      setMessage(form, 'As senhas não coincidem.', true);
      return;
    }
    const button = form.querySelector('button[type="submit"],button:not([type])');
    if (button) button.disabled = true;
    setMessage(form, 'Enviando…');
    try {
      const result = await api(action, values);
      if (['login', 'signup', 'recover'].includes(action)) {
        user = result.user;
        header();
        if (result.recoveryCode) {
          form.closest('.hltpc-auth-shell').innerHTML = `<div class="community-panel community-recovery-key"><h1>Conta pronta, ${escape(user.username)}</h1><p>Guarde esta chave em um lugar seguro. Ela permite recuperar sua conta se esquecer a senha e só aparece agora.</p><label>Chave de recuperação<input readonly value="${escape(result.recoveryCode)}" aria-label="Chave de recuperação"/></label><a class="community-primary" href="${escape(returnTo)}">Continuar →</a></div>`;
        } else {
          location.hash = returnTo;
          render();
        }
      } else if (action === 'topic') {
        location.hash = `topico/${result.id}`;
      } else if (action === 'post') {
        await discussion(form.closest('.community-discussion'), values.kind, values.discussionId, result.page);
      } else if (action === 'profile') {
        user = result.user;
        header();
        setMessage(form, 'Perfil salvo com sucesso.');
      } else if (action === 'report') {
        form.reset();
        setMessage(form, 'Denúncia enviada para a moderação.');
      } else {
        form.reset();
        setMessage(form, 'Senha alterada com sucesso.');
      }
    } catch (error) {
      setMessage(form, error.message, true);
    } finally {
      if (button) button.disabled = false;
    }
  });

  window.addEventListener('hltpc:view', render);
  api('session').then(result => { user = result.user; header(); render(); }).catch(() => { header(); });
})();
