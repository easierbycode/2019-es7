// src/phaser/game-objects/BossReflection.js
// Boss entrance shimmer (Dec 2026). While a boss rides in, its shadow is
// swapped for a rippling reflection: the boss's own frame, mirrored the way
// the shadow is, tinted water-blue and pushed around by an animated cellular
// noise normal map (Phaser 4's NoiseCell4D rendered to a small texture and fed
// to a Displacement filter). When the entrance ends the reflection fades out
// and the ordinary shadow fades back in for the fight.
//
// It reuses the frames the boss already has, so it adds no art. It runs only
// on the WebGL renderer (filters need it); a Canvas or PS2 build keeps the
// plain shadow, and so does `?reflect=0`. The noise is 64x64, so the cost is
// one tiny noise pass plus one filter pass on a boss-sized quad, and only for
// the two or so seconds of the entrance.
var BOSS_REFLECTION_TINT = 0x88aadd;
var BOSS_REFLECTION_ALPHA = 0.6;
var BOSS_SHADOW_ALPHA = 0.5;
var BOSS_RIPPLE_SIZE = 64;
var BOSS_RIPPLE_PX = 3;
var bossRippleSeq = 0;
function bossReflectionWanted(scene) {
  try {
    if (new URLSearchParams(window.location.search).get("reflect") === "0") return false;
  } catch (e) {
  }
  var renderer = scene && scene.sys && scene.sys.renderer;
  return !!(renderer && renderer.type === Phaser.WEBGL && scene.add && typeof scene.add.noisecell4d === "function");
}
export function endBossReflection(scene) {
  var r = scene && scene.bossReflection;
  if (!r) return;
  scene.bossReflection = null;
  try {
    if (r.sprite && r.sprite.active) r.sprite.destroy();
  } catch (e) {
  }
  try {
    if (r.noise && r.noise.active) r.noise.destroy();
  } catch (e) {
  }
  try {
    if (scene.textures && scene.textures.exists(r.key)) scene.textures.remove(r.key);
  } catch (e) {
  }
  var shadow = r.shadow;
  if (shadow && shadow.active && !r.fading) shadow.setAlpha(BOSS_SHADOW_ALPHA);
}
export function syncBossReflection(scene) {
  var r = scene && scene.bossReflection;
  if (!r) return;
  var shadow = r.shadow;
  if (!shadow || !shadow.active || scene.bossShadow !== shadow || !r.sprite || !r.sprite.active) {
    endBossReflection(scene);
    return;
  }
  var refl = r.sprite;
  var name = shadow.frame && shadow.frame.name;
  var texKey = shadow.texture && shadow.texture.key;
  if (texKey && refl.texture && refl.texture.key !== texKey) {
    try {
      refl.setTexture(texKey, name);
    } catch (e) {
    }
  } else if (name != null && (!refl.frame || refl.frame.name !== name)) {
    try {
      refl.setFrame(name);
    } catch (e) {
    }
  }
  refl.x = shadow.x;
  refl.y = shadow.y;
  refl.rotation = shadow.rotation;
  refl.setScale(Math.abs(shadow.scaleX), Math.abs(shadow.scaleY));
  refl.setFlip(shadow.scaleX < 0, shadow.scaleY < 0);
  refl.setVisible(shadow.visible);
  var t = scene.time.now / 1e3;
  r.noise.noiseOffset = [t * 0.15, -t * 0.6, Math.cos(t * 0.4), Math.sin(t * 0.4)];
}
export function armBossReflection(scene, boss, shadow) {
  endBossReflection(scene);
  if (!boss || !shadow || !shadow.active || !bossReflectionWanted(scene)) return null;
  var key = "bossRipple" + ++bossRippleSeq;
  var noise = null;
  var refl = null;
  try {
    noise = scene.add.noisecell4d({
      noiseCells: [4, 16, 4, 4],
      noiseIterations: 3,
      noiseNormalMap: true,
      noiseNormalScale: 1
    }, 0, 0, BOSS_RIPPLE_SIZE, BOSS_RIPPLE_SIZE).setRenderToTexture(key);
    refl = scene.add.sprite(shadow.x, shadow.y, shadow.texture.key, shadow.frame.name);
    refl.setOrigin(0.5);
    refl.setTint(BOSS_REFLECTION_TINT);
    refl.setAlpha(0);
    refl.setDepth(shadow.depth);
    var w = Math.max(16, boss.width || 64);
    var h = Math.max(16, boss.height || 64);
    var fx = refl.enableFilters().filters.external.addDisplacement(
      key,
      BOSS_RIPPLE_PX / (0.5 * w),
      BOSS_RIPPLE_PX / (0.5 * h)
    );
    if (fx && fx.setPaddingOverride) fx.setPaddingOverride(null);
  } catch (e) {
    try {
      if (refl) refl.destroy();
    } catch (e2) {
    }
    try {
      if (noise) noise.destroy();
    } catch (e2) {
    }
    try {
      if (scene.textures.exists(key)) scene.textures.remove(key);
    } catch (e2) {
    }
    return null;
  }
  scene.bossReflection = { sprite: refl, noise: noise, key: key, shadow: shadow, fading: false };
  shadow.setAlpha(0);
  syncBossReflection(scene);
  scene.tweens.add({ targets: refl, alpha: BOSS_REFLECTION_ALPHA, duration: 400 });
  return scene.bossReflection;
}
export function fadeBossReflection(scene) {
  var r = scene && scene.bossReflection;
  if (!r || r.fading) return;
  r.fading = true;
  if (r.shadow && r.shadow.active) {
    scene.tweens.add({ targets: r.shadow, alpha: BOSS_SHADOW_ALPHA, duration: 600 });
  }
  scene.tweens.add({
    targets: r.sprite,
    alpha: 0,
    duration: 600,
    onComplete: function() {
      if (scene.bossReflection === r) endBossReflection(scene);
    }
  });
}
