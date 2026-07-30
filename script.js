/* =========================================================================
   GIRLFRIEND'S DAY — EXPERIENCE CONTROLLER
   -------------------------------------------------------------------------
   Sections:
     1. Ambient ember/heart canvas field (persists across every scene)
     2. Scene transition engine (landing -> video -> message)
     3. Landing scene: floating hearts generator
     4. Video scene: autoplay handling + graceful fallback
     5. Message scene: petals + sparkles generator
   ========================================================================= */

(() => {
  'use strict';

  /* -----------------------------------------------------------------------
     1. AMBIENT EMBER FIELD
     A soft field of drifting glowing motes rendered on a full-screen canvas.
     Runs continuously behind every scene so the three acts feel like one
     unbroken piece of film rather than separate pages.
  ----------------------------------------------------------------------- */
  const canvas = document.getElementById('ember-field');
  const ctx = canvas.getContext('2d');
  let embers = [];
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createEmbers() {
    const count = window.innerWidth < 640 ? 24 : 46;
    embers = Array.from({ length: count }, () => spawnEmber());
  }

  function spawnEmber(randomY = true) {
    const palette = ['231,169,182', '201,160,108', '242,196,207'];
    return {
      x: Math.random() * window.innerWidth,
      y: randomY ? Math.random() * window.innerHeight : window.innerHeight + 20,
      r: Math.random() * 1.6 + 0.6,
      speed: Math.random() * 0.18 + 0.05,
      drift: Math.random() * 0.4 - 0.2,
      alpha: Math.random() * 0.5 + 0.15,
      color: palette[Math.floor(Math.random() * palette.length)],
      twinkle: Math.random() * Math.PI * 2,
    };
  }

  function tickEmbers() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    embers.forEach((e) => {
      e.y -= e.speed;
      e.x += e.drift;
      e.twinkle += 0.015;
      if (e.y < -10) Object.assign(e, spawnEmber(false));

      const flicker = (Math.sin(e.twinkle) + 1) / 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${e.color}, ${e.alpha * (0.5 + flicker * 0.5)})`;
      ctx.fill();
    });
    requestAnimationFrame(tickEmbers);
  }

  resizeCanvas();
  createEmbers();

  // Debounce resize/orientation events so mobile browsers toggling their
  // address bar (which fires many rapid 'resize' events) don't thrash canvas rebuilds.
  let resizeTimer;
  function handleViewportChange() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeCanvas();
      createEmbers();
    }, 150);
  }
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', handleViewportChange);

  if (!prefersReducedMotion) {
    requestAnimationFrame(tickEmbers);
  }

  // Extra safety net against rubber-band/bounce scrolling on iOS Safari,
  // beyond what CSS overscroll-behavior + the fixed body already provide.
  // The message card is allowed to scroll internally (for a long message);
  // everything else on the page stays locked.
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) return; // let pinch gestures pass through untouched
    if (e.target.closest('.message-card')) return;
    e.preventDefault();
  }, { passive: false });

  /* -----------------------------------------------------------------------
     2. SCENE TRANSITION ENGINE
  ----------------------------------------------------------------------- */
  const sceneLanding = document.getElementById('scene-landing');
  const sceneVideo = document.getElementById('scene-video');
  const sceneMessage = document.getElementById('scene-message');

  function goToScene(fromEl, toEl, { onEnter } = {}) {
    if (fromEl) {
      fromEl.classList.add('is-leaving');
      setTimeout(() => {
        fromEl.classList.remove('scene--active', 'is-leaving');
      }, 900);
    }
    // Slight delay so the outgoing fade has begun before the new scene appears
    setTimeout(() => {
      toEl.classList.add('scene--active');
      // Manage focus for accessibility: focus the video or message card when they appear
      try {
        if (toEl === sceneVideo) {
          // ensure video can receive focus and focus it for keyboard users
          if (video) {
            video.tabIndex = -1;
            setTimeout(() => video.focus(), 300);
          }
        }
        if (toEl === sceneMessage) {
          const msg = document.querySelector('.message-card');
          if (msg) setTimeout(() => msg.focus(), 500);
        }
      } catch (e) {
        // defensive: if elements aren't ready yet, ignore
      }

      if (typeof onEnter === 'function') onEnter();
    }, fromEl ? 250 : 0);
  }

  /* -----------------------------------------------------------------------
     3. LANDING SCENE — floating hearts
  ----------------------------------------------------------------------- */
  const landingHeartsLayer = document.querySelector('.landing-hearts');

  function spawnLandingHeart() {
    const heart = document.createElement('div');
    heart.className = 'floating-heart';
    heart.innerHTML = '&#10084;';
    const size = Math.random() * 14 + 10;
    heart.style.left = Math.random() * 100 + '%';
    heart.style.fontSize = size + 'px';
    heart.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
    const duration = Math.random() * 8 + 10;
    heart.style.animationDuration = duration + 's';
    heart.style.animationDelay = (Math.random() * 4) + 's';
    landingHeartsLayer.appendChild(heart);
    setTimeout(() => heart.remove(), (duration + 4) * 1000);
  }

  function seedLandingHearts() {
    for (let i = 0; i < 14; i++) {
      setTimeout(() => spawnLandingHeart(), i * 350);
    }
  }
  let landingHeartInterval;
  if (!prefersReducedMotion) {
    seedLandingHearts();
    landingHeartInterval = setInterval(spawnLandingHeart, 1400);
  }

  /* -----------------------------------------------------------------------
     4. VIDEO SCENE
  ----------------------------------------------------------------------- */
  const playBtn = document.getElementById('play-btn');
  const video = document.getElementById('story-video');
  const skipBtn = document.getElementById('skip-btn');
  let advancedToMessage = false;

  function enterMessageScene() {
    if (advancedToMessage) return;
    advancedToMessage = true;
    clearInterval(landingHeartInterval);
    // If we're in fullscreen, exit before showing the message scene.
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement) {
        const exitFS = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
        if (exitFS) exitFS.call(document);
      }
    } catch (e) {
      // ignore fullscreen exit errors
    }

    goToScene(sceneVideo, sceneMessage, { onEnter: seedMessageAtmosphere });
  }

  function enterVideoScene() {
    goToScene(sceneLanding, sceneVideo, {
      onEnter: () => {
        clearInterval(landingHeartInterval);
        // Try to play with sound first since this is a direct user gesture.
        // If the browser blocks unmuted autoplay, fall back to muted playback
        // so the experience continues instead of stalling.
        try {
          video.muted = false;
          video.defaultMuted = false;
        } catch (e) {
          // defensive: ignore if properties can't be changed
        }

        const playPromise = video.play();
        if (playPromise && playPromise.catch) {
          playPromise.catch(() => {
            // Attempt muted fallback (some browsers only allow autoplay when muted)
            try {
              video.muted = true;
              video.defaultMuted = true;
            } catch (e) {}
            const mutedPromise = video.play();
            if (mutedPromise && mutedPromise.catch) {
              mutedPromise.catch(() => {
                // Both attempts failed (missing asset or stricter policies) —
                // move gracefully into the message scene instead of stalling.
                enterMessageScene();
              });
            }
          });
        }
        video.classList.add('is-visible');
        // Attempt to make the video fullscreen — this must be triggered by
        // a user gesture (the Play button click), so it will usually succeed.
        try {
          const requestFS = video.requestFullscreen || video.webkitRequestFullscreen || video.mozRequestFullScreen || video.msRequestFullscreen;
          if (requestFS) {
            requestFS.call(video);
          }
        } catch (err) {
          // If requestFullscreen fails, ignore — user can still watch inline.
        }
      }
    });
  }

  playBtn.addEventListener('click', enterVideoScene);
  skipBtn.addEventListener('click', enterMessageScene);
  video.addEventListener('ended', enterMessageScene);
  // Placeholder asset safeguard: if assets/video.mp4 hasn't been added yet,
  // fail gracefully into the message scene rather than showing a broken frame.
  video.addEventListener('error', enterMessageScene);

  // Allow keyboard users to dismiss/skip the video with Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (sceneVideo.classList.contains('scene--active')) {
        enterMessageScene();
      }
    }
  });

  /* -----------------------------------------------------------------------
     5. MESSAGE SCENE — petals + sparkles
  ----------------------------------------------------------------------- */
  const petalsLayer = document.querySelector('.petals');
  const sparklesLayer = document.querySelector('.sparkles');
  let messageAtmosphereSeeded = false;
  let petalInterval, sparkleInterval;

  function spawnPetal() {
    const petal = document.createElement('div');
    petal.className = 'floating-petal';
    const size = Math.random() * 10 + 8;
    petal.style.left = Math.random() * 100 + '%';
    petal.style.width = size + 'px';
    petal.style.height = size * 0.8 + 'px';
    petal.style.setProperty('--drift', (Math.random() * 120 - 60) + 'px');
    const duration = Math.random() * 9 + 11;
    petal.style.animationDuration = duration + 's';
    petal.style.animationDelay = (Math.random() * 5) + 's';
    petalsLayer.appendChild(petal);
    setTimeout(() => petal.remove(), (duration + 5) * 1000);
  }

  function spawnSparkle() {
    const spark = document.createElement('div');
    spark.className = 'spark';
    const size = Math.random() * 3 + 1.5;
    spark.style.width = size + 'px';
    spark.style.height = size + 'px';
    spark.style.left = Math.random() * 100 + '%';
    spark.style.top = Math.random() * 100 + '%';
    const duration = Math.random() * 2.5 + 2;
    spark.style.animationDuration = duration + 's';
    sparklesLayer.appendChild(spark);
    setTimeout(() => spark.remove(), duration * 1000 + 200);
  }

  function seedMessageAtmosphere() {
    if (messageAtmosphereSeeded || prefersReducedMotion) return;
    messageAtmosphereSeeded = true;

    for (let i = 0; i < 10; i++) setTimeout(() => spawnPetal(), i * 400);
    for (let i = 0; i < 20; i++) setTimeout(() => spawnSparkle(), i * 150);

    petalInterval = setInterval(spawnPetal, 1600);
    sparkleInterval = setInterval(spawnSparkle, 450);
  }
})();
