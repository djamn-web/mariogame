import { Config } from './configs/Config.js';
import { messages } from './Messages.js';
import { Util } from './Util.js';

const { width, height } = Config.canvas;

const DEFAULT_TEXT_STYLE = {
    fontSize: '25px',
    fill: '#000',
    stroke: '#000',
    strokeThickness: 0.5,
};

class BaseFinishScene extends Phaser.Scene {
    create(data) {
        this.add.tileSprite(0, 0, width * 2, height * 2, 'clouds').setOrigin(0, 0);

        const screenConfig = this.getScreenConfig(data);
        renderLayout(this, screenConfig);

        data.music.stop();
        data.stageclear.play();

        handleParticles(this, screenConfig.finishedAllLevels);

        this.time.delayedCall(Config.finishLevelScreenTime, screenConfig.onComplete, [], this);
    }
}

export class FinishedLevel extends BaseFinishScene {
    getScreenConfig(data) {
        return {
            headers: [
                { text: messages.title_won, fontSize: '40px', strokeThickness: 0.8 },
            ],
            stats: [
                getFinishScoreMessage(data),
                getFinishFailsMessage(data.fails),
                messages.menu_gametime.replace("{0}", Util.formatTime(data.gameTime)),
            ],
            footers: [
                { text: messages.title_won_sub, fontSize: '32px', strokeThickness: 0.5 },
            ],
            finishedAllLevels: false,
            onComplete: data.nextLevel,
        };
    }
}

export class FinishedLastLevel extends BaseFinishScene {
    getScreenConfig(data) {
        return {
            headers: [
                { text: messages.title_won_all, fontSize: '40px', fill: 'orange', stroke: 'red', strokeThickness: 0.8 },
                { text: messages.title_won_all_sub, fontSize: '35px', strokeThickness: 0.6 },
            ],
            stats: [
                getFinishScoreMessage(data),
                getFinishFailsMessage(data.fails),
                getFinishFailsMessage(data.totalFails, true),
                messages.menu_gametime.replace("{0}", Util.formatTime(data.gameTime)),
            ],
            footers: [
                { text: messages.reload, fontSize: '32px', strokeThickness: 0.6 },
            ],
            finishedAllLevels: true,
            onComplete: data.backToMenu,
        };
    }
}

function renderLayout(scene, { headers = [], stats = [], footers = [] }) {
    const lineGap = 10;
    const sectionGap = 24;

    const headerTexts = headers.map((entry) => createText(scene, entry, 0.5));
    const statTexts = stats.map((entry) => createText(scene, typeof entry === 'string' ? { text: entry } : entry, 0));
    const footerTexts = footers.map((entry) => createText(scene, entry, 0.5));

    const sections = [headerTexts, statTexts, footerTexts].filter((group) => group.length > 0);
    const totalHeight = sections.reduce((sum, group, groupIdx) => {
        const groupHeight = group.reduce((h, txt, i) => h + txt.height + (i > 0 ? lineGap : 0), 0);
        return sum + groupHeight + (groupIdx > 0 ? sectionGap : 0);
    }, 0);

    const maxStatWidth = statTexts.reduce((max, txt) => Math.max(max, txt.width), 0);
    const statsLeftX = (width - maxStatWidth) / 2;

    let currentY = (height - totalHeight) / 2;

    sections.forEach((group, groupIdx) => {
        if (groupIdx > 0) currentY += sectionGap;

        const isStatsGroup = group === statTexts;
        group.forEach((txt, idx) => {
            if (idx > 0) currentY += lineGap;
            txt.setPosition(isStatsGroup ? statsLeftX : width * 0.5, currentY);
            currentY += txt.height;
        });
    });
}

