// PsyOps.ai paints the stage-card lettering (ROUND 1-3,
// FINAL ROUND, FIGHT, STAGE CLEAR, K.O. and GAME OVER) in Evil Invaders'
// gold over a blue shadow, in place, in the frames the UI atlas already has:
// no second copy of the art is shipped. The gold is read off Evil Invaders'
// ROUND 1 card as it shows on a phone (easierbycode.com/games/evil-invaders),
// which draws its card under the 20% white wash: #b19e33 at the top of a
// letter to #8a7d33 at its foot, and the shadow #354d7e. PsyOps.ai's card
// draws the lettering over that wash, so those are painted as they read.
// Each frame keeps its own shading: a fill pixel's place between the
// frame's lightest and darkest warm rows (by green, which runs orange to
// red down every one of these letters) picks its place on the gold, so the
// dither and the gradient survive; white and black outlines are left be.
export const GOLD_LETTERING = {
  top: [0xb1, 0x9e, 0x33],
  foot: [0x8a, 0x7d, 0x33],
  shadow: [0x35, 0x4d, 0x7e],
  frames: [
    "stageNum1.gif", "stageNum2.gif", "stageNum3.gif", "stageNum4.gif",
    "stageFight.gif", "stageclear.gif", "knockoutK.gif", "knockoutO.gif",
    "continueGameOver.gif",
  ],
};
export function goldLetteringRect(ctx, x, y, w, h) {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const G = GOLD_LETTERING;
  const warm = (r, g, b) => r >= 150 && r > g + 40 && b < r * 0.6;
  const shade = (r, g, b) =>
    (b > r + 30 && b > g + 20 && b < 160) || (r > 30 && r < 110 && r > g + 15 && b < r * 0.4);
  // The frame's warm rows, by mean green: the top eighth and the foot eighth.
  const rows = [];
  for (let row = 0; row < h; row++) {
    let sum = 0, n = 0;
    for (let col = 0; col < w; col++) {
      const i = (row * w + col) * 4;
      if (d[i + 3] && warm(d[i], d[i + 1], d[i + 2])) { sum += d[i + 1]; n++; }
    }
    if (n) rows.push(sum / n);
  }
  if (!rows.length) return false;
  const k = Math.max(1, Math.floor(rows.length / 8));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const gTop = mean(rows.slice(0, k));
  const gFoot = mean(rows.slice(-k));
  const flat = Math.abs(gTop - gFoot) < 4;
  const mid = [0, 1, 2].map((c) => (G.top[c] + G.foot[c]) / 2);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (warm(r, g, b)) {
      const t = flat ? 1 : (g - gFoot) / (gTop - gFoot);
      for (let c = 0; c < 3; c++) d[i + c] = clamp(G.foot[c] + (G.top[c] - G.foot[c]) * t);
    } else if (shade(r, g, b)) {
      for (let c = 0; c < 3; c++) d[i + c] = G.shadow[c];
    } else if (r > Math.max(g, b) + 8) {
      // An edge pixel where the red met the shadow or a white outline: the
      // red share of it (against the letters' own red, #e83010) becomes gold.
      const part = Math.min(1, (r - Math.min(g, b)) / 216);
      const red = [0xe8, 0x30, 0x10];
      for (let c = 0; c < 3; c++) d[i + c] = clamp(d[i + c] - part * red[c] + part * mid[c]);
    }
  }
  ctx.putImageData(img, x, y);
  return true;
}

// Repaints those frames of the loaded game_ui atlas in place, on a canvas the
// atlas then reads from. The 2019 game (shareLinks.js isPlaying2019) keeps
// Capcom's stock orange; every other game, PsyOps.ai and its foo level
// included, wears the gold, the same as foo on codemonkey.games.
export function paintGoldLettering(scene, key) {
    key = key || "game_ui";
    try {
        if (!scene.textures.exists(key)) return false;
        var atlas = scene.textures.get(key);
        var image = atlas.source && atlas.source[0] ? atlas.source[0].image : null;
        if (!image) return false;
        var canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        var ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0);
        var painted = false;
        var names = atlas.getFrameNames();
        var frames = {};
        for (var i = 0; i < names.length; i++) {
            var f = atlas.frames[names[i]];
            frames[names[i]] = { frame: { x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight } };
        }
        for (var j = 0; j < GOLD_LETTERING.frames.length; j++) {
            var g = atlas.frames[GOLD_LETTERING.frames[j]];
            if (!g || g.cutWidth === undefined) continue;
            if (goldLetteringRect(ctx, g.cutX, g.cutY, g.cutWidth, g.cutHeight)) painted = true;
        }
        if (!painted) return false;
        scene.textures.remove(key);
        scene.textures.addAtlas(key, canvas, { frames: frames });
        return true;
    } catch (err) {
        console.warn("Failed to paint the gold lettering:", err);
        return false;
    }
}
