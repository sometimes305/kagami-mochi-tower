(() => {
  "use strict";

  const durationMs = 30_000;
  const pointsPerLayer = 1_000;
  const worldWidth = 360;
  const center = worldWidth / 2;
  const baseWidth = 180;
  const spriteRatio = 0.40;
  const maxDevicePixelRatio = 3;
  const physicsStep = 1000 / 120;
  const settleMs = 150;
  const crownDelayMs = 900;
  const crownReleaseMs = 75;
  const crownLandingMs = 565;
  const reducedCrownLandingMs = 170;
  const resultPauseMs = 820;
  const crownWidth = 50;
  const bestKey = "kagami-tower-final-best-v1";
  const soundKey = "kagami-tower-sound-v1";
  const pointFormat = new Intl.NumberFormat("ja-JP");
  const desktopReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce) and (min-width: 721px) and (hover: hover) and (pointer: fine)"
  );

  const ui = {};
  for (const id of ["safe-area", "game-shell", "board", "game-canvas", "seconds", "height", "play-area",
    "start", "start-button", "retry", "sound", "instruction", "result", "result-score", "result-height", "result-best", "feedback",
    "announcement", "player", "avatar", "player-name"]) {
    ui[id] = document.getElementById(id);
  }
  const context = ui["game-canvas"].getContext("2d");
  const sprites = {};
  const view = { width: 0, height: 0, scale: 1, baseY: 0 };
  let bestHeight = Math.max(0, Number.parseInt(readStorage(bestKey), 10) || 0);
  let soundEnabled = readStorage(soundKey) !== "off";
  let audioContext;
  let soundBus;
  let playMochiAudio;
  let phase = "ready";
  let physics;
  let standing = [];
  let next = null;
  let shot = null;
  let impact = null;
  let feedbackUntil = 0;
  let countedHeight = 0;
  let contactHeight = 0;
  let contactDuration = 0;
  let stillDuration = 0;
  let ending = null;
  let framingHeight = 0;
  let camera = 0;
  let endsAt = 0;
  let simulationAt = 0;
  let previousFrameAt = 0;
  let resizeFrame = 0;
  let deadlineTimer = 0;

  function readStorage(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); } catch { /* The round works without storage. */ }
  }

  function prepareSound() {
    if (!soundEnabled) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!audioContext) {
        audioContext = new AudioContext();
        soundBus = audioContext.createGain();
        soundBus.connect(audioContext.destination);
        playMochiAudio = window.createMochiAudio(audioContext, soundBus);
      }
      if (audioContext.state !== "running") audioContext.resume().catch(() => {});
    } catch { /* Audio availability does not affect the round. */ }
  }

  function playSound(id) {
    if (soundEnabled) playMochiAudio?.(id);
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    ui.sound.setAttribute("aria-pressed", String(soundEnabled));
    writeStorage(soundKey, soundEnabled ? "on" : "off");
    if (soundEnabled) prepareSound();
    if (soundBus) soundBus.gain.value = Number(soundEnabled);
    if (soundEnabled) playSound("place");
  }

  function loadSprite(name) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => { sprites[name] = image; resolve(); };
      image.onerror = reject;
      image.src = `assets/${name}.webp`;
    });
  }

  function requestResize() {
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = window.requestAnimationFrame(resize);
  }

  function resize() {
    const canvas = ui["game-canvas"];
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDevicePixelRatio);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const scale = Math.min(width / worldWidth, height / 310);
    Object.assign(view, { width, height, scale, baseY: Math.min(height * 0.82, height - 80 * scale) });
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.imageSmoothingQuality = "high";
    render(performance.now());
  }

  function setPhase(nextPhase) {
    phase = nextPhase;
    ui["game-shell"].dataset.phase = phase;
    ui.start.hidden = phase !== "ready";
    ui["play-area"].hidden = phase !== "playing";
    ui.result.hidden = phase !== "result";
  }

  function setTimer(remaining) {
    const seconds = Math.ceil(remaining / 1000);
    if (ui.seconds.textContent !== String(seconds)) {
      ui.seconds.textContent = seconds;
      ui.seconds.closest(".hud").classList.toggle("is-urgent", seconds > 0 && seconds <= 5);
    }
  }

  function clearFeedback() {
    ui.feedback.hidden = true;
    feedbackUntil = 0;
  }

  function showFeedback(message, time, duration = 740) {
    ui.feedback.textContent = message;
    ui.feedback.hidden = false;
    ui.announcement.textContent = message;
    feedbackUntil = time + duration;
  }

  function start(time) {
    prepareSound();
    const shouldFocusBoard = ui["start-button"] === document.activeElement || ui.retry === document.activeElement;
    setPhase("playing");
    if (shouldFocusBoard) ui["play-area"].focus({ preventScroll: true });
    clearFeedback();
    physics = new window.KagamiTowerPhysics(worldWidth, baseWidth - 12);
    standing = [];
    ending = null;
    shot = null;
    impact = null;
    camera = 0;
    framingHeight = 0;
    contactHeight = 0;
    contactDuration = 0;
    stillDuration = 0;
    countedHeight = 0;
    endsAt = time + durationMs;
    simulationAt = time;
    previousFrameAt = time;
    window.clearTimeout(deadlineTimer);
    deadlineTimer = window.setTimeout(() => update(performance.now()), durationMs + 10);
    ui.height.textContent = "0";
    ui.announcement.textContent = "スタート。制限時間は30秒。";
    playSound("start");
    setTimer(durationMs);
    spawn(time);
    render(time);
    window.requestAnimationFrame(tick);
  }

  function crownSeat(piece) {
    if (!piece) return { x: center, bottom: 0 };
    const { position, vertices } = piece.body;
    let surface = Infinity;
    // Find the upper edge directly beneath the orange, even when the top piece is tilted.
    for (let index = 0; index < vertices.length; index += 1) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      if (a.x === b.x || position.x < Math.min(a.x, b.x) || position.x > Math.max(a.x, b.x)) continue;
      const fraction = (position.x - a.x) / (b.x - a.x);
      surface = Math.min(surface, a.y + (b.y - a.y) * fraction);
    }
    return { x: position.x, bottom: -(Number.isFinite(surface) ? surface : position.y) - 1 };
  }

  function beginFinish(time) {
    const count = standing.length;
    const falling = [...physics.pieces.values()].filter((piece) => !standing.includes(piece)).map(pose);
    if (next) {
      falling.push({ x: moverX(endsAt, next), width: next.width, height: next.height, bottom: aimBottom(), angle: 0 });
    }
    ending = {
      tower: standing.map(pose),
      falling,
      crown: crownSeat(standing.at(-1)),
      at: time,
      elapsed: 0,
      crownAge: null,
      travel: 0,
      landed: false,
      newBest: count > bestHeight,
      focusRetry: ui["play-area"] === document.activeElement,
      motion: !desktopReducedMotion.matches
    };
    if (ending.newBest) {
      bestHeight = count;
      writeStorage(bestKey, bestHeight);
    }
    setPhase("finishing");
    window.clearTimeout(deadlineTimer);
    setTimer(0);
    clearFeedback();
    ui.height.textContent = count;
    ui.announcement.textContent = "ゲーム終了。";
    playSound("finish");
    next = null;
    shot = null;
    physics = null;
    standing = [];
    impact = null;
  }

  function showResult() {
    const count = ending.tower.length;
    const score = count * pointsPerLayer;
    const formattedScore = pointFormat.format(score);
    ui["result-score"].textContent = formattedScore;
    ui["result-height"].textContent = `${count}段`;
    ui["result-best"].textContent = ending.newBest ? "自己ベスト更新！" : `自己ベスト ${pointFormat.format(bestHeight * pointsPerLayer)}点`;
    setPhase("result");
    if (ending.focusRetry && document.activeElement === document.body) ui.retry.focus({ preventScroll: true });
    ui.announcement.textContent = `今回の記録は${formattedScore}点、${count}段。${ui["result-best"].textContent}`;
    window.KagamiGravity.reportScore(score);
  }

  function landingSurface() {
    const top = standing.at(-1);
    return top ? Math.min(0, top.body.bounds.min.y + 3) : 0;
  }

  function dropGap() {
    return Math.min(100, Math.max(53, view.baseY / view.scale - 77));
  }

  function aimBottom() {
    const lowestVisible = (boardOriginY() - view.height * 0.72) / view.scale;
    return Math.max(lowestVisible, next.gap - next.landing);
  }

  function spawn(time) {
    const level = standing.length;
    const width = Math.max(91, 142 - level * 5);
    next = {
      width,
      height: width * spriteRatio,
      landing: landingSurface(),
      gap: dropGap(),
      createdAt: time,
      direction: level % 2 ? -1 : 1,
      speed: 2.3 + Math.min(level, 14) * 0.102
    };
  }

  function moverX(time, piece) {
    const radius = center - piece.width / 2 - 13;
    const age = Math.max(0, time - piece.createdAt) / 1000;
    return center - piece.direction * radius * Math.cos(0.4 + age * piece.speed);
  }

  function drop(time) {
    update(time);
    if (phase !== "playing" || !next) return;
    prepareSound();
    const x = moverX(time, next);
    const { width, height, landing } = next;
    const supportX = standing.at(-1)?.body.position.x ?? center;
    const piece = physics.release(x, -aimBottom() - height / 2, width, height);
    shot = { piece, landing, offset: x - supportX, age: 0, touched: false };
    next = null;
  }

  function pose({ body, width, height }) {
    return { x: body.position.x, bottom: -body.position.y - height / 2, width, height, angle: body.angle };
  }

  function trackHeight(time) {
    const height = standing.length;
    if (height !== contactHeight) {
      contactHeight = height;
      contactDuration = 0;
      stillDuration = 0;
    }
    contactDuration += physicsStep;
    const isStill = standing.every(({ body }) => body.speed < 0.29 && body.angularSpeed < 0.009);
    stillDuration = isStill ? stillDuration + physicsStep : 0;

    if (height < countedHeight && contactDuration >= 110) {
      countedHeight = height;
      framingHeight = -landingSurface();
      ui.height.textContent = height;
      showFeedback("餅がすべった", time, 850);
    } else if (height > countedHeight && stillDuration >= settleMs) {
      countedHeight = height;
      framingHeight = -landingSurface();
      ui.height.textContent = height;
    }
  }

  function trackShot(contacts, chains, time) {
    const { body } = shot.piece;
    shot.age += physicsStep;
    if (!shot.touched && contacts.some(({ bodyA, bodyB }) => bodyA === body || bodyB === body)) {
      shot.touched = true;
      playSound("place");
    }

    const supported = chains.has(body.id);
    const settled = supported && standing.includes(shot.piece) && stillDuration >= settleMs;
    const belowLanding = shot.age >= 350 && body.bounds.min.y > shot.landing + 14;
    const fell = !supported && (belowLanding || !physics.pieces.has(body.id));
    if (!settled && !fell && shot.age < 1450) return;

    if (settled && Math.abs(shot.offset) < 9) {
      impact = { start: time, x: body.position.x, y: -body.position.y, width: shot.piece.width };
      showFeedback("ぴったり！", time);
    } else if (fell) {
      showFeedback("餅が落ちた", time, 780);
    }
    shot = null;
    spawn(time);
  }

  function update(now) {
    if (phase !== "playing") return;
    const gameTime = Math.min(now, endsAt);
    // Bound catch-up after the browser suspends frames. The round still uses wall time.
    simulationAt = Math.max(simulationAt, gameTime - 750);
    while (simulationAt + physicsStep <= gameTime) {
      simulationAt += physicsStep;
      physics.step(physicsStep);
      const contacts = physics.activeContacts();
      const { tallest, chains } = physics.standingTower(contacts);
      standing = tallest;
      trackHeight(simulationAt);
      if (shot) trackShot(contacts, chains, simulationAt);
      else if (next) next.landing += (landingSurface() - next.landing) * 0.13;
    }
    if (now >= endsAt) {
      beginFinish(now);
      return;
    }
    if (feedbackUntil && now >= feedbackUntil) clearFeedback();
    setTimer(endsAt - now);
  }

  function tick(time) {
    update(time);
    const elapsed = Math.max(0, time - previousFrameAt);
    const cameraStep = Math.min(elapsed, 34);
    if (phase === "playing") {
      moveCamera(playCameraTarget(), cameraStep);
    } else if (phase === "finishing") {
      // Keep the pauses on a millisecond clock without skipping them after a suspended frame.
      updateEnding(Math.min(elapsed, 100), cameraStep);
    }
    previousFrameAt = time;
    render(time);
    if (phase === "playing" || phase === "finishing") window.requestAnimationFrame(tick);
  }

  function playCameraTarget() {
    const headroom = Math.min(102, view.height * 0.16);
    const available = (view.baseY - headroom) / view.scale;
    const desired = Math.max(0, framingHeight + dropGap() + 142 * spriteRatio - available);
    if (desired >= camera || !desired) return desired;
    // A small loss of height stays inside the current view.
    return Math.min(camera, desired + view.height * 0.08 / view.scale);
  }

  function moveCamera(target, step) {
    const delta = target - camera;
    const distance = Math.abs(delta);
    const easingMs = delta < 0 ? 470 : 320;
    const limit = view.height / view.scale * (delta < 0 ? 0.34 : 0.21) * step / 1000;
    const eased = distance * (1 - Math.exp(-step / easingMs));
    camera += Math.sign(delta) * Math.min(eased, limit);
  }

  function updateEnding(step, cameraStep) {
    ending.elapsed += step;
    if (ending.crownAge === null) {
      const crownY = boardOriginY() - ending.crown.bottom * view.scale;
      const high = view.height * 0.18;
      const low = view.height * 0.87;
      if (crownY < high || crownY > low) {
        const screenTarget = crownY < high ? view.height * 0.25 : view.height * 0.80;
        const worldTarget = ending.crown.bottom + (screenTarget - view.baseY) / view.scale;
        moveCamera(Math.max(0, worldTarget), cameraStep);
        return;
      }
      if (ending.elapsed < crownDelayMs) return;
      ending.crownAge = 0;
      ending.travel = Math.min(86, Math.max(0, (crownY - 20) / view.scale - 35));
      ui.announcement.textContent = "ミカンをのせます。";
    } else {
      ending.crownAge += step;
    }
    const age = ending.crownAge;
    const landAt = ending.motion ? crownLandingMs : reducedCrownLandingMs;
    if (!ending.landed && age >= landAt) {
      ending.landed = true;
      playSound("place");
    }
    if (age >= landAt + resultPauseMs) showResult();
  }

  function boardOriginY() {
    return view.baseY + camera * view.scale;
  }

  function drawSprite(image, x, bottom, width, height = width * image.height / image.width, rotation = 0) {
    const y = boardOriginY() - bottom * view.scale;
    const sceneX = view.width / 2 + (x - center) * view.scale;
    context.save();
    context.translate(sceneX, y - height * view.scale / 2);
    context.rotate(rotation);
    context.drawImage(image, -width * view.scale / 2, -height * view.scale / 2, width * view.scale, height * view.scale);
    context.restore();
  }

  function drawPedestal(preview) {
    const color = context.createRadialGradient(view.width / 2, 0, 0, view.width / 2, 0, (baseWidth / 2 + 18) * view.scale);
    color.addColorStop(0, "#10283d72");
    color.addColorStop(1, "#10283d00");
    context.save();
    context.translate(0, boardOriginY() + 70 * view.scale);
    context.scale(1, 0.16);
    context.fillStyle = color;
    context.fillRect(0, -view.width / 2, view.width, view.width);
    context.restore();
    drawSprite(sprites.stand, center, -75, baseWidth, 82);
    if (preview) drawSprite(sprites.kagami, center, -44, 153);
  }

  function drawGuide(piece, x, bottom) {
    const screenX = view.width / 2 + (x - center) * view.scale;
    context.save();
    context.setLineDash([2, 5]);
    context.strokeStyle = "#344a60a8";
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(screenX, boardOriginY() - bottom * view.scale + 5);
    context.lineTo(screenX, boardOriginY() + piece.landing * view.scale - 2);
    context.stroke();
    context.restore();
  }

  function drawImpact(time) {
    if (!impact || desktopReducedMotion.matches) return;
    const progress = (time - impact.start) / 370;
    if (progress >= 1) return;
    const worldY = boardOriginY() - impact.y * view.scale;
    const worldX = view.width / 2 + (impact.x - center) * view.scale;
    context.save();
    context.strokeStyle = "#fff9e7";
    context.lineWidth = 2;
    context.lineCap = "round";
    context.globalAlpha = 1 - progress;
    for (const side of [-1, 1]) {
      const x = worldX + side * (impact.width / 2 + progress * 13) * view.scale;
      for (const offset of [-8, 0, 8]) {
        context.beginPath();
        context.moveTo(x, worldY + offset);
        context.lineTo(x + side * 7, worldY + offset * 1.55);
        context.stroke();
      }
    }
    context.restore();
  }

  function drawCrown() {
    const { crown, crownAge: age, motion, travel } = ending;
    if (phase === "result") {
      drawSprite(sprites.orange, crown.x, crown.bottom, crownWidth);
      return;
    }
    if (age === null) return;
    if (!motion) {
      context.save();
      context.globalAlpha = Math.min(1, age / reducedCrownLandingMs);
      drawSprite(sprites.orange, crown.x, crown.bottom, crownWidth);
      context.restore();
      return;
    }
    if (age < crownReleaseMs) return;
    const flight = Math.min(1, (age - crownReleaseMs) / (crownLandingMs - crownReleaseMs));
    const rebound = Math.min(1, Math.max(0, (age - crownLandingMs) / 210));
    const rise = Math.sin(rebound * Math.PI) * (1 - rebound) * 9;
    const bottom = crown.bottom + travel * (1 - flight ** 2) + rise;
    const angle = -0.13 * (1 - flight) + Math.sin(rebound * Math.PI * 2) * (1 - rebound) * 0.085;
    drawSprite(sprites.orange, crown.x - (1 - flight) * 8, bottom, crownWidth, undefined, angle);
  }

  function drawEnding(time) {
    for (const piece of ending.tower) {
      drawSprite(sprites.mochi, piece.x, piece.bottom, piece.width, piece.height, piece.angle);
    }
    const elapsed = time - ending.at;
    if (elapsed < 220) {
      context.save();
      context.globalAlpha = 1 - elapsed / 220;
      for (const piece of ending.falling) {
        drawSprite(sprites.mochi, piece.x, piece.bottom, piece.width, piece.height, piece.angle);
      }
      context.restore();
    }
    drawCrown();
  }

  function render(time) {
    if (!view.width || !sprites.kagami || !sprites.stand || !sprites.mochi || !sprites.orange) return;
    context.clearRect(0, 0, view.width, view.height);
    drawPedestal(phase === "ready");
    if (ending) drawEnding(time);
    if (phase === "playing") {
      if (next) {
        const x = moverX(time, next);
        const bottom = aimBottom();
        drawGuide(next, x, bottom);
        drawSprite(sprites.mochi, x, bottom, next.width, next.height);
      }
      for (const physicalPiece of physics.pieces.values()) {
        const piece = pose(physicalPiece);
        drawSprite(sprites.mochi, piece.x, piece.bottom, piece.width, piece.height, piece.angle);
      }
      drawImpact(time);
    }
  }

  function activate() {
    if (ui["start-button"].disabled) return;
    const time = performance.now();
    if (phase === "playing") drop(time);
    else if (phase === "ready" || phase === "result") start(time);
  }

  ui.sound.setAttribute("aria-pressed", String(soundEnabled));
  ui.sound.addEventListener("click", toggleSound);
  ui["start-button"].addEventListener("click", activate);
  ui.retry.addEventListener("click", activate);
  ui["play-area"].addEventListener("click", activate);
  ui["game-shell"].addEventListener("click", (event) => {
    if (phase === "playing" && !event.target.closest("button")) activate();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.target.closest?.("button")) return;
    event.preventDefault();
    if (!event.repeat && ui["game-shell"].getClientRects().length) activate();
  });
  window.addEventListener("resize", requestResize);
  window.visualViewport?.addEventListener("resize", requestResize);
  const resizeObserver = new ResizeObserver(requestResize);
  resizeObserver.observe(ui["safe-area"]);
  resizeObserver.observe(ui.board);

  Promise.all(["mochi", "kagami", "stand", "orange"].map(loadSprite)).then(() => {
    if (!window.KagamiTowerPhysics) throw new Error("Missing physics engine");
    resize();
    ui["start-button"].disabled = false;
  }).catch(() => {
    ui.instruction.textContent = "ゲームを読み込めませんでした。ページを開き直してください。";
  });

  window.KagamiGravity.getProfile().then((profile) => {
    if (!profile) return;
    window.KagamiGravity.renderAvatar(ui.avatar, profile);
    ui["player-name"].textContent = profile.name;
    ui.player.hidden = false;
  });
})();