function createText(scene, entry, originX) {
    const style = {
        fontSize: entry.fontSize ?? DEFAULT_TEXT_STYLE.fontSize,
        fill: entry.fill ?? DEFAULT_TEXT_STYLE.fill,
        stroke: entry.stroke ?? DEFAULT_TEXT_STYLE.stroke,
        strokeThickness: entry.strokeThickness ?? DEFAULT_TEXT_STYLE.strokeThickness,
    };
    return scene.add.text(0, 0, entry.text, style).setOrigin(originX, 0);
}

// https://rexrainbow.github.io/phaser3-rex-notes/docs/site/text/
// https://newdocs.phaser.io/docs/3.60.0/Phaser.GameObjects.Particles.ParticleEmitter
function handleParticles(object, finishedAllLevels) {
    object.add.particles(-5, height + 5, 'whiteparticle', {
        speed: { min: 200, max: 500 },
        lifespan: 500,
        quantity: 4,
        gravityY: 30,
        scale: { start: 0.1, end: 0.1 },
        blendMode: 'ADD',
        angle: { min: 270, max: 359 },
    });

    const particles2 = object.add.particles(-5, height + 5, 'greenparticle', {
        speed: { min: 200, max: 500 },
        lifespan: 550,
        quantity: 4,
        gravityY: 30,
        scale: { start: 0.1, end: 0.2 },
        blendMode: 'ADD',
        angle: { min: 270, max: 359 },
        active: false
    });

    object.add.particles(width + 5, height + 5, 'orangeparticle', {
        speed: { min: 200, max: 500 },
        lifespan: 500,
        quantity: 4,
        gravityY: 30,
        scale: { start: 0.1, end: 0.1 },
        blendMode: 'ADD',
        angle: { min: 180, max: 270 },
    });

    const particles4 = object.add.particles(width + 5, height + 5, 'redparticle', {
        speed: { min: 200, max: 500 },
        lifespan: 550,
        quantity: 4,
        gravityY: 30,
        scale: { start: 0.1, end: 0.2 },
        blendMode: 'ADD',
        angle: { min: 180, max: 270 },
        active: false
    });

    if (finishedAllLevels) {
        const redParticlesMain = object.add.particles(width / 6, height / 6, 'redparticle', {
            speed: { min: 10, max: 200 },
            lifespan: 600,
            quantity: 4,
            gravityY: 30,
            scale: { start: 0.1, end: 0.1 },
            blendMode: 'ADD',
            active: false,
        });

        const greenParticlesMain = object.add.particles(width / 1.2, height / 6, 'greenparticle', {
            speed: { min: 200, max: 300 },
            lifespan: 600,
            quantity: 4,
            gravityY: 30,
            scale: { start: 0.1, end: 0.1 },
            blendMode: 'ADD',
            active: false,
        });

        const redParticlesMain2 = object.add.particles(width / 1.2, height / 6, 'orangeparticle', {
            speed: { min: 200, max: 300 },
            lifespan: 600,
            quantity: 6,
            gravityY: 30,
            scale: { start: 0.1, end: 0.2 },
            blendMode: 'ADD',
            active: false,
        });

        object.time.addEvent({ delay: 500, callback: () => greenParticlesMain.active = true });
        object.time.addEvent({ delay: 1000, callback: () => redParticlesMain2.active = true });
        object.time.addEvent({ delay: 200, callback: () => redParticlesMain.active = true });
    }

    object.time.addEvent({ delay: 500, callback: () => particles2.active = true });
    object.time.addEvent({ delay: 1000, callback: () => particles4.active = true });
}

function getFinishScoreMessage(data) {
    return messages.finish_score.replace("{0}", data.score).replace("{1}", data.maxScore);
}

function getFinishFailsMessage(fails, isTotalFails = false) {
    const singularKey = isTotalFails ? 'finish_total_fail' : 'finish_fail';
    const pluralKey = isTotalFails ? 'finish_total_fails' : 'finish_fails';
    const messageKey = fails === 1 ? singularKey : pluralKey;

    return messages[messageKey].replace("{0}", fails);
}
