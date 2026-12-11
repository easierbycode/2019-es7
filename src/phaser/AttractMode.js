// src/phaser/AttractMode.js
//
// Arcade attract mode for the Phaser game.
//
// Left alone on the title screen, the cabinet runs its loop:
//
//   TITLE --(idle ATTRACT_IDLE_MS)--> DEMO PLAY --(DEMO_PLAY_MS)--> HI SCORE
//     ^                                                               |
//     +---------------------(SCORES_SHOW_MS)--------------------------+
//
// DEMO PLAY is the real PhaserGameScene with a computer pilot at the stick
// (gameState.demoMode): it dodges, shoots, grabs items and fires the SP. The
// demo pilot cannot die, the demo never advances the story, and nothing it
// scores is saved or submitted — the run state it borrowed is put back exactly
// as it was when the loop ends. The whole loop is silent (the title keeps its
// own music when it comes back round), and it never vibrates a phone.
//
// Any tap, click, key or gamepad button during the loop returns to the title.
// It does not start a run: the title ignores start input for a moment after
// an attract return, so the same tap cannot fall through into a game.
//
// URL switches (all optional):
//   ?attract=0            turn the loop off
//   ?attractIdle=<ms>     title idle time before the demo (default 20000)
//   ?attractDemo=<ms>     demo length (default 30000)
//   ?attractScores=<ms>   hi score screen length (default 8000)
// The loop is also off for an editor PLAY test (?editorPlay=1).

import { GAME_DIMENSIONS } from "../constants.js";
import { gameState } from "../gameState.js";
import { pollGamepads } from "./GamepadInput.js";
import { recipeStageIds } from "./stages.js";

export const ATTRACT_IDLE_MS = 20000;
export const DEMO_PLAY_MS = 30000;
export const SCORES_SHOW_MS = 8000;
// After the loop hands back to the title, start input is ignored this long so
// the tap that ended the loop cannot also start a game.
export const ATTRACT_RETURN_GUARD_MS = 600;

var GW = GAME_DIMENSIONS.WIDTH;
var GH = GAME_DIMENSIONS.HEIGHT;
var GCX = GAME_DIMENSIONS.CENTER_X;

// Run state the demo borrows and must hand back untouched.
var BORROWED_KEYS = [
    "score", "stageId", "combo", "maxCombo", "spgage", "continueCnt",
    "akebonoCnt", "shortFlg", "forceBossName", "playerHp", "playerMaxHp",
    "shootMode", "shootSpeed", "vibrateFlg", "bgmContinuityActive",
    "currentBgmKey",
];

var _borrowed = null;
var _prevMute = false;
var _demoCount = 0;

function readParam(name) {
    try {
        return new URLSearchParams(window.location.search).get(name);
    } catch (e) {
        return null;
    }
}

function readMs(name, fallback) {
    var raw = readParam(name);
    if (raw == null || raw === "") return fallback;
    var n = Number(raw);
    return Number.isFinite(n) && n >= 500 ? n : fallback;
}

export function attractEnabled() {
    var flag = readParam("attract");
    if (flag === "0" || flag === "false" || flag === "off") return false;
    if (readParam("editorPlay") === "1") return false;
    return true;
}

export function attractTimings() {
    return {
        idle: readMs("attractIdle", ATTRACT_IDLE_MS),
        demo: readMs("attractDemo", DEMO_PLAY_MS),
        scores: readMs("attractScores", SCORES_SHOW_MS),
    };
}

export function isDemoActive() {
    return !!gameState.demoMode;
}

// ---------------------------------------------------------------------------
// Title side: idle watch
// ---------------------------------------------------------------------------

// Call from the title's create(). Resets on any input; returns a stepper for
// update(delta) that reports true once the title has sat idle long enough.
export function createIdleWatch(scene) {
    var watch = { idleMs: 0, enabled: attractEnabled(), limit: attractTimings().idle };
    var reset = function () { watch.idleMs = 0; };
    scene.input.on("pointerdown", reset);
    scene.input.on("pointermove", function (pointer) {
        if (pointer && pointer.isDown) reset();
    });
    if (scene.input.keyboard) scene.input.keyboard.on("keydown", reset);
    watch.reset = reset;
    return watch;
}

function howtoOpen() {
    try {
        var modal = document.getElementById("howtoModal");
        return !!(modal && modal.classList.contains("visible"));
    } catch (e) {
        return false;
    }
}

// True when the title has been left alone for the idle limit. `busy` is the
// title's own "someone is using me" state (staff roll open, starting a game).
export function stepIdleWatch(watch, delta, busy) {
    if (!watch || !watch.enabled) return false;
    if (busy || howtoOpen() || (typeof document !== "undefined" && document.hidden)) {
        watch.idleMs = 0;
        return false;
    }
    watch.idleMs += Math.min(delta, 100);
    return watch.idleMs >= watch.limit;
}

// ---------------------------------------------------------------------------
// Entering and leaving the loop
// ---------------------------------------------------------------------------

