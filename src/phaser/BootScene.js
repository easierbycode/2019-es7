import { RESOURCE_PATHS, GAME_DIMENSIONS } from "../constants.js";
import { gameState } from "../gameState.js";
import { globals } from "../globals.js";
import { clampStageId } from "./stages.js";
import { isPlaying2019 } from "./shareLinks.js";
import { paintGoldLettering } from "./uiLettering.js";

var EDITOR_PLAY_RECIPE_KEY = "__editorPhaserRecipe__";
var EDITOR_PLAY_STAGE_KEY = "__editorPhaserStageId__";
var FIREBASE_LEVELS_PATH = "levels";

function readLevelParam() {
    if (typeof window === "undefined") {
        return null;
    }
    try {
        var name = new URLSearchParams(window.location.search).get("level");
        return name ? name.replace(/[.#$/\[\]]/g, "_").trim() : null;
    } catch (e) {
        return null;
    }
}

// The store apps (iOS and Android, both built with Cordova) play only the
// music and sounds they ship with. A cloud level's customAudioURLs and
// dezaemonBgm can point at any track, so an edit to the record would change
// what the published app plays without an app update, and could put music
// in it that the store listing has no rights to. The web, Electron and
// editor builds keep reading them.
function cloudSoundsAllowed() {
    return !(typeof window !== "undefined" && window.cordova);
}

function readStageParam() {
    if (typeof window === "undefined") {
        return null;
    }
    try {
        return new URLSearchParams(window.location.search).get("stage");
    } catch (e) {
        return null;
    }
}

function readBossRushParam() {
    if (typeof window === "undefined") {
        return false;
    }
    try {
        return new URLSearchParams(window.location.search).get("bossRush") === "1";
    } catch (e) {
        return false;
    }
}

function fetchFirebaseLevel(levelName) {
    // Offline build mode: tools/build-level embeds the full level record on
    // window.__OFFLINE_LEVEL__ (with atlas overrides pre-baked into
    // game_asset.png/.json) so there is no network dependency at runtime.
    if (typeof window !== "undefined" && window.__OFFLINE_LEVEL__) {
        return Promise.resolve(window.__OFFLINE_LEVEL__);
    }

    if (typeof firebase === "undefined" || !firebase.database) {
        return Promise.reject(new Error("Firebase not available"));
    }

    var db;
    if (firebase.apps && firebase.apps.length > 0) {
        db = firebase.database();
    } else if (window.firebaseConfig || window.__FIREBASE_CONFIG__) {
        firebase.initializeApp(window.firebaseConfig || window.__FIREBASE_CONFIG__);
        db = firebase.database();
    } else {
        return Promise.reject(new Error("No Firebase config"));
    }

    return db.ref(FIREBASE_LEVELS_PATH + "/" + levelName).once("value").then(function (snapshot) {
        var data = snapshot.val();
        if (!data || !data.enemylist) {
            return Promise.reject(new Error("Level \"" + levelName + "\" not found"));
        }
        return data;
    });
}

function parseStageId(value) {
    return clampStageId(value);
}

function readEditorPlayRequest() {
    if (typeof window === "undefined") {
        return null;
    }

    var params;
    try {
        params = new URLSearchParams(window.location.search);
    } catch (error) {
        return null;
    }

    if (params.get("editorPlay") !== "1") {
        return null;
    }

    var recipeText = null;
    try {
        recipeText = localStorage.getItem(EDITOR_PLAY_RECIPE_KEY);
    } catch (error) {}

    if (!recipeText) {
        return null;
    }

    try {
        return {
            recipe: JSON.parse(recipeText),
            stageId: parseStageId(
                params.get("stage")
                || localStorage.getItem(EDITOR_PLAY_STAGE_KEY)
                || 0
            ),
        };
    } catch (error) {
        return null;
    }
}

var CUSTOM_AUDIO_DB_NAME = "editorCustomAudio";
var CUSTOM_AUDIO_STORE = "customAudio";

function openCustomAudioDB() {
    if (typeof indexedDB === "undefined") {
        return Promise.reject(new Error("IndexedDB not available"));
    }
    return new Promise(function (resolve, reject) {
        var req = indexedDB.open(CUSTOM_AUDIO_DB_NAME, 1);
        req.onupgradeneeded = function (e) {
            var db = e.target.result;
            if (!db.objectStoreNames.contains(CUSTOM_AUDIO_STORE)) {
                db.createObjectStore(CUSTOM_AUDIO_STORE);
            }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function (e) { reject(e.target.error); };
    });
}

function getAllCustomAudioEntries() {
    return openCustomAudioDB().then(function (db) {
        return new Promise(function (resolve, reject) {
            var tx = db.transaction(CUSTOM_AUDIO_STORE, "readonly");
            var store = tx.objectStore(CUSTOM_AUDIO_STORE);
            var entries = {};
            var cursorReq = store.openCursor();
            cursorReq.onsuccess = function (e) {
                var cursor = e.target.result;
                if (cursor) {
                    entries[cursor.key] = cursor.value;
                    cursor.continue();
                } else {
                    resolve(entries);
                }
            };
            cursorReq.onerror = function (e) { reject(e.target.error); };
        });
    });
}

// The level editor keeps its working atlas — stock frames plus anything added
// by a sprite upload or a Dezaemon import — in this IndexedDB bridge, rewritten
// on every atlas change. "Play" hands over a recipe through localStorage but no
// art, so without reading this the runtime only has the on-disk game_asset and
// every imported deza*.gif resolves to game_asset's frame 0 (the player), which
// is why an imported save used to play as an army of G clones.
// Records are keyed per atlas ("atlas:game_asset", "atlas:game_ui"), so which
// atlas the editor happens to have open does not decide what the game gets.
var EDITOR_BRIDGE_DB_NAME = "editorViewerBridge";
var EDITOR_BRIDGE_STORE = "assets";
var EDITOR_BRIDGE_GAME_ASSET_KEY = "atlas:game_asset";

function readEditorAtlasBridge() {
    if (typeof indexedDB === "undefined") {
        return Promise.resolve(null);
    }
    return new Promise(function (resolve) {
        var req;
        try {
            // Open without a version so an existing bridge is read at whatever
            // version the editor made it.
            req = indexedDB.open(EDITOR_BRIDGE_DB_NAME);
        } catch (error) {
            resolve(null);
            return;
        }
        // Opening a database that does not exist creates it. If that happens
        // here — the editor has never run in this browser — the empty v1 we
        // just made would stop the editor's own `open(name, 1)` from ever
        // firing onupgradeneeded, so it could never create the store and the
        // bridge would be dead for good. Throw our accidental creation away.
        var created = false;
        req.onupgradeneeded = function () { created = true; };
        req.onerror = function () { resolve(null); };
        req.onsuccess = function (e) {
            var db = e.target.result;
            if (created || !db.objectStoreNames.contains(EDITOR_BRIDGE_STORE)) {
                try {
                    db.close();
                    if (created) indexedDB.deleteDatabase(EDITOR_BRIDGE_DB_NAME);
                } catch (error) {}
                resolve(null);
                return;
            }
            try {
                var tx = db.transaction(EDITOR_BRIDGE_STORE, "readonly");
                var recordReq = tx.objectStore(EDITOR_BRIDGE_STORE).get(EDITOR_BRIDGE_GAME_ASSET_KEY);
                tx.oncomplete = function () {
                    var record = recordReq.result;
                    if (!record || !record.frames || !record.blob) {
                        resolve(null);
                        return;
                    }
                    resolve({ frames: record.frames, blob: record.blob });
                };
                tx.onerror = function () { resolve(null); };
            } catch (error) {
                resolve(null);
            }
        };
    });
}

function blobToImage(blob) {
    return new Promise(function (resolve) {
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
    });
}

// Stack `image` under the loaded game_asset texture and rebuild the frame map so
// both sets resolve from one texture. Incoming frames win on a name collision —
// they are the customization — and .gif/.png spellings of the same name are
// treated as the same frame, since the editor and Firebase disagree on suffix.
//
// Merging rather than replacing matters: the incoming atlas may be missing
// frames the runtime needs (player00.gif and friends), and those keep resolving
// from the local copy instead of disappearing.
function mergeAtlasIntoGameAsset(scene, image, frames) {
    var localAtlas = scene.textures.get("game_asset");
    var localSource = localAtlas && localAtlas.source && localAtlas.source[0] ? localAtlas.source[0].image : null;
    var localFrames = localAtlas ? localAtlas.frames : {};
    if (!localSource) {
        return false;
    }

    var localW = localSource.width;
    var localH = localSource.height;
    var mergedCanvas = document.createElement("canvas");
    mergedCanvas.width = Math.max(localW, image.width);
    mergedCanvas.height = localH + image.height;
    var mctx = mergedCanvas.getContext("2d");
    mctx.drawImage(localSource, 0, 0);
    mctx.drawImage(image, 0, localH);

    var mergedFrameMap = {};
    for (var lk in localFrames) {
        if (lk === "__BASE") continue;
        var lf = localFrames[lk];
        if (lf && lf.cutX !== undefined) {
            mergedFrameMap[lk] = { frame: { x: lf.cutX, y: lf.cutY, w: lf.cutWidth, h: lf.cutHeight } };
        }
    }
    for (var fname in frames) {
        var decodedName = fname.replace(/․/g, ".");
        var fd = frames[fname];
        if (!fd || !fd.frame) continue;
        var frameData = { frame: { x: fd.frame.x, y: fd.frame.y + localH, w: fd.frame.w, h: fd.frame.h } };
        mergedFrameMap[decodedName] = frameData;
        var altName = null;
        if (decodedName.endsWith(".png")) {
            altName = decodedName.slice(0, -4) + ".gif";
        } else if (decodedName.endsWith(".gif")) {
            altName = decodedName.slice(0, -4) + ".png";
        }
        if (altName && mergedFrameMap[altName]) {
            mergedFrameMap[altName] = frameData;
        }
    }

    scene.textures.remove("game_asset");
    scene.textures.addAtlas("game_asset", mergedCanvas, { frames: mergedFrameMap });
    return true;
}

// A ship drawn on a sheet that lives elsewhere (playerData.sheet: { url,
// frameWidth, frameHeight }) is read from there in place rather than copied
// into the level's atlas: its cells, left to right and top to bottom, are laid
// over the names in playerData.texture. foo flies Daniel's female Cyber-Liberty
// this way, from easierbycode.com/assets/spritesheets/cyber-liberty.png. A
// sheet that does not load leaves the atlas's own frames of those names.
// Calls done() either way.
function mergePlayerSheet(scene, playerData, done) {
    var sheet = playerData && playerData.sheet;
    var names = playerData && Array.isArray(playerData.texture) ? playerData.texture : [];
    if (!sheet || typeof sheet.url !== "string" || !/^https:\/\//.test(sheet.url) || !names.length) {
        done();
        return;
    }
    var img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
        try {
            var fw = sheet.frameWidth > 0 ? sheet.frameWidth : img.height;
            var fh = sheet.frameHeight > 0 ? sheet.frameHeight : img.height;
            var cols = Math.max(1, Math.floor(img.width / fw));
            var rows = Math.max(1, Math.floor(img.height / fh));
            var frames = {};
            for (var i = 0; i < names.length && i < cols * rows; i++) {
                frames[names[i]] = { frame: { x: (i % cols) * fw, y: Math.floor(i / cols) * fh, w: fw, h: fh } };
            }
            mergeAtlasIntoGameAsset(scene, img, frames);
        } catch (sheetErr) {
            console.warn("Failed to merge player sheet:", sheetErr);
        }
        done();
    };
    img.onerror = function () {
        console.warn("Player sheet failed to load, using the atlas's ship: " + sheet.url);
        done();
    };
    img.src = sheet.url;
}

// One stage out of a cloud level's `stages` map, in the shape GameScene and
// dezaemon-runtime read: the wave grid, the per-wave scroll rows that keep an
// imported stage's pacing (only meaningful with one entry per wave), and the
// tile grid that replaces the stock backdrop.
function cloudStageRecord(src) {
    if (!src || !Array.isArray(src.enemylist) || !src.enemylist.length) {
        return null;
    }
    var stage = { enemylist: src.enemylist };
    if (Array.isArray(src.waveRows) && src.waveRows.length === src.enemylist.length) {
        stage.waveRows = src.waveRows;
        if (Number.isFinite(src.waveInterval) && src.waveInterval > 0) {
            stage.waveInterval = src.waveInterval;
        }
    }
    if (src.background) {
        stage.background = src.background;
    }
    if (src.items) {
        stage.items = src.items;
    }
    return stage;
}

function primeGameStateForStage(recipe, stageId) {
    if (recipe && recipe.playerData) {
        gameState.spDamage = recipe.playerData.spDamage;
        gameState.playerMaxHp = recipe.playerData.maxHp;
        gameState.playerHp = recipe.playerData.maxHp;
        gameState.shootMode = recipe.playerData.defaultShootName;
        gameState.shootSpeed = recipe.playerData.defaultShootSpeed;
    }

    gameState.combo = 0;
    gameState.maxCombo = 0;
    gameState.score = 0;
    gameState.spgage = 0;
    gameState.stageId = parseStageId(stageId);
    gameState.continueCnt = 0;
    gameState.akebonoCnt = 0;
    gameState.shortFlg = false;
}

export class BootScene extends Phaser.Scene {
    constructor() {
        super({ key: "BootScene" });
    }

    preload() {
        var cx = GAME_DIMENSIONS.CENTER_X;
        var cy = GAME_DIMENSIONS.CENTER_Y;

        this.loadingBg = null;
        this.loadingG = null;
        this.loadingFrameIndex = 0;

        var self = this;

        function ensureLoadingPreview() {
            if (self.loadingBg || !self.textures.exists("loading_bg") || !self.textures.exists("loading0")) {
                return;
            }

            self.loadingBg = self.add.image(cx, cy, "loading_bg");
            self.loadingBg.setAlpha(0.09);

            self.loadingG = self.add.image(cx, cy, "loading0");

            self.time.addEvent({
                delay: 120,
                loop: true,
                callback: function () {
                    if (!self.loadingG) {
                        return;
                    }

                    self.loadingFrameIndex = (self.loadingFrameIndex + 1) % 3;
                    self.loadingG.setTexture("loading" + String(self.loadingFrameIndex));

                    if (self.loadingBg) {
                        self.loadingBg.flipX = !self.loadingBg.flipX;
                    }
                },
            });
        }

        // Track failed audio files for retry
        var failedAudioFiles = [];

        // Auto-hide audio load errors after 6.7s
        // Phaser may render "ERR:" text on canvas or add DOM elements
        this.load.on("loaderror", function (file) {
            // The custom-bgm manifest is optional (only present in production
            // builds where scripts/download-custom-bgm.js has run). A 404 here
            // is expected on dev servers and should not be reported.
            if (file.key === "custom-bgm-manifest") {
                return;
            }
            console.warn("Load error:", file.key, file.src);
            if (file.type === "audio") {
                failedAudioFiles.push({ key: file.key, src: file.src || file.url });
            }
            setTimeout(function () {
                // Remove any Phaser-created text objects showing errors
                if (self.children && self.children.list) {
                    var children = self.children.list.slice();
                    for (var e = 0; e < children.length; e++) {
                        var child = children[e];
                        if (child && child.type === "Text" && child.text && child.text.indexOf("ERR:") !== -1) {
                            child.destroy();
                        }
                    }
                }
            }, 6700);
        });

        this.load.on("filecomplete-image-loading_bg", ensureLoadingPreview);
        this.load.on("filecomplete-image-loading0", ensureLoadingPreview);

        this.load.on("loaderror", function (file) {
            // Optional custom-bgm manifest — see note above.
            if (file.key === "custom-bgm-manifest") {
                return;
            }
            console.error("LOAD ERROR:", file.key, file.type, file.src || file.url);
            // Show visible error on screen for Cordova debugging
            var el = document.getElementById("loadError");
            if (!el) {
                el = document.createElement("div");
                el.id = "loadError";
                el.style.cssText = "position:fixed;top:0;left:0;right:0;background:red;color:white;font:12px monospace;padding:4px;z-index:9999;max-height:30vh;overflow:auto;";
                document.body.appendChild(el);
            }
            el.textContent += "ERR: " + file.key + " (" + file.type + ") " + (file.src || file.url || "") + "\n";
        });

        this.load.on("complete", function () {
            if (self.loadingG) {
                self.loadingG.destroy();
                self.loadingG = null;
            }
            if (self.loadingBg) {
                self.loadingBg.destroy();
                self.loadingBg = null;
            }

            // Retry failed audio files — on iOS the AudioContext may have been
            // suspended during the first load attempt.  By the time "complete"
            // fires, user interaction has likely unlocked it.
            if (failedAudioFiles.length > 0) {
                console.log("Retrying " + failedAudioFiles.length + " failed audio file(s)…");

                // Ensure the AudioContext is running before retrying
                var actx = window.__phaserAudioContext;
                if (actx && (actx.state === "suspended" || actx.state === "interrupted")) {
                    actx.resume().catch(function () {});
                }

                var retryFiles = failedAudioFiles.splice(0);
                for (var r = 0; r < retryFiles.length; r++) {
                    self.load.audio(retryFiles[r].key, retryFiles[r].src);
                }
                self.load.start();
            }

            // Auto-hide the #loadError div after 6.7s
            var loadErrorEl = document.getElementById("loadError");
            if (loadErrorEl) {
                setTimeout(function () {
                    loadErrorEl.style.display = "none";
                }, 6700);
            }

            // Debug: log atlas texture status
            var atlasKeys = ["title_ui", "game_ui", "game_asset"];
            for (var a = 0; a < atlasKeys.length; a++) {
                var k = atlasKeys[a];
                var tex = self.textures.exists(k) ? self.textures.get(k) : null;
                if (tex) {
                    var src = tex.source && tex.source[0];
                    console.log("ATLAS " + k + ": frames=" + tex.getFrameNames().length +
                        " img=" + (src && src.image ? src.image.width + "x" + src.image.height : "none") +
                        " src=" + (src && src.image ? src.image.src : "none"));
                } else {
                    console.warn("ATLAS " + k + ": NOT FOUND in textures");
                }
            }
        });

        // Use editor-repacked atlas files (_ prefix) when available, otherwise originals
        var ea = window.__editorAtlases || {};
        this.load.atlas("title_ui",
            ea.title_ui ? "assets/img/_title_ui.png" : "assets/img/title_ui.png",
            ea.title_ui ? "assets/_title_ui.json" : "assets/title_ui.json");
        this.load.atlas("game_ui",
            ea.game_ui ? "assets/img/_game_ui.png" : "assets/img/game_ui.png",
            ea.game_ui ? "assets/_game_ui.json" : "assets/game_ui.json");
        this.load.atlas("game_asset",
            ea.game_asset ? "assets/img/_game_asset.png" : "assets/img/game_asset.png",
            ea.game_asset ? "assets/_game_asset.json" : "assets/game_asset.json");

        this.load.json("recipe", "assets/game.json");
        // Optional manifest produced by scripts/download-custom-bgm.js. Maps each
        // customAudioURL key to its on-disk filename so duplicate URLs share a
        // single mp3. Missing on dev servers — the loaderror handler ignores it.
        this.load.json("custom-bgm-manifest", "assets/custom-bgm/manifest.json");

        this.load.image("title_bg", "assets/img/title_bg.jpg");
        // Original per-stage backgrounds
        for (var i = 0; i < 5; i++) {
            this.load.image("stage_loop" + i, "assets/img/stage/stage_loop" + i + ".png");
            this.load.image("stage_end" + i, "assets/img/stage/stage_end" + i + ".png");
        }
        // Custom-enemy backgrounds — a level-editor game or a Dezaemon 2 import
        // flies through space, not through the original game's stages. Every
        // stage gets the same starfield, with the corridor over it as a faster
        // parallax layer (GameScene), which is how evil-invaders-phaser4 draws
        // it. The end-of-stage band is the starfield again so the boss scrolls
        // in without a seam.
        for (var i = 0; i < 5; i++) {
            this.load.image("stage_loop_c" + i, "assets/img/stage/space_stars.png");
            this.load.image("stage_end_c" + i, "assets/img/stage/space_stars.png");
        }
        this.load.image("stage_over_c", "assets/img/stage/space_corridor.png");

        this.load.image("loading_bg", "assets/img/loading/loading_bg.png");
        this.load.image("loading0", "assets/img/loading/loading0.gif");
        this.load.image("loading1", "assets/img/loading/loading1.gif");
        this.load.image("loading2", "assets/img/loading/loading2.gif");

        if (!gameState.lowModeFlg) {
            var soundKeys = Object.keys(RESOURCE_PATHS);
            for (var s = 0; s < soundKeys.length; s++) {
                var key = soundKeys[s];
                var path = RESOURCE_PATHS[key];
                if (path.indexOf(".mp3") > 0) {
                    this.load.audio(key, path);
                }
            }
        }
    }

    create() {
        var self = this;

        // Card lettering in the Evil Invaders gold (uiLettering.js), before
        // any scene draws it, whichever way the boot goes on from here. The
        // 2019 game keeps its stock orange.
        if (!isPlaying2019()) {
            paintGoldLettering(this);
        }

        // Editor play requests use localStorage recipe, skip Firebase
        var editorPlay = readEditorPlayRequest();
        if (editorPlay) {
            // ...but the recipe carries texture *names* only, so pull the
            // editor's working atlas across before anything draws. Any failure
            // here is non-fatal: boot with the on-disk art rather than not at all.
            readEditorAtlasBridge().then(function (bridge) {
                if (!bridge) {
                    return null;
                }
                return blobToImage(bridge.blob).then(function (img) {
                    if (!img) return null;
                    return mergeAtlasIntoGameAsset(self, img, bridge.frames);
                });
            }).catch(function (err) {
                console.warn("Editor atlas bridge unavailable, using on-disk art:", err);
            }).then(function () {
                self._finishBoot();
            });
            return;
        }

        var explicitLevel = readLevelParam();
        var levelName = explicitLevel || "foo";
        this._loadFirebaseLevel(levelName, !explicitLevel);
    }

    _loadFirebaseLevel(levelName, showTitle) {
        var self = this;
        var game = this.game;
        var stageParam = readStageParam();

        fetchFirebaseLevel(levelName).then(function (data) {
            var baseRecipe = self.cache.json.get("recipe") || {};
            var localEnemyData = baseRecipe.enemyData ? JSON.parse(JSON.stringify(baseRecipe.enemyData)) : {};
            var stageKey = data.stageKey || "stage0";
            // Everything the editor saved about this stage, not just its waves:
            // the scroll row each wave came from (its pacing) and the tile grid
            // of its scenery. Rebuilding the record from enemylist alone left a
            // Dezaemon import playing evenly-spaced waves over the stock
            // backdrop, with none of the scenery it was imported with.
            var loadedStage = { enemylist: data.enemylist };
            if (data.background) loadedStage.background = data.background;
            if (data.waveRows) {
                loadedStage.waveRows = data.waveRows;
                loadedStage.waveInterval = data.waveInterval;
            }
            baseRecipe[stageKey] = loadedStage;
            // A newer record carries every other stage of the game under
            // `stages`, so ?stage=3 plays stage 3's own enemies and scenery
            // instead of silently falling through to the stock game's third
            // stage. Records written before that only have the flat fields
            // above, and keep working unchanged.
            if (data.stages && typeof data.stages === "object") {
                for (var sKey in data.stages) {
                    if (!/^stage\d+$/.test(sKey)) continue;
                    var sRec = cloudStageRecord(data.stages[sKey]);
                    if (sRec) baseRecipe[sKey] = sRec;
                }
            }
            if (data.backgroundCells) baseRecipe.backgroundCells = data.backgroundCells;
            // A Dezaemon import's soundtrack: dezaemon-runtime.js sequences it
            // straight out of the recipe, and no other boot path supplies music
            // for such a level, so without this the cloud copy is silent.
            if (data.dezaemonBgm && cloudSoundsAllowed()) baseRecipe.dezaemonBgm = data.dezaemonBgm;

            function finishLevelLoad() {
                if (data.enemyData) {
                    // Merge Firebase enemy data, but keep local textures when Firebase
                    // textures don't exist in the loaded atlas (cross-game level support)
                    var merged = JSON.parse(JSON.stringify(data.enemyData));
                    try {
                        var atlas = self.textures.get("game_asset");
                        var atlasFrames = atlas && atlas.frames ? atlas.frames : null;
                        if (atlasFrames) {
                            for (var ek in merged) {
                                var fbTextures = merged[ek] && merged[ek].texture ? merged[ek].texture : [];
                                if (fbTextures.length > 0 && !atlasFrames[fbTextures[0]]) {
                                    var localEnemy = localEnemyData[ek];
                                    if (localEnemy && localEnemy.texture && localEnemy.texture.length > 0) {
                                        merged[ek].texture = localEnemy.texture;
                                    }
                                    var projKey = merged[ek].projectileData ? "projectileData" : (merged[ek].bulletData ? "bulletData" : null);
                                    var localProjKey = localEnemy ? (localEnemy.projectileData ? "projectileData" : (localEnemy.bulletData ? "bulletData" : null)) : null;
                                    if (projKey && localProjKey && merged[ek][projKey] && merged[ek][projKey].texture) {
                                        var fbProjTex = merged[ek][projKey].texture;
                                        if (fbProjTex.length > 0 && !atlasFrames[fbProjTex[0]] && localEnemy[localProjKey] && localEnemy[localProjKey].texture) {
                                            merged[ek][projKey].texture = localEnemy[localProjKey].texture;
                                        }
                                    }
                                }
                            }
                        }
                    } catch (texErr) {
                        console.warn("Texture resolution failed, using Firebase enemy data as-is:", texErr);
                    }
                    baseRecipe.enemyData = merged;
                }

                if (data.bossData) {
                    // Merge Firebase boss data, keeping local anim textures when
                    // Firebase textures don't exist in the loaded atlas
                    var mergedBoss = JSON.parse(JSON.stringify(data.bossData));
                    var localBossData = baseRecipe.bossData ? JSON.parse(JSON.stringify(baseRecipe.bossData)) : {};
                    try {
                        var bossAtlas = self.textures.get("game_asset");
                        var bossAtlasFrames = bossAtlas && bossAtlas.frames ? bossAtlas.frames : null;
                        if (bossAtlasFrames) {
                            for (var bk in mergedBoss) {
                                var fb = mergedBoss[bk];
                                var lb = localBossData[bk];
                                if (fb && fb.anim) {
                                    for (var ak in fb.anim) {
                                        if (ak.startsWith('_')) continue;
                                        var fbAnim = fb.anim[ak];
                                        if (Array.isArray(fbAnim) && fbAnim.length > 0 && !bossAtlasFrames[fbAnim[0]]) {
                                            if (lb && lb.anim && lb.anim[ak]) {
                                                fb.anim[ak] = lb.anim[ak];
                                            }
                                        }
                                    }
                                }
                                if (fb && fb.bulletData && fb.bulletData.texture) {
                                    var fbBulletTex = fb.bulletData.texture;
                                    if (fbBulletTex.length > 0 && !bossAtlasFrames[fbBulletTex[0]]) {
                                        if (lb && lb.bulletData && lb.bulletData.texture) {
                                            fb.bulletData.texture = lb.bulletData.texture;
                                        }
                                    }
                                }
                            }
                        }
                    } catch (bossTexErr) {
                        console.warn("Boss texture resolution failed, using Firebase boss data as-is:", bossTexErr);
                    }
                    baseRecipe.bossData = mergedBoss;
                }

                if (data.storyData) {
                    baseRecipe.storyData = data.storyData;
                }

                if (data.playerData && typeof data.playerData === "object") {
                    // Merge Firebase playerData, keeping local textures when Firebase
                    // textures don't exist in the loaded atlas (cross-game level support)
                    var mergedPlayer = Object.assign(
                        baseRecipe.playerData ? JSON.parse(JSON.stringify(baseRecipe.playerData)) : {},
                        JSON.parse(JSON.stringify(data.playerData))
                    );
                    try {
                        var playerAtlas = self.textures.get("game_asset");
                        var playerAtlasFrames = playerAtlas && playerAtlas.frames ? playerAtlas.frames : null;
                        if (playerAtlasFrames) {
                            var shootKeys = ["shootNormal", "shootBig", "shoot3way"];
                            for (var sk = 0; sk < shootKeys.length; sk++) {
                                var shootEntry = mergedPlayer[shootKeys[sk]];
                                var localShoot = baseRecipe.playerData && baseRecipe.playerData[shootKeys[sk]];
                                if (shootEntry && shootEntry.texture && shootEntry.texture.length > 0 && !playerAtlasFrames[shootEntry.texture[0]]) {
                                    if (localShoot && localShoot.texture && localShoot.texture.length > 0) {
                                        shootEntry.texture = localShoot.texture;
                                    }
                                }
                            }
                        }
                    } catch (playerTexErr) {
                        console.warn("Player texture resolution failed, using Firebase playerData as-is:", playerTexErr);
                    }
                    baseRecipe.playerData = mergedPlayer;
                }

                // Replace title_bg texture if Firebase provides a custom one
                if (data.titleBgDataURL) {
                    var titleImg = new Image();
                    titleImg.onload = function () {
                        try {
                            self.textures.remove("title_bg");
                            self.textures.addImage("title_bg", titleImg);
                        } catch (e) {
                            console.warn("Failed to load custom title_bg:", e);
                        }
                    };
                    titleImg.src = data.titleBgDataURL;
                }

                // Replace logo if Firebase provides a custom one
                if (data.logoDataURL) {
                    var logoImg = new Image();
                    logoImg.onload = function () {
                        try {
                            self.textures.addImage("custom_logo", logoImg);
                        } catch (e) {
                            console.warn("Failed to load custom logo:", e);
                        }
                    };
                    logoImg.src = data.logoDataURL;
                }

                // Replace subTitle if Firebase provides a custom one
                if (data.subTitleDataURL) {
                    var subTitleImg = new Image();
                    subTitleImg.onload = function () {
                        try {
                            self.textures.addImage("custom_subTitle", subTitleImg);
                        } catch (e) {
                            console.warn("Failed to load custom subTitle:", e);
                        }
                    };
                    subTitleImg.src = data.subTitleDataURL;
                }

                // Replace titleStartText if Firebase provides a custom one
                if (data.titleStartTextDataURL) {
                    var startTextImg = new Image();
                    startTextImg.onload = function () {
                        try {
                            self.textures.addImage("custom_titleStartText", startTextImg);
                        } catch (e) {
                            console.warn("Failed to load custom titleStartText:", e);
                        }
                    };
                    startTextImg.src = data.titleStartTextDataURL;
                }

                gameState._phaserRecipe = baseRecipe;
                gameState.hasCustomEnemies = !!data.enemyData;

                var stageId = stageParam != null
                    ? parseStageId(stageParam)
                    : parseStageId(stageKey.replace("stage", ""));
                primeGameStateForStage(baseRecipe, stageId);
                if (readBossRushParam()) {
                    gameState.shortFlg = true;
                }

                // Load audio URL overrides from Firebase level data
                // Prefer locally downloaded copies (assets/custom-bgm/) over remote URLs.
                // The build-time manifest maps each key to a (possibly shared) filename
                // so multiple keys pointing at the same URL reuse one on-disk mp3.
                if (data.customAudioURLs && typeof data.customAudioURLs === "object" && cloudSoundsAllowed()) {
                    gameState.bgmSourceURLs = {};
                    var urlKeys = Object.keys(data.customAudioURLs);
                    var baseUrl = (document.getElementById("baseUrl") ? document.getElementById("baseUrl").textContent.trim() : "./");
                    var bgmManifest = self.cache.json.exists("custom-bgm-manifest")
                        ? (self.cache.json.get("custom-bgm-manifest") || {})
                        : {};
                    for (var ui = 0; ui < urlKeys.length; ui++) {
                        var uKey = urlKeys[ui];
                        var uUrl = data.customAudioURLs[uKey];
                        if (uUrl && typeof uUrl === "string") {
                            // Manifest filename wins (deduped); fall back to legacy <key>.mp3
                            var localFilename = bgmManifest[uKey] || (uKey + ".mp3");
                            var localPath = baseUrl + "assets/custom-bgm/" + localFilename;
                            gameState.bgmSourceURLs[uKey] = uUrl;
                            gameState.customBgmKeys = gameState.customBgmKeys || {};
                            gameState.customBgmKeys[uKey] = true;
                            if (self.cache.audio.exists(uKey)) {
                                self.cache.audio.remove(uKey);
                            }
                            // Try local file first, fall back to remote URL
                            self.load.audio(uKey, [localPath, uUrl]);
                        }
                    }
                }

                var nextScene = showTitle ? "PhaserTitleScene" : "PhaserGameScene";
                self._loadCustomAudio(function () {
                    // Start any queued URL audio loads, then transition
                    if (gameState.bgmSourceURLs && Object.keys(gameState.bgmSourceURLs).length > 0) {
                        self.load.once("complete", function () {
                            setTimeout(function () {
                                game.scene.stop("BootScene");
                                game.scene.start(nextScene);
                            }, 50);
                        });
                        self.load.start();
                    } else {
                        setTimeout(function () {
                            game.scene.stop("BootScene");
                            game.scene.start(nextScene);
                        }, 50);
                    }
                });
            }

            // A ship on a sheet of its own is laid over the merged atlas last.
            var afterAtlas = function () {
                mergePlayerSheet(self, data.playerData, finishLevelLoad);
            };
            // If Firebase level includes atlas image + frames, merge with local atlas
            // into a single combined texture so both local (player/UI) and Firebase (enemy) frames work
            if (data.atlasImageDataURL && data.atlasFrames) {
                var fbImg = new Image();
                fbImg.onload = function () {
                    try {
                        mergeAtlasIntoGameAsset(self, fbImg, data.atlasFrames);
                    } catch (atlasErr) {
                        console.warn("Failed to merge Firebase atlas:", atlasErr);
                    }
                    afterAtlas();
                };
                fbImg.onerror = function () {
                    console.warn("Firebase atlas image failed to load, using local");
                    afterAtlas();
                };
                fbImg.src = data.atlasImageDataURL;
            } else {
                afterAtlas();
            }
        }).catch(function (err) {
            console.warn("Firebase level load failed for '" + levelName + "':", err);
            self._finishBoot();
        });
    }

    _finishBoot() {
        var editorPlay = readEditorPlayRequest();
        var recipe = editorPlay && editorPlay.recipe ? editorPlay.recipe : this.cache.json.get("recipe");
        if (recipe) {
            gameState._phaserRecipe = recipe;
        }

        // Detect custom enemies by comparing against base game.json
        var baseRecipe = this.cache.json.get("recipe");
        if (recipe && baseRecipe && recipe.enemyData && baseRecipe.enemyData) {
            try {
                gameState.hasCustomEnemies = JSON.stringify(recipe.enemyData) !== JSON.stringify(baseRecipe.enemyData);
            } catch (e) {
                gameState.hasCustomEnemies = false;
            }
        } else {
            gameState.hasCustomEnemies = false;
        }

        var stageParam = readStageParam();
        var bossRush = readBossRushParam();

        // ?boss=goki forces the goki boss: pin stage 3 (unless ?stage says
        // otherwise) and jump straight to the boss via the bossRush path.
        var forceBoss = null;
        try {
            forceBoss = new URLSearchParams(window.location.search).get("boss");
        } catch (e) {}
        if (forceBoss === "goki") {
            gameState.forceBossName = "goki";
            if (stageParam == null) stageParam = 3;
            bossRush = true;
        }

        var nextSceneKey = "PhaserTitleScene";
        if (editorPlay && recipe) {
            primeGameStateForStage(recipe, editorPlay.stageId);
            if (bossRush) {
                gameState.shortFlg = true;
            }
            nextSceneKey = "PhaserGameScene";
        } else if (stageParam != null || bossRush) {
            primeGameStateForStage(recipe, stageParam != null ? stageParam : 0);
            if (bossRush) {
                gameState.shortFlg = true;
            }
            nextSceneKey = "PhaserGameScene";
        }

        // DEBUG: skip to ending scene for testing
        var debugScene = null;
        try { debugScene = new URLSearchParams(window.location.search).get("scene"); } catch(e) {}
        if (debugScene) {
            if (recipe) {
                gameState.score = 12345;
                gameState.highScore = 10000;
                gameState.maxCombo = 42;
                gameState.continueCnt = 1;
            }
            nextSceneKey = debugScene;
        }

        // Load custom audio overrides from IndexedDB before transitioning
        var self = this;
        this._loadCustomAudio(function () {
            // Phaser 4 RC6: the scene-level plugin (this.scene.start) and
            // this.time.delayedCall do not work reliably from create().
            // Use the game-level scene manager via setTimeout instead.
            var game = self.game;
            setTimeout(function () {
                game.scene.stop("BootScene");
                game.scene.start(nextSceneKey);
            }, 50);
        });
    }

    _loadCustomAudio(callback) {
        if (gameState.lowModeFlg) {
            callback();
            return;
        }

        var self = this;

        // Collect custom audio from all available sources, then load them
        self._collectCustomAudioEntries().then(function (entries) {
            var keys = Object.keys(entries);
            if (keys.length === 0) {
                callback();
                return;
            }

            console.log("Loading " + keys.length + " custom audio override(s)…");
            var blobURLs = [];

            for (var i = 0; i < keys.length; i++) {
                var key = keys[i];
                var data = entries[key];

                // data may be a Blob (IndexedDB) or ArrayBuffer (Electron IPC)
                var blob = data instanceof Blob ? data : new Blob([data], { type: "audio/mpeg" });
                var url = URL.createObjectURL(blob);
                blobURLs.push(url);
                gameState.customBgmKeys = gameState.customBgmKeys || {};
                gameState.customBgmKeys[key] = true;

                // Remove previously cached audio so Phaser re-decodes
                if (self.cache.audio.exists(key)) {
                    self.cache.audio.remove(key);
                }
                self.load.audio(key, url);
            }

            self.load.once("complete", function () {
                // Revoke blob URLs to free memory
                for (var j = 0; j < blobURLs.length; j++) {
                    URL.revokeObjectURL(blobURLs[j]);
                }
                callback();
            });

            self.load.start();
        }).catch(function (err) {
            console.warn("Custom audio load failed:", err);
            callback();
        });
    }

    _collectCustomAudioEntries() {
        var entries = {};

        // Source 1: IndexedDB (browser / level editor flow)
        var idbPromise = getAllCustomAudioEntries().then(function (idbEntries) {
            var keys = Object.keys(idbEntries);
            for (var i = 0; i < keys.length; i++) {
                entries[keys[i]] = idbEntries[keys[i]];
            }
        }).catch(function () {});

        // Source 2: Electron filesystem (AppImage / Steam)
        // Reads from <userData>/custom-audio/*.mp3 via preload bridge
        var electronPromise;
        if (typeof window !== "undefined" && window.electronAudio &&
            typeof window.electronAudio.loadCustomAudio === "function") {
            electronPromise = window.electronAudio.loadCustomAudio().then(function (diskEntries) {
                var keys = Object.keys(diskEntries);
                for (var i = 0; i < keys.length; i++) {
                    // Electron entries override IndexedDB (disk is authoritative)
                    entries[keys[i]] = diskEntries[keys[i]];
                }
            }).catch(function (err) {
                console.warn("Electron custom audio load failed:", err);
            });
        } else {
            electronPromise = Promise.resolve();
        }

        return Promise.all([idbPromise, electronPromise]).then(function () {
            return entries;
        });
    }
}

export default BootScene;
