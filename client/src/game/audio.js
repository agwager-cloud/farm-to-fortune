let musicInstance = null;
let effectInstance = null;
let priorityEffectInstance = null;
let toggleElement = null;
let lastScene = null;

const STORAGE_KEY = "farm-to-fortune-sound-enabled";
let soundEnabled = true;
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== null) soundEnabled = raw === "true";
} catch {}

function persistSetting() {
  try {
    localStorage.setItem(STORAGE_KEY, String(soundEnabled));
  } catch {}
}

function updateToggleLabel() {
  if (!toggleElement) return;
  toggleElement.textContent = soundEnabled ? "🔊 Sound On" : "🔇 Sound Off";
  toggleElement.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
}

function clearEffectReference(effect) {
  if (effectInstance === effect) effectInstance = null;
  if (effect && !effect.pendingRemove) effect.destroy();
}

function clearPriorityEffectReference(effect) {
  if (priorityEffectInstance === effect) priorityEffectInstance = null;
  if (effect && !effect.pendingRemove) effect.destroy();
}

function ensureMusic(scene) {
  lastScene = scene;
  if (!musicInstance || musicInstance.manager !== scene.sound) {
    if (musicInstance) {
      musicInstance.stop();
      musicInstance.destroy();
    }
    musicInstance = scene.sound.add("farm-bgm", {
      loop: true,
      volume: 0.14
    });
  }

  if (!soundEnabled) {
    if (musicInstance.isPlaying) musicInstance.stop();
    return;
  }

  if (!musicInstance.isPlaying) musicInstance.play();
}

export function attachSceneAudio(scene) {
  scene.sound.pauseOnBlur = false;
  ensureMusic(scene);

  toggleElement?.remove();
  toggleElement = document.createElement("button");
  toggleElement.id = "sound-toggle-button";
  toggleElement.className = "sound-toggle-button";
  toggleElement.type = "button";
  updateToggleLabel();
  toggleElement.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    soundEnabled = !soundEnabled;
    persistSetting();
    if (!soundEnabled) {
      stopAllEffects();
      if (musicInstance?.isPlaying) musicInstance.stop();
    } else if (lastScene) {
      ensureMusic(lastScene);
    }
    updateToggleLabel();
    toggleElement.blur();
  });

  document.getElementById("ui-root")?.appendChild(toggleElement);
  return toggleElement;
}

export function removeSceneAudioUi() {
  toggleElement?.remove();
  toggleElement = null;
}

export function stopEffect() {
  const effect = effectInstance;
  effectInstance = null;
  if (!effect) return;
  if (effect.isPlaying) effect.stop();
  else if (!effect.pendingRemove) effect.destroy();
}

export function stopPriorityEffect() {
  const effect = priorityEffectInstance;
  priorityEffectInstance = null;
  if (!effect) return;
  if (effect.isPlaying) effect.stop();
  else if (!effect.pendingRemove) effect.destroy();
}

export function stopAllEffects() {
  stopEffect();
  stopPriorityEffect();
}

export function playEffect(scene, key, volume = 0.45) {
  if (!soundEnabled) return false;
  if (effectInstance?.isPlaying) return false;

  const effect = scene.sound.add(key, { volume });
  effectInstance = effect;
  effect.once("complete", () => clearEffectReference(effect));
  effect.once("stop", () => clearEffectReference(effect));
  effect.play();
  return true;
}

export function playPriorityEffect(scene, key, volume = 0.58) {
  if (!soundEnabled) return false;

  // Priority cues use a separate channel so important feedback, such as a
  // completed recipe, is never blocked by collecting, market or fishing SFX.
  stopPriorityEffect();
  const effect = scene.sound.add(key, { volume });
  priorityEffectInstance = effect;
  effect.once("complete", () => clearPriorityEffectReference(effect));
  effect.once("stop", () => clearPriorityEffectReference(effect));
  effect.play();
  return true;
}

export function startLoopEffect(scene, key, volume = 0.38) {
  if (!soundEnabled) return false;
  stopEffect();

  const effect = scene.sound.add(key, {
    loop: true,
    volume
  });
  effectInstance = effect;
  effect.once("stop", () => clearEffectReference(effect));
  effect.play();
  return true;
}

export function isSoundEnabled() {
  return soundEnabled;
}