function pickDemoStage(recipe) {
    var ids = recipeStageIds(recipe).filter(function (id) {
        return recipe && recipe["stage" + id];
    });
    if (!ids.length) return 0;
    var id = ids[_demoCount % ids.length];
    _demoCount++;
    return id;
}

// Title -> demo. Borrows the run state, mutes the cabinet and starts the
// real game scene with the demo pilot.
export function startDemo(titleScene) {
    var game = titleScene.game;
    var recipe = gameState._phaserRecipe;
    if (!recipe || !recipe.playerData) return false;

    if (!_borrowed) {
        _borrowed = {};
        for (var i = 0; i < BORROWED_KEYS.length; i++) {
            _borrowed[BORROWED_KEYS[i]] = gameState[BORROWED_KEYS[i]];
        }
        _prevMute = !!game.sound.mute;
    }

    var pd = recipe.playerData;
    gameState.demoMode = true;
    gameState.score = 0;
    gameState.combo = 0;
    gameState.maxCombo = 0;
    gameState.spgage = 0;
    gameState.continueCnt = 0;
    gameState.akebonoCnt = 0;
    gameState.shortFlg = false;
    gameState.forceBossName = null;
    gameState.playerMaxHp = pd.maxHp;
    gameState.playerHp = pd.maxHp;
    gameState.shootMode = pd.defaultShootName || "normal";
    gameState.shootSpeed = pd.defaultShootSpeed || "speed_normal";
    gameState.bgmContinuityActive = false;
    gameState.currentBgmKey = null;
    gameState.vibrateFlg = false;
    gameState.stageId = pickDemoStage(recipe);

    try { game.sound.stopAll(); } catch (e) {}
    try { game.sound.setMute(true); } catch (e) { game.sound.mute = true; }

    setTimeout(function () {
        game.scene.stop("PhaserTitleScene");
        game.scene.start("PhaserGameScene");
    }, 50);
    return true;
}

function restoreBorrowed(game) {
    gameState.demoMode = false;
    if (_borrowed) {
        for (var k in _borrowed) {
            if (Object.prototype.hasOwnProperty.call(_borrowed, k)) gameState[k] = _borrowed[k];
        }
    }
    _borrowed = null;
    try { game.sound.stopAll(); } catch (e) {}
    try { game.sound.setMute(_prevMute); } catch (e) { game.sound.mute = _prevMute; }
}

// Leave the loop for the title, from whichever attract scene is running.
export function returnToTitle(scene, sceneKey) {
    if (scene._attractLeaving) return;
    scene._attractLeaving = true;
    var game = scene.game;
    restoreBorrowed(game);
    setTimeout(function () {
        game.scene.stop(sceneKey);
        game.scene.start("PhaserTitleScene", { fromAttract: true });
    }, 50);
}

// Demo -> hi score screen. Still inside the loop, so the borrowed state stays
// borrowed (it is handed back when the loop reaches the title).
export function finishDemo(scene) {
    if (scene._attractLeaving) return;
    scene._attractLeaving = true;
    var game = scene.game;
    try { game.sound.stopAll(); } catch (e) {}
    scene.cameras.main.fade(500, 0, 0, 0, false, function (cam, progress) {
        if (progress < 1) return;
        setTimeout(function () {
            game.scene.stop("PhaserGameScene");
            game.scene.start("PhaserAttractScoresScene");
        }, 0);
    });
}

// Any player input during the loop. Returns true if something was pressed.
function anyGamepadInput() {
    var gp = pollGamepads();
    return !!(gp.sp || gp.enter || gp.editor || gp.left || gp.right || gp.up || gp.down);
}

// Hooks a loop scene's "press anything" exit.
export function bindAttractExit(scene, sceneKey) {
    var exit = function () { returnToTitle(scene, sceneKey); };
    scene.input.on("pointerdown", exit);
    if (scene.input.keyboard) scene.input.keyboard.on("keydown", exit);
    // Gamepad: polled from the scene's update via pollAttractExit
    scene._attractExitKey = sceneKey;
}

export function pollAttractExit(scene) {
    if (scene._attractLeaving) return;
    if (anyGamepadInput()) returnToTitle(scene, scene._attractExitKey);
}

// ---------------------------------------------------------------------------
// Overlay shared by the demo and the score screen
// ---------------------------------------------------------------------------

export function addPressStart(scene, y) {
    var sprite;
    if (scene.textures.exists("custom_titleStartText")) {
        sprite = scene.add.sprite(GCX, y, "custom_titleStartText");
    } else {
        sprite = scene.add.sprite(GCX, y, "game_ui", "titleStartText.gif");
    }
    sprite.setOrigin(0.5);
    sprite.setDepth(1001);
    scene.tweens.add({
        targets: sprite,
        alpha: 0,
        duration: 300,
        delay: 400,
        yoyo: true,
        repeat: -1,
        hold: 800,
    });
    return sprite;
}

