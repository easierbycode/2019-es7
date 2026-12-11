"use strict";
const { test, expect } = require("@playwright/test");

// Arcade attract mode (src/phaser/AttractMode.js): an idle title runs
// DEMO PLAY -> HI SCORE -> TITLE, any input returns to the title without
// starting a run, and nothing the demo does is kept.
//
// The timings are shortened by URL so the whole loop fits in a spec.
const URL = "/phaser-game.html?lowmode=1&attractIdle=2000&attractDemo=9000&attractScores=2500";

function activeScenes(page) {
    return page.evaluate(() => {
        const g = window.__PHASER_4_GAME__;
        if (!g) return "booting";
        return g.scene.getScenes(true).map((s) => s.scene.key).join(",") || "none";
    });
}

test("idle title runs the attract loop and gives the cabinet back untouched", async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));

    await page.goto(URL);

    // Boot (7MB of assets) into the title.
    await expect.poll(() => activeScenes(page), { timeout: 210_000, intervals: [1000] })
        .toContain("PhaserTitleScene");

    // Scenes the demo must never reach: the story, and the continue / ending
    // screens (the only places a score is saved or submitted).
    await page.evaluate(() => {
        window.__attractSpy = {};
        for (const key of ["PhaserAdvScene", "PhaserContinueScene", "PhaserEndingScene"]) {
            window.__PHASER_4_GAME__.scene.getScene(key).sys.events.on("create", () => {
                window.__attractSpy[key] = true;
            });
        }
    });

    const before = await page.evaluate(() => {
        const gs = window.__GAME_STATE__;
        return {
            score: gs.score,
            stageId: gs.stageId,
            shootMode: gs.shootMode,
            playerHp: gs.playerHp,
            vibrateFlg: gs.vibrateFlg,
            mute: window.__PHASER_4_GAME__.sound.mute,
        };
    });

    // 1. Idle -> DEMO PLAY: the real game scene, flown by the demo pilot.
    await expect.poll(() => page.evaluate(() => {
        const s = window.__PHASER_4_GAME__.scene.getScene("PhaserGameScene");
        return !!(s && s.sys.isActive() && s.demoMode && s.gameStarted);
    }), { timeout: 30_000, intervals: [250] }).toBe(true);

    const demo = await page.evaluate(() => ({
        demoMode: window.__GAME_STATE__.demoMode,
        mute: window.__PHASER_4_GAME__.sound.mute,
        vibrateFlg: window.__GAME_STATE__.vibrateFlg,
    }));
    expect(demo).toEqual({ demoMode: true, mute: true, vibrateFlg: false });

    // The pilot moves the ship on its own.
    const xs = [];
    for (let i = 0; i < 8; i++) {
        xs.push(await page.evaluate(() =>
            window.__PHASER_4_GAME__.scene.getScene("PhaserGameScene").playerSprite.x));
        await page.waitForTimeout(400);
    }
    await testInfo.attach("demo-play", { body: await page.screenshot(), contentType: "image/png" });
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(4);

    // 2. Demo over -> HI SCORE page -> back to the title on its own.
    await expect.poll(() => activeScenes(page), { timeout: 30_000, intervals: [250] })
        .toContain("PhaserAttractScoresScene");
    await page.waitForTimeout(1200);
    await testInfo.attach("hi-score", { body: await page.screenshot(), contentType: "image/png" });

    await expect.poll(() => activeScenes(page), { timeout: 20_000, intervals: [250] })
        .toBe("PhaserTitleScene");

    // Everything the demo borrowed is back as it was; nothing was saved.
    expect(await page.evaluate(() => window.__attractSpy)).toEqual({});
    const after = await page.evaluate(() => {
        const gs = window.__GAME_STATE__;
        return {
            score: gs.score,
            stageId: gs.stageId,
            shootMode: gs.shootMode,
            playerHp: gs.playerHp,
            vibrateFlg: gs.vibrateFlg,
            mute: window.__PHASER_4_GAME__.sound.mute,
        };
    });
    expect(after).toEqual(before);
    expect(await page.evaluate(() => window.__GAME_STATE__.demoMode)).toBe(false);

    // 3. A tap during the demo returns to the title and does NOT start a run.
    await expect.poll(() => page.evaluate(() => {
        const s = window.__PHASER_4_GAME__.scene.getScene("PhaserGameScene");
        return !!(s && s.sys.isActive() && s.demoMode);
    }), { timeout: 30_000, intervals: [250] }).toBe(true);
    const canvas = page.locator("#phaser-canvas canvas");
    await canvas.click();
    await expect.poll(() => activeScenes(page), { timeout: 10_000, intervals: [100] })
        .toBe("PhaserTitleScene");
    // The tap that ended the loop must not fall through into a game start.
    await page.waitForTimeout(800);
    expect(await activeScenes(page)).toBe("PhaserTitleScene");
    expect(await page.evaluate(() =>
        window.__PHASER_4_GAME__.scene.getScene("PhaserTitleScene").transitioning)).toBe(false);
    expect(await page.evaluate(() => window.__GAME_STATE__.demoMode)).toBe(false);
    expect(await page.evaluate(() => window.__attractSpy)).toEqual({});

    // 4. A real start still works: tap the title, the story scene begins.
    await canvas.click();
    await expect.poll(() => activeScenes(page), { timeout: 15_000, intervals: [250] })
        .toContain("PhaserAdvScene");

    expect(errors).toEqual([]);
});