export function addDemoBanner(scene) {
    // Bottom strip, below the ship, for the start prompt; the DEMO PLAY tag
    // sits under the HUD and the boss timer.
    var band = scene.add.rectangle(GCX, GH - 12, GW, 24, 0x000000, 0.6);
    band.setDepth(1000);
    var label = scene.add.text(GCX, 88, "DEMO PLAY", {
        fontFamily: "Arial",
        fontSize: "14px",
        fontStyle: "bold",
        color: "#ffe066",
        stroke: "#000000",
        strokeThickness: 3,
    });
    label.setOrigin(0.5);
    label.setDepth(1001);
    scene.tweens.add({ targets: label, alpha: 0.35, duration: 600, yoyo: true, repeat: -1 });
    addPressStart(scene, GH - 12);
    return { band: band, label: label };
}

// ---------------------------------------------------------------------------
// Demo pilot
// ---------------------------------------------------------------------------

// Sets up the demo on a freshly created PhaserGameScene.
export function setupDemo(scene) {
    scene.demoMode = true;
    scene._attractLeaving = false;
    scene._demoTargetX = scene.playerSprite ? scene.playerSprite.x : GCX;
    scene._demoWander = 0;
    addDemoBanner(scene);
    bindAttractExit(scene, "PhaserGameScene");
    scene.time.delayedCall(attractTimings().demo, function () { finishDemo(scene); });
}

function threatCost(x, px, py, list, lookAhead) {
    var cost = 0;
    for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!b || !b.active) continue;
        var rotX = b.getData("rotX") || 0;
        var rotY = b.getData("rotY") || 1;
        var spd = b.getData("speed") || 1;
        // Where the shot will be when it reaches the player's row (or after
        // lookAhead ticks, whichever comes first).
        var dy = py - b.y;
        if (dy < -24) continue;           // already past us
        var ticks = rotY * spd > 0.05 ? Math.min(dy / (rotY * spd), lookAhead) : lookAhead;
        if (ticks < 0) ticks = 0;
        var fx = b.x + rotX * spd * ticks;
        var fy = b.y + rotY * spd * ticks;
        if (Math.abs(fy - py) > 90) continue;
        var reach = 18 + (b.width || 8) / 2;
        var d = Math.abs(fx - x);
        if (d < reach) cost += (reach - d) * (dy < 80 ? 40 : 12);
    }
    return cost;
}

function bodyCost(x, py, enemies) {
    var cost = 0;
    for (var i = 0; i < enemies.length; i++) {
        var e = enemies[i];
        if (!e || !e.active) continue;
        if (e.getData("type") === "boss") continue;
        if (e.y < py - 140 || e.y > py + 30) continue;
        var reach = 14 + (e.width || 24) / 2;
        var d = Math.abs(e.x - x);
        if (d < reach) cost += (reach - d) * 30;
    }
    return cost;
}

function pickAimX(scene, px) {
    // Grab a power-up if one is falling near us.
    var items = scene.items || [];
    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it && it.active && it.y > 60 && it.y < scene.playerSprite.y) return it.x;
    }
    // Otherwise line up under the nearest live target (lowest on screen).
    var best = null;
    var enemies = scene.enemies || [];
    for (var j = 0; j < enemies.length; j++) {
        var e = enemies[j];
        if (!e || !e.active || e.y < 30 || e.y > scene.playerSprite.y - 30) continue;
        if (!best || e.y > best.y) best = e;
    }
    if (best) return best.x;
    // Nothing to shoot: drift across the screen so the demo looks alive.
    scene._demoWander += 0.01;
    return GCX + Math.sin(scene._demoWander) * (GW * 0.3);
}

// One logical tick of the demo pilot (replaces keyboard/touch input).
export function updateDemoPilot(scene) {
    if (!scene.gameStarted || scene.playerDead || scene.theWorldFlg) return;
    var ps = scene.playerSprite;
    if (!ps) return;
    var px = ps.x;
    var py = ps.y;
    var aimX = pickAimX(scene, px);
    var half = scene.playerHitAreaHalfWidth || 16;

    var bestX = px;
    var bestCost = Infinity;
    for (var x = half; x <= GW - half; x += 6) {
        var cost = threatCost(x, px, py, scene.enemyBullets || [], 50) +
            bodyCost(x, py, scene.enemies || []);
        cost += Math.abs(x - aimX) * 0.6;   // want to be lined up
        cost += Math.abs(x - px) * 0.25;    // but not to fly across for nothing
        if (cost < bestCost) {
            bestCost = cost;
            bestX = x;
        }
    }

    // Move like a player on the stick: a few pixels a tick toward the target.
    var maxStep = 3.2;
    var target = scene.playerUnitX + Math.max(-maxStep, Math.min(maxStep, bestX - scene.playerUnitX));
    scene.playerUnitX = Math.max(half, Math.min(GW - half, target));
    // The sprite eases toward playerUnitX on its own (0.09/tick); in the demo
    // the pilot needs a quicker response to dodge, so pull it closer.
    ps.x += 0.12 * (scene.playerUnitX - ps.x);

    // Use the SP when it is full and there is something worth hitting.
    if (scene.spGauge >= 100 && !scene.spFired) {
        var live = 0;
        var enemies = scene.enemies || [];
        for (var i = 0; i < enemies.length; i++) if (enemies[i] && enemies[i].active) live++;
        if (scene.bossActive || live >= 4) scene.onSpFire();
    }
}
